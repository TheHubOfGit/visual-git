import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, ArrowLeft, ArrowRight, BookOpen, Check, ChevronDown, ChevronUp, Folder, GitBranch, GraduationCap, RefreshCw, Search, Settings, X } from "lucide-react";
import { Demo } from "./demo/Demo";
import {
  applySavePlan,
  compareBranches,
  createBranch,
  loadBranchFileDiff,
  loadCommitDetails,
  loadCommitFileDiff,
  loadConfig,
  loadIdentity,
  loadWorkingFileDiff,
  switchBranch
} from "../api";
import { compactMetrics, layoutCommitDiagram, roomyMetrics } from "../lib/diagramLayout";
import { plural, type TermKey } from "../lib/glossary";
import { resolveRefs } from "../lib/refs";
import type {
  CommitIdentity,
  GitBranchComparison,
  GitChangedFile,
  GitCommitDetails,
  GitFileDiff,
  GitRepositorySnapshot,
  WorkingDiffScope
} from "../lib/types";
import { DiffViewer, type DiffModalTarget } from "./DiffViewer";
import { ChangesPanel, EditInspector, useEditDraft } from "./Edits";
import { Modal } from "./Modal";
import { useProject } from "./useProject";
import { GuidePanel } from "./GuidePanel";
import { SettingsPanel } from "./SettingsPanel";
import { OpenProject } from "./OpenProject";
import { BranchesPanel, ComparePanel, Inspector, ProjectPanel, type ActionApi } from "./panels";
import { RailMap, type CompareHighlight, type MapDensity } from "./RailMap";
import { GuideContext, Term } from "./Term";
import { useTheme } from "./useTheme";

type TabId = "lines" | "changes" | "compare" | "project";
type View = "history" | "sections" | "details";

const TABS: Array<{ id: TabId; label: string }> = [
  { id: "lines", label: "Lines" },
  { id: "changes", label: "Edits" },
  { id: "compare", label: "Compare" },
  { id: "project", label: "Project" }
];

function useNarrowLayout() {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const media = window.matchMedia("(max-width: 960px)");
    const update = () => setNarrow(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  return narrow;
}

function readUrlParams(): { path: string | null; commit: string | null } {
  if (typeof window === "undefined") return { path: null, commit: null };
  const params = new URLSearchParams(window.location.search);
  const path = params.get("path");
  const commit = params.get("commit");
  return { path: path && path.trim() ? path : null, commit: commit && commit.trim() ? commit : null };
}

function syncUrlParams(repoPath: string | null, commitHash: string | null): void {
  if (typeof window === "undefined") return;
  try {
    const url = new URL(window.location.href);
    if (repoPath) url.searchParams.set("path", repoPath);
    else url.searchParams.delete("path");
    if (repoPath && commitHash) url.searchParams.set("commit", commitHash);
    else url.searchParams.delete("commit");
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  } catch {
    // Ignore history API errors in restricted contexts.
  }
}

function readStored<T>(key: string, fallback: T, parse: (raw: string) => T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : parse(raw);
  } catch {
    return fallback;
  }
}

function store(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignore storage failures.
  }
}

