import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Check, ChevronDown, ChevronRight, Expand, FileText, Folder, Loader2 } from "lucide-react";
import { loadWorkingFileDiff } from "../api";
import { describePlan, getFileChoices, isConflict, makePlan, type FileChoice, type Inclusion } from "../lib/edits";
import { plural } from "../lib/glossary";
import type { GitFileDiff, GitRepositorySnapshot, IdentityValues, SavePlan, WorkingDiffScope } from "../lib/types";
import { changeExcerpt } from "./DiffViewer";
import { Term } from "./Term";

type Draft = {
  note: string;
  path: string;
  picks: Map<string, Inclusion>;
};

const emptyDraft: Draft = { note: "", path: "", picks: new Map() };

/** Notes belong to a project and branch, not to the lifetime of a tab or inspector. */
export function useEditDraft(snapshot: GitRepositorySnapshot | null) {
  const key = JSON.stringify([snapshot?.path, snapshot?.currentBranch, snapshot?.head && snapshot.currentBranch === "(detached)" ? snapshot.head : ""]);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const draft = drafts[key] ?? emptyDraft;
  const update = (patch: Partial<Draft>) => setDrafts((prev) => ({ ...prev, [key]: { ...(prev[key] ?? emptyDraft), ...patch } }));
  const files = snapshot?.status.files;
  const choices = useMemo(() => getFileChoices(files ?? [], draft.picks), [files, draft.picks]);
  const selected = choices.find(({ file }) => file.path === draft.path) ??
    choices.find((item) => item.choice === "partial") ?? choices[0];
  const included = choices.filter((item) => item.choice !== "none");
  const leftOut = choices.filter((item) => item.choice !== "all");
  const changed = useMemo(() => choices.filter((item) => item.original !== item.choice), [choices]);
  useEffect(() => {
    // Do not carry choices onto a later file that happens to reuse the same path.
    if (changed.length === draft.picks.size) return;
    const picks = new Map(changed.map(({ file, choice }) => [file.path, choice]));
    setDrafts((prev) => ({ ...prev, [key]: { ...prev[key], picks } }));
  }, [changed, draft.picks.size, key]);
  function choose(items: FileChoice[], choice: Inclusion) {
    const picks = new Map(draft.picks);
    for (const { file, original } of items) {
      if (original === choice) picks.delete(file.path);
      else picks.set(file.path, choice);
    }
    update({ picks, path: items.length === 1 ? items[0].file.path : selected?.file.path ?? "" });
  }
  const select = (path: string) => update({ path });
  const setNote = (note: string) => update({ note });
  const clear = (saved: boolean) => update({ picks: new Map(), ...(saved ? { note: "", path: "" } : {}) });
  return { note: draft.note, choices, selected, included, leftOut, changed, choose, select, setNote, clear };
}

type Edits = ReturnType<typeof useEditDraft>;

function describeFile({ file, choice }: FileChoice): string {
  if (isConflict(file)) return "Conflict";
  if (choice === "partial") return "Partly included";
  const code = file.index === " " ? file.workingTree : file.index;
  if (code === "?" || code === "A") return "New";
  if (code === "D" || file.workingTree === "D") return "Deleted";
  if (code === "R") return "Renamed";
  if (code === "C") return "Copied";
  return "Edited";
}

function folders(items: FileChoice[]) {
  const groups = new Map<string, FileChoice[]>();
  for (const item of items) {
    const name = item.file.path;
    const dir = name.slice(0, name.lastIndexOf("/") + 1);
    const children = groups.get(dir) ?? [];
    children.push(item);
    groups.set(dir, children);
  }
  return [...groups];
}

type ChangesPanelProps = {
  edits: Edits;
  firstSave: boolean;
  canAct: boolean;
  active: boolean;
  onOpen: (path?: string) => void;
};