export function App() {
  const { theme, setTheme } = useTheme();

  const initialUrl = useMemo(() => readUrlParams(), []);
  const pendingUrlCommitRef = useRef<string | null>(initialUrl.commit);
  const narrow = useNarrowLayout();
  const [view, setView] = useState<View>("history");
  const [backView, setBackView] = useState<"history" | "sections">("history");
  const [inspectingEdits, setInspectingEdits] = useState(false);
  const [editVisit, setEditVisit] = useState(0);
  const backButton = useRef<HTMLButtonElement>(null);
  const lastTrigger = useRef<HTMLElement | null>(null);

  const [defaultRepoPath, setDefaultRepoPath] = useState<string | null>(null);
  const [readOnly, setReadOnly] = useState(false);
  const [repoPath, setRepoPath] = useState(() => initialUrl.path ?? "");
  const [selectedHash, setSelectedHash] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [activeTab, setActiveTab] = useState<TabId>("lines");
  const [tracedLane, setTracedLane] = useState<string | null>(null);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [guide, setGuide] = useState<{ open: boolean; term: TermKey | null }>({ open: false, term: null });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [demoOpen, setDemoOpen] = useState(false);
  function openDemo() {
    setDemoOpen(true);
  }
  const [identity, setIdentity] = useState<CommitIdentity | null>(null);

  const [density, setDensity] = useState<MapDensity>(() =>
    readStored<MapDensity>("visual-git-density", "roomy", (raw) => (raw === "compact" ? "compact" : "roomy"))
  );
  const handleDensityChange = useCallback((next: MapDensity) => {
    setDensity(next);
    store("visual-git-density", next);
  }, []);

  const [recentRepos, setRecentRepos] = useState<string[]>(() =>
    readStored<string[]>("visual-git-recent", [], (raw) => {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((item) => typeof item === "string") : [];
    })
  );
  const addToRecent = useCallback((path: string) => {
    setRecentRepos((prev) => {
      const updated = [path, ...prev.filter((p) => p !== path)].slice(0, 5);
      store("visual-git-recent", JSON.stringify(updated));
      return updated;
    });
  }, []);
  const removeFromRecent = (path: string) => {
    setRecentRepos((prev) => {
      const updated = prev.filter((p) => p !== path);
      store("visual-git-recent", JSON.stringify(updated));
      return updated;
    });
  };

  const openGuide = useCallback((term?: TermKey) => {
    setSettingsOpen(false);
    setGuide({ open: true, term: term ?? null });
  }, []);
  const openSettings = useCallback(() => {
    setGuide({ open: false, term: null });
    setSettingsOpen(true);
  }, []);
  const closeSettings = useCallback(() => setSettingsOpen(false), []);
  const closeGuide = useCallback(() => setGuide({ open: false, term: null }), []);

  const [compareBase, setCompareBase] = useState("");
  const [compareHead, setCompareHead] = useState("");
  const [comparison, setComparison] = useState<GitBranchComparison | null>(null);

  const handleLoaded = useCallback((data: GitRepositorySnapshot, opening: boolean, moved: boolean, selectAfter?: string) => {
    const requested = selectAfter ?? pendingUrlCommitRef.current;
    pendingUrlCommitRef.current = null;
    setSelectedHash((prev) => {
      const wanted = requested ? data.commits.find((c) => c.hash === requested || c.shortHash === requested) : undefined;
      if (wanted) return wanted.hash;
      if (!opening && !moved && prev && data.commits.some((c) => c.hash === prev)) return prev;
      return null;
    });
    if (opening) {
      setRepoPath(data.path);
      addToRecent(data.path);
      setSwitcherOpen(false);
      setComparison(null);
      setCompareBase("");
      setCompareHead("");
      setActiveTab(data.head ? "lines" : "changes");
    }
    if (opening || moved || selectAfter) {
      if (selectAfter && data.status.clean) setActiveTab("lines");
      setInspectingEdits(!data.head);
      setTracedLane(null);
      setQuery("");
      setBackView("history");
      setView(!data.head ? "sections" : requested ? "details" : "history");
    }
  }, [addToRecent]);

  const { snapshot, openRepository, openError, clearOpenError, checking, lastChecked, refresh, checkStatus,
    loading, loadingMore, liveConnected, runAction, loadMore, canLoadMore, error, notice, dismissNotice } = useProject(handleLoaded);
  const edits = useEditDraft(snapshot);

  /* ---- Derived repository state ---- */

  const headHash = useMemo(() => {
    if (!snapshot) return null;
    const short = snapshot.head?.trim();
    const byHash = short ? snapshot.commits.find((commit) => commit.hash.startsWith(short)) : undefined;
    const byRef = snapshot.commits.find((commit) =>
      commit.refs.some((ref) => ref.kind === "head" || (ref.kind === "local" && ref.isCurrent))
    );
    return (byHash ?? byRef)?.hash ?? null;
  }, [snapshot?.head, snapshot?.commits]);

  const dirtyCount = snapshot && !snapshot.status.clean ? snapshot.status.files.length : 0;

  const diagram = useMemo(() => {
    if (!snapshot) return null;
    return layoutCommitDiagram(snapshot.commits, {
      defaultBranch: snapshot.defaultBranch,
      metrics: density === "compact" ? compactMetrics : roomyMetrics,
      pendingAfter: dirtyCount > 0 ? headHash : null
    });
  }, [snapshot?.commits, snapshot?.defaultBranch, density, dirtyCount, headHash]);

  const selectedCommit = useMemo(() => {
    if (!diagram) return null;
    return (
      diagram.nodes.find((node) => node.hash === selectedHash) ??
      diagram.nodes.find((node) => node.hash === headHash) ??
      diagram.nodes[diagram.nodes.length - 1] ??
      null
    );
  }, [diagram, selectedHash, headHash]);

  const refs = useMemo(() => (snapshot ? resolveRefs(snapshot) : null), [snapshot?.commits, snapshot?.currentBranch]);
  const viewing = tracedLane && refs?.refToHash.get(tracedLane) === selectedCommit?.hash ? tracedLane : null;

  useEffect(() => {
    if (tracedLane && !refs?.refToHash.has(tracedLane)) setTracedLane(null);
  }, [refs, tracedLane]);

  function showDetails(from: "history" | "sections") {
    if (document.activeElement instanceof HTMLElement) lastTrigger.current = document.activeElement;
    setBackView(from);
    setView("details");
    if (narrow) requestAnimationFrame(() => backButton.current?.focus());
  }

  function goBack() {
    setView(backView);
    requestAnimationFrame(() => {
      const trigger = lastTrigger.current;
      if (trigger?.getClientRects().length) trigger.focus({ preventScroll: true });
      else document.querySelector<HTMLElement>(".tabs .active")?.focus();
    });
  }

  function selectCommit(hash: string) {
    setInspectingEdits(false);
    setSelectedHash(hash);
  }

  function jumpFromPanel(hash: string) {
    setTracedLane(null);
    setQuery("");
    selectCommit(hash);
    showDetails("sections");
  }

  function openEdits(details = false) {
    // Opening a file ends any previous confirmation, while keeping the draft.
    setEditVisit((visit) => visit + 1);
    setTracedLane(null);
    setQuery("");
    setActiveTab("changes");
    setInspectingEdits(true);
    if (details) showDetails("sections");
    else setView("sections");
  }

  function selectTab(id: TabId | "history") {
    if (id === "history") {
      setView("history");
    } else if (id === "changes") {
      openEdits();
    } else {
      setActiveTab(id);
      setView("sections");
      if (snapshot?.head) setInspectingEdits(false);
      if (id !== "lines") setTracedLane(null);
      if (id === "compare") setQuery("");
    }
  }

  /* ---- Search ---- */

  const matchedNodes = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!diagram || !needle) return [];
    return diagram.nodes.filter((commit) =>
      [commit.hash, commit.subject, commit.body, commit.authorName, commit.authorEmail, commit.refs.map((ref) => ref.name).join(" ")]
        .join(" ")
        .toLowerCase()
        .includes(needle)
    );
  }, [diagram, query]);

  const matchedHashes = useMemo(
    () => (query.trim() ? new Set(matchedNodes.map((node) => node.hash)) : null),
    [matchedNodes, query]
  );

  const matchCursor = inspectingEdits ? -1 : matchedNodes.findIndex((node) => node.hash === selectedCommit?.hash);
  const firstMatch = matchedNodes[0]?.hash;
  useEffect(() => {
    if (!firstMatch) return;
    setTracedLane(null);
    selectCommit(firstMatch);
  }, [query, firstMatch]);

  function stepMatch(delta: number) {
    if (!matchedNodes.length) return;
    const start = matchCursor === -1 && delta === -1 ? 0 : matchCursor;
    const next = (start + delta + matchedNodes.length) % matchedNodes.length;
    selectCommit(matchedNodes[next].hash);
  }

  /* ---- Selected commit details ---- */

  const [commitDetails, setCommitDetails] = useState<GitCommitDetails | null>(null);
  const [commitDetailsLoading, setCommitDetailsLoading] = useState(false);
  const [commitDetailsError, setCommitDetailsError] = useState("");

  useEffect(() => {
    if (!snapshot || !selectedCommit) {
      setCommitDetails(null);
      setCommitDetailsError("");
      return;
    }
    const controller = new AbortController();
    setCommitDetails(null);
    setCommitDetailsLoading(true);
    setCommitDetailsError("");
    loadCommitDetails(snapshot.path, selectedCommit.hash, controller.signal)
      .then((details) => { if (!controller.signal.aborted) setCommitDetails(details); })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setCommitDetails(null);
        setCommitDetailsError(err instanceof Error ? err.message : "Could not load the changed files.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setCommitDetailsLoading(false);
      });
    return () => controller.abort();
  }, [snapshot?.path, selectedCommit?.hash]);

  /* ---- Compare ---- */

  const branchOptions = useMemo(() => (refs ? [...refs.local, ...refs.remote] : []), [refs]);
  const [compareLoading, setCompareLoading] = useState(false);
  const [compareError, setCompareError] = useState("");
  const [highlightComparison, setHighlightComparison] = useState(true);

  useEffect(() => {
    if (!snapshot || !refs) {
      setComparison(null);
      return;
    }
    const branches = [...refs.local, ...refs.remote];
    if (branches.length === 0) return;
    setCompareBase((prev) => (prev && branches.includes(prev) ? prev : branches.includes(snapshot.defaultBranch) ? snapshot.defaultBranch : branches[0]));
    setCompareHead((prev) => {
      if (prev && branches.includes(prev)) return prev;
      if (snapshot.currentBranch !== snapshot.defaultBranch && branches.includes(snapshot.currentBranch)) return snapshot.currentBranch;
      return branches.find((branch) => branch !== snapshot.defaultBranch) ?? branches[0];
    });
  }, [snapshot?.path, snapshot?.defaultBranch, snapshot?.currentBranch, refs]);

  useEffect(() => {
    if (activeTab !== "compare" || !snapshot || !compareBase || !compareHead) return;
    let cancelled = false;
    setComparison(null);
    setCompareLoading(true);
    setCompareError("");
    compareBranches(snapshot.path, compareBase, compareHead)
      .then((result) => {
        if (!cancelled) setComparison(result);
      })
      .catch((err) => {
        if (cancelled) return;
        setComparison(null);
        setCompareError(err instanceof Error ? err.message : "Could not compare these lines.");
      })
      .finally(() => {
        if (!cancelled) setCompareLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeTab, snapshot?.path, refs?.refToHash.get(compareBase), refs?.refToHash.get(compareHead), compareBase, compareHead]);

  const compareHighlight: CompareHighlight | null = useMemo(() => {
    if (activeTab !== "compare" || !highlightComparison || !comparison) return null;
    return { ahead: new Set(comparison.aheadCommits), behind: new Set(comparison.behindCommits) };
  }, [activeTab, highlightComparison, comparison]);

  /* ---- Diff viewer ---- */

  const [diffTarget, setDiffTarget] = useState<DiffModalTarget | null>(null);
  const [diffData, setDiffData] = useState<GitFileDiff | null>(null);
  const [diffLoading, setDiffLoading] = useState(false);
  const [diffError, setDiffError] = useState("");
  const diffAbortRef = useRef<AbortController | null>(null);

  const openDiff = useCallback((target: DiffModalTarget, fetcher: (signal: AbortSignal) => Promise<GitFileDiff>) => {
    diffAbortRef.current?.abort();
    const controller = new AbortController();
    diffAbortRef.current = controller;
    setDiffTarget(target);
    setDiffData(null);
    setDiffError("");
    setDiffLoading(true);
    fetcher(controller.signal)
      .then((result) => { if (!controller.signal.aborted) setDiffData(result); })
      .catch((err) => {
        if (!controller.signal.aborted) setDiffError(err instanceof Error ? err.message : "Could not load the changes.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setDiffLoading(false);
      });
  }, []);

  const closeDiff = useCallback(() => {
    diffAbortRef.current?.abort();
    setDiffTarget(null);
    setDiffData(null);
    setDiffError("");
  }, []);

  /* ---- Loading ---- */

  useEffect(() => {
    let active = true;
    loadConfig()
      .then((cfg) => {
        if (!active || !cfg) return;
        setDefaultRepoPath(cfg.defaultRepoPath ?? null);
        setReadOnly(Boolean(cfg.readOnly));
        if (!initialUrl.path && cfg.defaultRepoPath) setRepoPath((prev) => prev || cfg.defaultRepoPath!);
      })
      .catch(() => {
        // Ignore config fetch failures (e.g. mocked tests).
      });
    if (initialUrl.path) void openRepository(initialUrl.path);
    return () => {
      active = false;
    };
  }, [initialUrl.path, openRepository]);

  useEffect(() => {
    if (snapshot) syncUrlParams(snapshot.path, inspectingEdits ? null : selectedCommit?.hash ?? null);
  }, [snapshot?.path, selectedCommit?.hash, inspectingEdits]);

  /* ---- Actions that change the repository ---- */

  const canAct = !readOnly;
  const snapshotPath = snapshot?.path ?? "";

  // Who saves are signed as, so the save box can warn before git refuses.
  useEffect(() => {
    let cancelled = false;
    loadIdentity(snapshotPath || null)
      .then((data) => !cancelled && setIdentity(data))
      .catch(() => !cancelled && setIdentity(null));
    return () => {
      cancelled = true;
    };
  }, [snapshotPath]);

  const api: ActionApi = useMemo(
    () => ({
      switchTo: (branch) => switchBranch(snapshotPath, branch),
      createBranch: (name, startPoint) => createBranch(snapshotPath, name, startPoint)
    }),
    [snapshotPath]
  );

  /* ---- Keyboard ---- */

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (!diagram) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || document.querySelector("dialog[open]")) return;
      const target = event.target as HTMLElement | null;
      if (event.key === "Escape" && target === searchInputRef.current) {
        setQuery("");
        return;
      }
      if (target?.matches("input, textarea, select, [contenteditable=true]")) return;
      if (event.key === "Escape") {
        if (narrow && view === "details") goBack();
        else if (query) setQuery("");
        else setTracedLane(null);
        return;
      }
      if (event.key === "/" && diagram.nodes.length) {
        event.preventDefault();
        setView("history");
        requestAnimationFrame(() => searchInputRef.current?.focus());
        return;
      }
      if ((narrow && view !== "history") || (target !== document.body && !target?.closest(".map-scroll"))) return;
      if (event.key === "d") {
        event.preventDefault();
        handleDensityChange(density === "roomy" ? "compact" : "roomy");
        return;
      }
      const down = event.key === "j" || event.key === "ArrowDown";
      const up = event.key === "k" || event.key === "ArrowUp";
      if (!down && !up && event.key !== "p") return;
      event.preventDefault();
      const stops = diagram.nodes.map((node) => ({ hash: node.hash as string | null, y: node.y }));
      if (diagram.pending) stops.push({ hash: null, y: diagram.pending.y });
      stops.sort((a, b) => a.y - b.y);
      const index = stops.findIndex((item) => item.hash === (inspectingEdits ? null : selectedCommit?.hash));
      const next = event.key === "p" ? (inspectingEdits ? headHash : selectedCommit?.parents[0])
        : stops[index + (down ? 1 : -1)]?.hash;
      if (next === undefined) return;
      if (next === null) {
        openEdits();
        setView("history");
      } else if (diagram.nodes.some((node) => node.hash === next)) selectCommit(next);
      if (target?.closest(".map-row")) {
        requestAnimationFrame(() => document.querySelector<HTMLElement>(".map-row[aria-current]")?.focus({ preventScroll: true }));
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [diagram, view, narrow, backView, query, density, handleDensityChange, selectedCommit, inspectingEdits, headHash]);

  /* ---- Diff openers ---- */

  const openCommitFile = (file: GitChangedFile) => {
    if (!snapshot || !selectedCommit) return;
    openDiff(
      {
        filePath: file.path,
        oldPath: file.oldPath,
        subtitle: `Save point ${selectedCommit.shortHash}: ${selectedCommit.subject}`,
        status: file.status,
        additions: file.additions,
        deletions: file.deletions
      },
      (signal) => loadCommitFileDiff(snapshot.path, selectedCommit.hash, file.path, file.oldPath, signal)
    );
  };

  const openWorkingFile = (filePath: string, scope: WorkingDiffScope, subtitle: string) => {
    if (!snapshot) return;
    openDiff({ filePath, subtitle }, (signal) => loadWorkingFileDiff(snapshot.path, filePath, scope, signal));
  };

  const openCompareFile = (file: GitChangedFile) => {
    if (!snapshot || !comparison) return;
    openDiff(
      {
        filePath: file.path,
        oldPath: file.oldPath,
        subtitle: `${comparison.head} compared with ${comparison.base}`,
        status: file.status,
        additions: file.additions,
        deletions: file.deletions
      },
      (signal) => loadBranchFileDiff(snapshot.path, comparison.base, comparison.head, file.path, file.oldPath, signal)
    );
  };

  const recentList = (onPick: (path: string) => void) =>
    recentRepos.length > 0 && (
      <div className="recents">
        <h3 className="panel-heading">Opened recently</h3>
        <ul className="recent-list">
          {recentRepos.map((path) => (
            <li key={path}>
              <button type="button" className="recent-btn" onClick={() => onPick(path)}>
                <Folder size={14} aria-hidden="true" />
                <span className="recent-name">{path.split(/[\\/]/).filter(Boolean).pop() || path}</span>
                <span className="recent-path">{path}</span>
              </button>
              <button type="button" className="icon-btn" onClick={() => removeFromRecent(path)} aria-label={`Forget ${path}`} title="Remove from this list">
                <X size={14} />
              </button>
            </li>
          ))}
        </ul>
      </div>
    );

  const loaded = snapshot && diagram && refs;
  const activeSection = narrow && (view === "history" || (view === "details" && backView === "history")) ? "history" : activeTab;
  const backLabel = backView === "history" ? "History" : activeTab === "changes"
    ? "changed files" : TABS.find((tab) => tab.id === activeTab)?.label;
  const currentTime = lastChecked?.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" });

  function chooseProject(path: string) {
    setRepoPath(path);
    void openRepository(path);
  }

  const folderError = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (openError) folderError.current?.focus();
  }, [openError]);

  const projectForm = (
    <>
      <OpenProject inputId="repo-path" value={repoPath} onChange={(value) => {
        clearOpenError();
        setRepoPath(value);
      }} onOpen={chooseProject} loading={loading} autoFocus />
      {openError && <p className="inline-error open-error" role="alert" tabIndex={-1} ref={folderError}><AlertCircle size={16} />{openError}</p>}
    </>
  );

  return (
    <GuideContext.Provider value={openGuide}>
      <div className="app">
        <header className="topbar">
          <div className="brand">
            <img className="brand-mark" src="/favicon.svg" width="28" height="28" alt="" aria-hidden="true" />
            <span className="brand-name">Visual Git</span>
          </div>

          {loaded && (
            <button
              type="button"
              className="project-switch"
              aria-expanded={switcherOpen}
              aria-haspopup="dialog"
              onClick={() => {
                clearOpenError();
                setRepoPath("");
                setSwitcherOpen(true);
              }}
              title="Open a different project"
            >
              <Folder size={15} aria-hidden="true" />
              <span className="project-switch-name">{snapshot.name}</span>
              <ChevronDown size={14} aria-hidden="true" />
            </button>
          )}

          <div className="topbar-end">
            <button type="button" className="btn on-bar" onClick={openDemo} aria-label="Learn Git" aria-haspopup="dialog" title="Learn Git with an interactive demo">
              <GraduationCap size={17} aria-hidden="true" />
              <span>Learn Git</span>
            </button>
            <button type="button" className="btn on-bar" onClick={() => openGuide()} aria-label="Guide" aria-haspopup="dialog">
              <BookOpen size={15} aria-hidden="true" />
              <span>Guide</span>
            </button>
            <button
              type="button"
              className="btn on-bar"
              onClick={openSettings}
              aria-label="Settings" aria-haspopup="dialog"
              title="Your name on saves, and the look of the app"
            >
              <Settings size={15} aria-hidden="true" />
              <span>Settings</span>
            </button>
          </div>
        </header>

        {loaded && switcherOpen && (
          <Modal label="Open a different project" className="switch-layer" onClose={() => setSwitcherOpen(false)}>
            <div className="switcher">
              <div className="panel-heading-row">
                <h2>Open a different project</h2>
                <button className="icon-btn" type="button" aria-label="Close project switcher" onClick={() => setSwitcherOpen(false)}>
                  <X size={17} />
                </button>
              </div>
              {projectForm}
              {recentList(chooseProject)}
            </div>
          </Modal>
        )}

        {loaded ? (
          <>
            <div className="situation" aria-label="Project status">
              <div className="situation-info" role="status" aria-label="Where you are">
                <p className="situation-where">
                  <GitBranch size={16} aria-hidden="true" />
                  {snapshot.currentBranch === "(detached)" ? (
                    <Term k="detached">Visiting an old save point</Term>
                  ) : (
                    <>
                      <span>You are on </span>
                      <strong className="situation-branch" title={snapshot.currentBranch}>{snapshot.currentBranch}</strong>
                    </>
                  )}
                </p>
                <p className="situation-state">
                  {error ? "Status unavailable" : dirtyCount > 0 ? (
                    <>
                      <span className="unsaved-mark" aria-hidden="true" />
                      {plural(dirtyCount, "file")} changed
                      {edits.included.length > 0 && <span> · {edits.included.length} included</span>}
                    </>
                  ) : snapshot.head ? (
                    <><Check size={16} aria-hidden="true" /> Everything is saved.</>
                  ) : "No save points yet"}
                </p>
              </div>
              <div className="situation-actions">
                {readOnly && <span className="read-only">Read-only</span>}
                <button type="button" className="refresh-btn" onClick={() => void refresh()} disabled={checking || loadingMore}
                  aria-label="Refresh project"
                  title={`${liveConnected ? "Watching Git and checking files" : "Checking files periodically"}. Last checked ${currentTime ?? "just now"}. Refresh project`}>
                  <RefreshCw size={14} aria-hidden="true" className={checking ? "spin" : ""} />
                  <span>{checking ? "Checking…" : error ? "Refresh" : `Checked ${currentTime}`}</span>
                </button>
                {dirtyCount > 0 && (!inspectingEdits || (narrow && view === "history")) && (
                  <button type="button" className="btn primary" onClick={() => openEdits()}>
                    Review edits <ArrowRight size={15} />
                  </button>
                )}
              </div>
            </div>

            {error && (
              <div className="banner error" role="alert">
                <AlertCircle size={16} aria-hidden="true" /><span>{error}</span>
                <button type="button" className="link-btn" onClick={() => void refresh()}>Refresh</button>
              </div>
            )}
            {notice && (
              <div className="banner done" role="status">
                <Check size={16} aria-hidden="true" />
                <div className="action-result">
                  <span>{notice.summary}</span>
                  <details key={notice.command}>
                    <summary>View Git commands</summary>
                    <code>{notice.command}</code>
                  </details>
                </div>
                <button type="button" className="icon-btn" onClick={dismissNotice} aria-label="Dismiss message">
                  <X size={14} />
                </button>
              </div>
            )}

            <div className="workspace" data-view={view}>
              <aside className="sidebar" aria-label="Project">
                {snapshot.commits.length > 0 && (
                  <div className="search">
                    <label htmlFor="commit-search" className="visually-hidden">
                      Search save points
                    </label>
                    <Search size={15} aria-hidden="true" />
                    <input
                      ref={searchInputRef}
                      id="commit-search"
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          stepMatch(event.shiftKey ? -1 : 1);
                        }
                      }}
                      placeholder="Search notes, people, IDs"
                      spellCheck={false}
                    />
                    {query && (
                      <button type="button" className="icon-btn" onClick={() => setQuery("")} aria-label="Clear search">
                        <X size={14} />
                      </button>
                    )}
                  </div>
                )}
                {query.trim() && (
                  <div className="search-result">
                    <span role="status">
                      {matchedNodes.length > 0
                        ? matchCursor >= 0 ? `Match ${matchCursor + 1} of ${matchedNodes.length}` : `${matchedNodes.length} ${matchedNodes.length === 1 ? "match" : "matches"}`
                        : snapshot.truncated ? `No matches in ${snapshot.commits.length} loaded save points` : "No save points match"}
                    </span>
                    {matchedNodes.length > 0 && (
                      <span className="search-steps">
                        <button type="button" className="icon-btn bordered" onClick={() => stepMatch(-1)} aria-label="Previous match" title="Previous match (Shift+Enter)">
                          <ChevronUp size={14} />
                        </button>
                        <button type="button" className="icon-btn bordered" onClick={() => stepMatch(1)} aria-label="Next match" title="Next match (Enter)">
                          <ChevronDown size={14} />
                        </button>
                      </span>
                    )}
                    {snapshot.truncated && (canLoadMore ? (
                      <button type="button" className="link-btn older-search" disabled={loadingMore} onClick={() => void loadMore()}>
                        {loadingMore ? "Searching…" : "Search older history"}
                      </button>
                    ) : <span>Search is limited to 5,000 loaded save points.</span>)}
                  </div>
                )}

                <div className="tabs" role="tablist" aria-label="Project sections" onKeyDown={(event) => {
                  if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
                  event.preventDefault();
                  const tabs = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("[role=tab]")];
                  const index = tabs.findIndex((tab) => tab === event.target);
                  const next = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 :
                    (index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
                  tabs[next].focus();
                  tabs[next].click();
                }}>
                  {[...(narrow ? [{ id: "history" as const, label: "History" }] : []), ...TABS].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      id={`tab-${tab.id}`}
                      tabIndex={activeSection === tab.id ? 0 : -1}
                      aria-selected={activeSection === tab.id}
                      aria-controls={tab.id === "history" ? "map-area" : "tab-panel"}
                      className={activeSection === tab.id ? "active" : ""}
                      onClick={() => selectTab(tab.id)}
                    >
                      <span className="tab-label">
                        {tab.label}
                        {tab.id === "changes" && dirtyCount > 0 && <span className="tab-count">{dirtyCount}</span>}
                      </span>
                    </button>
                  ))}
                </div>

                <div className="tab-panel" role="tabpanel" id="tab-panel" aria-labelledby={`tab-${activeTab}`}>
                  {activeTab === "lines" && (
                    <BranchesPanel
                      refs={refs}
                      diagram={diagram}
                      key={`${snapshot.path}:${snapshot.currentBranch}`}
                      tracedLane={tracedLane}
                      onTrace={setTracedLane}
                      onJump={jumpFromPanel}
                      canAct={canAct}
                      runAction={runAction}
                      api={api}
                    />
                  )}
                  {activeTab === "changes" && (
                    <ChangesPanel
                      key={snapshot.path}
                      edits={edits}
                      active={inspectingEdits}
                      firstSave={!snapshot.head}
                      canAct={canAct}
                      onOpen={(path) => {
                        if (path) edits.select(path);
                        openEdits(true);
                      }}
                    />
                  )}
                  {activeTab === "compare" && (
                    <ComparePanel
                      branches={branchOptions}
                      base={compareBase}
                      head={compareHead}
                      onBase={setCompareBase}
                      onHead={setCompareHead}
                      loading={compareLoading}
                      error={compareError}
                      comparison={comparison}
                      highlight={highlightComparison}
                      onHighlight={setHighlightComparison}
                      onJump={jumpFromPanel}
                      onOpenFile={openCompareFile}
                    />
                  )}
                  {activeTab === "project" && <ProjectPanel snapshot={snapshot} laneCount={diagram.lanes.length} canAct={canAct} />}
                </div>
              </aside>

              <main id="map-area" className="map-area">
                <RailMap
                  theme={theme}
                  repoKey={snapshot.path}
                  diagram={diagram}
                  density={density}
                  onDensityChange={handleDensityChange}
                  selectedHash={inspectingEdits ? null : selectedCommit?.hash ?? null}
                  pendingSelected={inspectingEdits}
                  onSelect={(hash) => {
                    selectCommit(hash);
                    showDetails("history");
                  }}
                  onFindHead={() => {
                    setTracedLane(null);
                    setQuery("");
                    if (headHash) selectCommit(headHash);
                  }}
                  headHash={headHash}
                  matchedHashes={matchedHashes}
                  compareHighlight={compareHighlight}
                  compareMergeBase={compareHighlight ? comparison?.mergeBase ?? null : null}
                  tracedLane={tracedLane}
                  onClearTrace={() => setTracedLane(null)}
                  dirtyCount={dirtyCount}
                  onOpenChanges={() => openEdits()}
                  truncated={snapshot.truncated}
                  loadingMore={loadingMore}
                  onLoadMore={() => void loadMore()}
                  canLoadMore={canLoadMore}
                />
              </main>

              <div className="detail-pane">
                <button type="button" className="link-btn back-button narrow-only" ref={backButton} onClick={goBack}>
                  <ArrowLeft size={16} /> Back to {backLabel}
                </button>
                {inspectingEdits ? (
                  <EditInspector
                    key={`${snapshot.path}:${snapshot.currentBranch}:${editVisit}`}
                    snapshot={snapshot}
                    edits={edits}
                    canAct={canAct}
                    signedAs={identity?.effective ?? null}
                    onSettings={openSettings}
                    onOpen={openWorkingFile}
                    onCheck={checkStatus}
                    onApply={(plan) => runAction(() => applySavePlan(snapshot.path, plan))}
                  />
                ) : (
                  <Inspector
                    key={selectedCommit?.hash}
                    viewing={viewing}
                    snapshot={snapshot}
                    commit={selectedCommit}
                    isHead={selectedCommit !== null && selectedCommit.hash === headHash}
                    details={commitDetails}
                    detailsLoading={commitDetailsLoading}
                    detailsError={commitDetailsError}
                    onJump={selectCommit}
                    onOpenFile={openCommitFile}
                    canAct={canAct}
                    runAction={runAction}
                    api={api}
                  />
                )}
              </div>
            </div>
          </>
        ) : (
          <main className="welcome">
            <div className="welcome-inner">
              <h1>See your project&rsquo;s history as a map</h1>
              <p className="welcome-lede">
                Open a local Git project to explore its history, see what changed and review your edits.
              </p>

              <div className="welcome-open">
                {projectForm}
                {defaultRepoPath && (
                  <div className="welcome-here">
                    <div>
                      <p className="welcome-here-label">Visual Git was started inside this project</p>
                      <p className="welcome-here-path">{defaultRepoPath}</p>
                    </div>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => {
                        setRepoPath(defaultRepoPath);
                        void openRepository(defaultRepoPath);
                      }}
                    >
                      Open this project
                    </button>
                  </div>
                )}
              </div>

              <div className="demo-welcome">
                <button className="btn" onClick={openDemo} aria-haspopup="dialog"><GraduationCap size={18} />Try the demo</button>
                <span>Learn Git with a sample picnic plan. No project needed.</span>
              </div>
              {recentList(chooseProject)}

              <p className="welcome-safety">
                Looking around leaves your files untouched.{" "}
                {readOnly ? "Read-only mode is on." : "You’ll see the Git command and confirm before anything changes."}
              </p>
            </div>
          </main>
        )}

        {guide.open && (
          <Modal label="Guide" className="side-layer" onClose={closeGuide}>
            <GuidePanel focusTerm={guide.term} canAct={canAct} onClose={closeGuide} onDemo={openDemo} />
          </Modal>
        )}

        {settingsOpen && (
          <Modal label="Settings" className="side-layer" onClose={closeSettings}>
            <SettingsPanel
              repoPath={snapshot?.path ?? null}
              projectName={snapshot?.name ?? null}
              readOnly={readOnly}
              theme={theme}
              onTheme={setTheme}
              onIdentityChange={setIdentity}
              onClose={closeSettings}
            />
          </Modal>
        )}

        {diffTarget && <DiffViewer target={diffTarget} diff={diffData} loading={diffLoading} error={diffError} onClose={closeDiff} />}
        <Demo open={demoOpen} onClose={() => setDemoOpen(false)} />
      </div>
    </GuideContext.Provider>
  );
}