export function ChangesPanel({ edits, firstSave, canAct, active, onOpen }: ChangesPanelProps) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const { choices, selected, included, changed } = edits;
  const remaining = choices.filter(({ choice }) => choice === "none");
  const conflicts = remaining.filter(({ file }) => isConflict(file));
  const regular = remaining.filter(({ file }) => file.index !== "?" && !isConflict(file));
  const newFiles = remaining.filter(({ file }) => file.index === "?");

  function fileRow(item: FileChoice) {
    const { file, choice } = item;
    const current = active && file.path === selected?.file.path;
    return (
      <li key={file.path}>
        <button type="button" className="edit-file" onClick={() => onOpen(file.path)}
          aria-current={current ? "true" : undefined} aria-label={`${file.path} ${describeFile(item)}`} title={file.path}>
          <FileText size={15} aria-hidden="true" />
          <span className="edit-file-name">{file.path.split("/").pop()}</span>
          <span className={`file-state ${choice}`}>{describeFile(item)}</span>
          <ChevronRight size={14} aria-hidden="true" />
        </button>
      </li>
    );
  }

  function group(id: string, label: React.ReactNode, items: FileChoice[], include: boolean) {
    if (items.length === 0) return null;
    return (
      <section className={`panel-section group-${id}`}>
        <div className="panel-heading-row">
          <h3 className="panel-heading">{label} <span className="count">{items.length}</span></h3>
          {canAct && id !== "conflict" && items.length > 1 && (
            <button type="button" className="link-btn bulk" onClick={() => {
              edits.choose(items, include ? "all" : "none");
              onOpen();
            }}>{include ? "Include all" : "Leave all out"}</button>
          )}
        </div>
        {folders(items).map(([dir, children]) => {
          const key = id + "/" + dir;
          const closed = collapsed.has(key);
          return (
            <div key={key} className={dir ? "edit-dir" : undefined}>
              {dir && (
                <button type="button" className="dir-toggle" aria-expanded={!closed} onClick={() => {
                  const next = new Set(collapsed);
                  if (closed) next.delete(key);
                  else next.add(key);
                  setCollapsed(next);
                }}>
                  {closed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                  <Folder size={15} /><span>{dir.slice(0, -1)}</span><span className="count">{children.length}</span>
                </button>
              )}
              {!closed && <ul className="edit-list">{children.map(fileRow)}</ul>}
            </div>
          );
        })}
      </section>
    );
  }

  return (
    <div className="panel edits-panel">
      {!choices.length ? (
        <div className="all-saved">
          {!firstSave && <Check size={20} aria-hidden="true" />}
          <p className="all-saved-title">{firstSave ? "No files to save yet" : "Everything is saved"}</p>
          <p>{firstSave ? "Create or copy a file into this project folder. It will appear here." : "Edit a file in your project to see it here."}</p>
        </div>
      ) : (
        <>
          <div className="edit-list-heading">
            <h2>{firstSave ? "Your first save point" : "Changed files"}</h2>
            <p className="panel-help">{canAct
              ? "Select a file to review its edits and choose what to save."
              : "Select a file to see what changed."}</p>
            {changed.length > 0 && <p className="draft-hint">Choices are a draft until you confirm.</p>}
            {active && canAct && included.length > 0 && (
              <button type="button" className="btn small narrow-only" onClick={() => onOpen(included[0].file.path)}>
                Review included files <ArrowRight size={14} />
              </button>
            )}
          </div>
          {group("conflict", "Needs attention", conflicts, false)}
          {group("staged", "Ready to save", included, false)}
          {group("unstaged", "Not included yet", regular, true)}
          {group("untracked", "New files", newFiles, true)}
        </>
      )}
    </div>
  );
}

type OpenWorking = (path: string, scope: WorkingDiffScope, subtitle: string) => void;

type PreviewProps = {
  repo: string;
  version: string;
  path: string;
  scope: WorkingDiffScope;
  included: boolean;
  onOpen: OpenWorking;
};

function FilePreview({ repo, version, path, scope, included, onOpen }: PreviewProps) {
  const [result, setResult] = useState<GitFileDiff | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setResult(null);
    setError(false);
    loadWorkingFileDiff(repo, path, scope, controller.signal).then((data) => {
      if (!controller.signal.aborted) setResult(data);
    }).catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [repo, path, version, scope]);

  const changes = useMemo(() => result ? changeExcerpt(result) : [], [result]);
  const label = included ? "Included" : "Left out";
  const subtitle = scope === "staged" ? "Earlier edits already selected in Git"
    : scope === "unstaged" ? "Edits since the version selected in Git" : "Changes since the last save point";
  return (
    <section className={`edit-preview ${included ? "included" : "excluded"}`}>
      <div className="panel-heading-row">
        <h3 className="panel-heading">{label}</h3>
        <button type="button" className="link-btn" onClick={() => onOpen(path, scope, `${label} · ${subtitle}`)}
          aria-label={`View full diff for ${path}, ${label.toLowerCase()}${scope === "staged" ? " earlier edits" : ""}`}>
          <Expand size={13} /> Full diff
        </button>
      </div>
      {error ? <p className="inline-error">Unable to preview this file. Refresh to try again.</p>
        : !result ? <p className="loading-note">Reading edits…</p>
        : changes.length ? (
          <div className="excerpt">
            {changes.slice(0, 6).map((line, i) => (
              <div key={i} className={`excerpt-line ${line.kind}`}>
                <span>{line.newLine ?? line.oldLine}</span><code>{line.text}</code>
              </div>
            ))}
            {(changes.length > 6 || result.truncated) && <p className="excerpt-more">Showing the first 6 changed lines</p>}
          </div>
        ) : (
          <p className="panel-help">{/binary file/i.test(result.patch) ? "Binary file. No text preview."
            : /rename from /.test(result.patch) ? "Renamed with no text changes."
            : !result.patch ? "No differences from this version." : "No text changes. Check the full diff for file details."}</p>
        )}
    </section>
  );
}

type EditInspectorProps = {
  snapshot: GitRepositorySnapshot;
  edits: Edits;
  canAct: boolean;
  signedAs: IdentityValues | null;
  onSettings: () => void;
  onOpen: OpenWorking;
  onCheck: () => Promise<boolean>;
  onApply: (plan: SavePlan) => Promise<void>;
};

export function EditInspector({ snapshot, edits, canAct, signedAs, onSettings, onOpen, onCheck, onApply }: EditInspectorProps) {
  const [review, setReview] = useState<SavePlan | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const reviewTitle = useRef<HTMLHeadingElement>(null);
  const reviewTrigger = useRef<HTMLButtonElement>(null);
  const selectionTrigger = useRef<HTMLButtonElement>(null);
  const fileArea = useRef<HTMLDivElement>(null);
  const { selected, choices, note, included, leftOut, changed } = edits;
  const { status, currentBranch } = snapshot;
  const first = !snapshot.head;
  const missingIdentity = signedAs !== null && (!signedAs.name || !signedAs.email);
  const conflicts = choices.some(({ file }) => isConflict(file));
  const title = first ? "First save point" : !selected ? "Everything is saved" : "Unsaved edits";
  const tooMany = changed.length > 500;
  const blocked = busy || conflicts || tooMany;
  const stageOnly = review && !review.message;
  const reviewFiles = stageOnly ? changed : included;
  const where = currentBranch === "(detached)" ? "this old save point" : currentBranch;

  useLayoutEffect(() => {
    if (review) reviewTitle.current?.focus({ preventScroll: true });
    fileArea.current?.scrollTo?.(0, 0);
  }, [review, selected?.file.path]);

  useEffect(() => {
    if (!review || busy) return;
    if (review.version !== status.version) {
      setReview(null);
      setError("The project changed during review. Check your choices again.");
    } else if (JSON.stringify(review) !== JSON.stringify(makePlan(status.version, choices, review.message))) {
      setReview(null);
    }
  }, [review, choices, status.version, busy]);

  async function begin(save: boolean) {
    setBusy(true);
    setError("");
    const plan = makePlan(status.version, choices, save ? note : undefined);
    try {
      if (await onCheck()) setReview(plan);
      else setError("The project changed. Check the latest files before continuing.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not verify the latest edits.");
    } finally {
      setBusy(false);
    }
  }

  function backToEdits() {
    const trigger = stageOnly ? selectionTrigger : reviewTrigger;
    setReview(null);
    requestAnimationFrame(() => trigger.current?.focus());
  }

  async function apply() {
    if (!review || busy) return;
    setBusy(true);
    setError("");
    try {
      await onApply(review);
      edits.clear(Boolean(review.message));
      setReview(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not apply these choices.");
      setReview(null);
    } finally {
      setBusy(false);
    }
  }

  if (review) {
    return (
      <aside className="inspector edits-inspector" aria-label="Review your selection">
        <div className="edit-scroll" ref={fileArea}>
          <div className="review-summary">
            <h2 tabIndex={-1} ref={reviewTitle} className="inspector-subject">
              {stageOnly ? "Update the selection in Git?" : `Save ${plural(included.length, "file")} to ${where}?`}
            </h2>
            {review.message && <p className="review-note">{review.message}</p>}
            <p className="panel-help">{stageOnly
              ? "This updates the files marked ready in Git. It leaves your files on disk unchanged."
              : "This saves locally. Any edits you leave out stay in your folder."}</p>
            <h3 className="panel-heading">{stageOnly ? "Selection changes" : "Included in this save"}</h3>
            <ul className="review-list">
              {reviewFiles.map(({ file, choice, original }) => {
                const scope = choice === "partial" || original === "all" || choice === "none" ? "staged" : "all";
                return (
                  <li key={file.path}>
                    <button type="button" onClick={() => onOpen(file.path, scope, choice === "none" ? "Leaving out" : "Included in this save")}>
                      <span>{file.path}</span><ChevronRight size={15} />
                    </button>
                    {choice === "partial" && <span>Earlier edits only</span>}
                    {choice === "none" && <span>Leave out</span>}
                    {choice === "all" && stageOnly && <span>Include</span>}
                  </li>
                );
              })}
            </ul>
            {!stageOnly && leftOut.length > 0 && (
              <>
                <h3 className="panel-heading">Left out of this save</h3>
                <ul className="review-list excluded">
                  {leftOut.map(({ file, choice }) => (
                    <li key={file.path}>
                      <button type="button" onClick={() => onOpen(file.path, choice === "partial" ? "unstaged" : "all", "Left out of this save")}>
                        <span>{file.path}</span><ChevronRight size={15} />
                      </button>
                      {choice === "partial" && <span>Later edits only</span>}
                    </li>
                  ))}
                </ul>
              </>
            )}
            {changed.some(({ original }) => original === "partial") && (
              <p className="selection-warning">This replaces the earlier selection in Git. Your files on disk stay as they are.</p>
            )}
            {currentBranch === "(detached)" && !stageOnly && <p className="inline-error">This save will be hard to find. Start a branch here first to keep it easy to reach.</p>}
            <div className="review-command"><p>Same as typing</p><code>{describePlan(snapshot, review)}</code></div>
          </div>
        </div>
        <div className="save-footer review-buttons">
          <button className="btn" type="button" disabled={busy} onClick={backToEdits}>Back to edits</button>
          <button className="btn primary" type="button" disabled={busy || review.version !== status.version} onClick={() => void apply()}>
            {busy && <Loader2 className="spin" size={14} />}{stageOnly ? "Apply selection" : "Save now"}
          </button>
        </div>
      </aside>
    );
  }

  return (
    <aside className="inspector edits-inspector" aria-label="Review edits">
      <div className="edit-scroll" ref={fileArea}>
        <div className="edits-detail">
          <div className="edits-title">
            <h2 className="inspector-subject">{title}</h2>
            {selected && <span aria-live="polite">{included.length} of {choices.length} included</span>}
          </div>
          {!selected ? (
            <p>{first ? "Your save note will go here once there’s a file to include." : "Your files match the current save point."}</p>
          ) : (
            <>
              <div className="selected-file">
                <p className="edit-path">{selected.file.oldPath ? `${selected.file.oldPath} → ` : ""}{selected.file.path}</p>
                {isConflict(selected.file) ? <p className="inline-error">Resolve this conflict in your editor before saving.</p>
                  : selected.original === "partial" ? (
                    <>
                      <p className="panel-help">Git has an earlier version ready. This file has newer edits too.</p>
                      {canAct && (
                        <select aria-label={`Which edits in ${selected.file.path} to include`}
                          value={selected.choice} onChange={(event) => edits.choose([selected], event.target.value as Inclusion)}>
                          <option value="partial">Keep earlier edits only</option>
                          <option value="all">Include the latest version</option>
                          <option value="none">Leave this file out</option>
                        </select>
                      )}
                      {selected.choice !== "partial" && <p className="panel-help">This will replace the earlier selection in Git. Your file on disk stays as it is.</p>}
                    </>
                  ) : (
                    <div className="file-choice">
                      <span>{describeFile(selected)}</span>
                      {canAct && (
                        <button className={`btn small${selected.choice === "none" ? " primary" : ""}`} type="button" aria-label={`${selected.choice === "none" ? "Include" : "Leave out"} ${selected.file.path}`}
                          onClick={() => edits.choose([selected], selected.choice === "none" ? "all" : "none")}>
                          {selected.choice === "none" ? "Include" : "Leave out"}
                        </button>
                      )}
                    </div>
                  )}
              </div>
              {!isConflict(selected.file) && (
                <>
                  <FilePreview repo={snapshot.path} version={status.version} path={selected.file.path}
                    scope={selected.original === "all" || selected.choice === "partial" ? "staged" : "all"}
                    included={selected.choice !== "none"} onOpen={onOpen} />
                  {selected.choice === "partial" && (
                    <FilePreview repo={snapshot.path} version={status.version} path={selected.file.path}
                      scope="unstaged" included={false} onOpen={onOpen} />
                  )}
                </>
              )}
              {canAct && changed.length > 0 && (
                <div className="selection-options">
                  <p>You can also update the <Term k="staged">selection in Git</Term> without saving.</p>
                  <button type="button" className="link-btn" ref={selectionTrigger} disabled={blocked} onClick={() => void begin(false)}>Review selection only</button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
      {canAct && selected && (
        <div className="save-footer">
          {error && <p className="inline-error" role="alert">{error}</p>}
          <label htmlFor="commit-message" className="field-label">What did you change?</label>
          <textarea id="commit-message" disabled={busy} value={note} maxLength={5000} rows={2}
            onChange={(event) => edits.setNote(event.target.value)} placeholder="Describe this save point" />
          {missingIdentity ? (
            <div className="signed-as missing" role="note">
              <p>Git needs your name and email before it can save.</p>
              <button type="button" className="btn small" onClick={onSettings}>Add my name</button>
            </div>
          ) : signedAs && (
            <p className="signed-as">
              <span>Signed as <strong>{signedAs.name}</strong></span>
              <button type="button" className="link-btn" onClick={onSettings}>Change</button>
            </p>
          )}
          <p className="save-hint" id="save-hint">{conflicts ? "Resolve all conflicts before saving." : tooMany ? "Choose up to 500 files at once."
            : included.length === 0 ? "Include a file to start your save." : !note.trim() ? "Add a short note to continue."
            : `${plural(included.length, "file")} selected for ${where}`}</p>
          <button type="button" className="btn primary" ref={reviewTrigger} aria-describedby="save-hint" disabled={blocked || !included.length || !note.trim() || missingIdentity}
            onClick={() => void begin(true)}>
            {busy ? <Loader2 className="spin" size={15} /> : null}Review save <ArrowRight size={15} />
          </button>
        </div>
      )}
    </aside>
  );
}
