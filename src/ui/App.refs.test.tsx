import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GitCommitDetails, GitFileDiff, GitRepositorySnapshot } from "../lib/types";

const loadConfig = vi.fn();
const loadRepository = vi.fn();
const loadCommitDetails = vi.fn();
const loadCommitFileDiff = vi.fn();
const loadWorkingFileDiff = vi.fn();
const compareBranches = vi.fn();
const loadBranchFileDiff = vi.fn();
const suggestDirectories = vi.fn();
const loadWorkingState = vi.fn();
const applySavePlan = vi.fn();
const switchBranch = vi.fn();
const createBranch = vi.fn();
const loadIdentity = vi.fn();
const saveIdentity = vi.fn();
const clearProjectIdentity = vi.fn();
const browseFolder = vi.fn();

const knownIdentity = {
  global: { name: "Ada Lovelace", email: "ada@example.com" },
  project: null,
  effective: { name: "Ada Lovelace", email: "ada@example.com" }
};

vi.mock("../api", () => ({
  loadConfig: () => loadConfig(),
  loadRepository: (path: string, maxCount?: number) => loadRepository(path, maxCount),
  loadCommitDetails: (path: string, hash: string) => loadCommitDetails(path, hash),
  loadCommitFileDiff: (path: string, hash: string, filePath: string, oldPath?: string) =>
    loadCommitFileDiff(path, hash, filePath, oldPath),
  loadWorkingFileDiff: (path: string, filePath: string, scope: string) => loadWorkingFileDiff(path, filePath, scope),
  compareBranches: (path: string, base: string, head: string) => compareBranches(path, base, head),
  loadBranchFileDiff: (path: string, base: string, head: string, filePath: string, oldPath?: string) =>
    loadBranchFileDiff(path, base, head, filePath, oldPath),
  suggestDirectories: (prefix: string) => suggestDirectories(prefix),
  applySavePlan: (path: string, plan: unknown) => applySavePlan(path, plan),
  loadWorkingState: (path: string) => loadWorkingState(path),
  switchBranch: (path: string, branch: string) => switchBranch(path, branch),
  createBranch: (path: string, name: string, startPoint?: string) => createBranch(path, name, startPoint),
  loadIdentity: (path?: string | null) => loadIdentity(path),
  saveIdentity: (input: unknown) => saveIdentity(input),
  clearProjectIdentity: (path: string) => clearProjectIdentity(path),
  browseFolder: (path?: string, showHidden?: boolean) => browseFolder(path, showHidden)
}));

import { App } from "./App";

const snapshot: GitRepositorySnapshot = {
  path: "/repo",
  name: "repo",
  currentBranch: "main",
  defaultBranch: "main",
  head: "aaa1111",
  remotes: ["origin"],
  status: { clean: true, files: [], version: "clean" },
  truncated: false,
  commits: [
    {
      hash: "aaa1111aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      shortHash: "aaa1111",
      parents: ["bbb2222bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"],
      authorName: "Demo",
      authorEmail: "demo@example.local",
      date: "2026-06-09T16:20:00-04:00",
      committerDate: "2026-06-09T16:20:00-04:00",
      refs: [
        { kind: "local", name: "main", isCurrent: true },
        { kind: "local", name: "feature", isCurrent: false }
      ],
      subject: "Tip of main",
      body: ""
    },
    {
      hash: "bbb2222bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
      shortHash: "bbb2222",
      parents: [],
      authorName: "Demo",
      authorEmail: "demo@example.local",
      date: "2026-06-09T16:00:00-04:00",
      committerDate: "2026-06-09T16:00:00-04:00",
      refs: [{ kind: "local", name: "feature/older", isCurrent: false }],
      subject: "Older feature work",
      body: ""
    }
  ]
};

const defaultDetails: GitCommitDetails = {
  hash: "aaa1111aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  base: "bbb2222bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
  files: [{ path: "src/index.ts", status: "M", additions: 4, deletions: 1 }]
};

const sampleDiff: GitFileDiff = {
  patch: "diff --git a/src/index.ts b/src/index.ts\n--- a/src/index.ts\n+++ b/src/index.ts\n@@ -1,2 +1,3 @@\n const a = 1;\n-const b = 2;\n+const b = 3;\n+const c = 4;\n",
  truncated: false
};

const dirtySnapshot: GitRepositorySnapshot = {
  ...snapshot,
  status: {
    clean: false,
    version: "edits",
    files: [
      { path: "staged.ts", index: "A", workingTree: " " },
      { path: "modified.ts", index: " ", workingTree: "M" },
      { path: "newfile.ts", index: "?", workingTree: "?" }
    ]
  }
};

async function loadApp(data: GitRepositorySnapshot = snapshot, config = { defaultRepoPath: "/repo", readOnly: false }) {
  loadConfig.mockResolvedValue(config);
  loadRepository.mockResolvedValue(data);
  loadCommitDetails.mockResolvedValue(defaultDetails);
  loadCommitFileDiff.mockResolvedValue(sampleDiff);
  loadWorkingFileDiff.mockResolvedValue(sampleDiff);
  loadWorkingState.mockResolvedValue({ status: data.status, head: data.head, currentBranch: data.currentBranch });
  suggestDirectories.mockResolvedValue([]);

  render(<App />);
  await waitFor(() => expect(screen.getByLabelText("Project folder")).toHaveValue("/repo"));
  fireEvent.click(screen.getByRole("button", { name: "Open project" }));
  await waitFor(() => expect(screen.getByRole("tablist")).toBeInTheDocument());
}

function resetMocks() {
  localStorage.clear();
  window.history.replaceState(null, "", "/");
  for (const mock of [
    loadConfig,
    loadRepository,
    loadCommitDetails,
    loadCommitFileDiff,
    loadWorkingFileDiff,
    compareBranches,
    loadBranchFileDiff,
    suggestDirectories,
    loadWorkingState,
    applySavePlan,
    switchBranch,
    createBranch,
    loadIdentity,
    saveIdentity,
    clearProjectIdentity,
    browseFolder
  ]) {
    mock.mockReset();
  }
  loadIdentity.mockResolvedValue(knownIdentity);
}

const inspector = () => screen.getByRole("complementary", { name: "Selected save point" });
const mapRows = () => document.querySelectorAll(".map-row:not(.is-pending)");

describe("App navigation and inspector", () => {
  beforeEach(resetMocks);
  afterEach(cleanup);

  it("resolves a substring branch name to its own commit, not the longer branch's", async () => {
    await loadApp();

    fireEvent.click(screen.getByRole("button", { name: "feature/older" }));
    await waitFor(() => expect(within(inspector()).getByText("Older feature work")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "feature" }));
    await waitFor(() => expect(within(inspector()).getByText("Tip of main")).toBeInTheDocument());
  });

  it("toggles aria-selected on the sidebar tabs", async () => {
    await loadApp();

    const linesTab = screen.getByRole("tab", { name: /Lines/i });
    const projectTab = screen.getByRole("tab", { name: /Project/i });
    expect(linesTab).toHaveAttribute("aria-selected", "true");

    fireEvent.click(projectTab);
    expect(projectTab).toHaveAttribute("aria-selected", "true");
    expect(linesTab).toHaveAttribute("aria-selected", "false");
  });

  it("highlights search matches without removing other save points from the map", async () => {
    await loadApp();

    fireEvent.change(screen.getByLabelText("Search save points"), { target: { value: "Older" } });

    expect(screen.getByText(/Match 1 of 1/i)).toBeInTheDocument();
    expect(mapRows()).toHaveLength(2);
    expect(document.querySelectorAll(".map-row.is-match")).toHaveLength(1);
  });

  it("reveals the first result, then steps in both directions from the selected row", async () => {
    await loadApp();
    const search = screen.getByLabelText("Search save points");
    fireEvent.change(search, { target: { value: "Demo" } });
    expect(screen.getByText("Match 1 of 2")).toBeVisible();
    expect(inspector()).toHaveTextContent("Older feature work");
    expect(document.querySelector(".map-row.is-selected")).toHaveTextContent("Older feature work");
    fireEvent.keyDown(search, { key: "Enter" });
    expect(screen.getByText("Match 2 of 2")).toBeVisible();
    expect(inspector()).toHaveTextContent("Tip of main");
    fireEvent.keyDown(search, { key: "Enter", shiftKey: true });
    expect(screen.getByText("Match 1 of 2")).toBeVisible();
    expect(inspector()).toHaveTextContent("Older feature work");
  });

  it("offers a scoped search for older history and opens the first newly loaded match", async () => {
    await loadApp({ ...snapshot, truncated: true });
    loadRepository.mockResolvedValueOnce({
      ...snapshot,
      commits: [...snapshot.commits, { ...snapshot.commits[1], hash: "fff4444", subject: "Old observatory", refs: [] }]
    });
    expect(document.querySelector(".map-scroll")?.firstElementChild).toHaveClass("map-more");
    fireEvent.change(screen.getByLabelText("Search save points"), { target: { value: "observatory" } });
    expect(screen.getByText("No matches in 2 loaded save points")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Search older history" }));
    expect(await screen.findByText("Match 1 of 1")).toBeVisible();
    expect(inspector()).toHaveTextContent("Old observatory");
    expect(loadRepository).toHaveBeenLastCalledWith("/repo", 600);
    expect(screen.queryByText("Search older history")).not.toBeInTheDocument();
  });

  it("keeps the current line first and distinct from a preview on another line", async () => {
    await loadApp();
    const branches = within(screen.getByRole("tabpanel")).getAllByRole("listitem");
    expect(branches[0]).toHaveTextContent("main");
    fireEvent.click(screen.getByRole("button", { name: "feature/older" }));
    expect(document.querySelector(".map-row.is-head")).not.toHaveClass("is-dim");
    expect(inspector()).toHaveTextContent("Viewing feature/older");
    expect(screen.getAllByRole("button", { name: /^Switch to / })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Find me" }));
    expect(document.querySelector(".map-row.is-head")).toHaveClass("is-selected");
    expect(inspector()).toHaveTextContent("Tip of main");
    expect(screen.queryByRole("button", { name: /^Switch to / })).not.toBeInTheDocument();
  });

  it("keeps the current project and note open after a failed folder switch", async () => {
    await loadApp(dirtySnapshot);
    fireEvent.click(screen.getByRole("button", { name: "Review edits" }));
    fireEvent.change(screen.getByLabelText("What did you change?"), { target: { value: "Continue here" } });
    loadRepository.mockRejectedValueOnce(new Error("This folder has no Git history."));
    fireEvent.click(screen.getByTitle("Open a different project"));
    const dialog = screen.getByRole("dialog", { name: "Open a different project" });
    fireEvent.change(within(dialog).getByLabelText("Project folder"), { target: { value: "/not-a-project" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Open project" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("no Git history");
    expect(within(dialog).getByRole("button", { name: /Browse/ })).toBeEnabled();
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByLabelText("What did you change?")).toHaveValue("Continue here");
    expect(window.location.search).toContain("path=%2Frepo");
  });

  it("loads changed files for the selected commit and opens the diff viewer in both layouts", async () => {
    await loadApp();

    fireEvent.click(await screen.findByRole("button", { name: /index\.ts/i }));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("src/index.ts")).toBeInTheDocument();
    await waitFor(() => expect(within(dialog).getByText("+const b = 3;")).toBeInTheDocument());
    expect(within(dialog).getByText("Lines 1–3")).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: /Side-by-side/i }));
    expect(within(dialog).getByText("Before")).toBeInTheDocument();
    expect(within(dialog).getByText("const b = 2;")).toBeInTheDocument();
    expect(within(dialog).getByText("const b = 3;")).toBeInTheDocument();
  });

  it("says where you are in plain words and marks HEAD on the map", async () => {
    await loadApp();

    const situation = screen.getByRole("status", { name: "Where you are" });
    expect(situation).toHaveTextContent("You are on main");
    expect(situation).toHaveTextContent("Everything is saved.");
    expect(document.querySelectorAll(".map-row.is-head")).toHaveLength(1);
    expect(within(inspector()).getByText("You are here")).toBeInTheDocument();
  });

  it("pairs plain words with git terms and opens the glossary entry for a term", async () => {
    await loadApp();

    expect(within(inspector()).getByText(/^Save point$/)).toBeInTheDocument();
    fireEvent.click(within(inspector()).getByRole("button", { name: "What does commit mean?" }));

    const guide = screen.getByRole("complementary", { name: "Guide" });
    expect(within(guide).getByText("How to read the map")).toBeInTheDocument();
    expect(guide.querySelector(".glossary-entry.focused")).toHaveTextContent("Save point");
  });

  it("follows a line of work on the map and stops when asked", async () => {
    await loadApp();

    fireEvent.click(screen.getByRole("button", { name: "main" }));
    const chip = screen.getByRole("button", { name: /Following: main/ });
    fireEvent.click(chip);
    expect(screen.queryByText("Following: main")).not.toBeInTheDocument();
  });

  it("draws one joining track for a merge and keeps the legend visible", async () => {
    const mergeSnapshot: GitRepositorySnapshot = {
      ...snapshot,
      head: "ccc3333",
      commits: [
        {
          ...snapshot.commits[0],
          hash: "ccc3333ccccccccccccccccccccccccccccccccc",
          shortHash: "ccc3333",
          parents: ["bbb2222bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", "ddd4444ddddddddddddddddddddddddddddddddd"],
          date: "2026-06-09T16:30:00-04:00",
          committerDate: "2026-06-09T16:30:00-04:00",
          refs: [{ kind: "local", name: "main", isCurrent: true }],
          subject: "Merge feature into main"
        },
        {
          ...snapshot.commits[0],
          hash: "ddd4444ddddddddddddddddddddddddddddddddd",
          shortHash: "ddd4444",
          parents: ["bbb2222bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"],
          date: "2026-06-09T16:15:00-04:00",
          committerDate: "2026-06-09T16:15:00-04:00",
          refs: [{ kind: "local", name: "feature/side", isCurrent: false }],
          subject: "Side feature work"
        },
        { ...snapshot.commits[1], refs: [], subject: "Base main commit" }
      ]
    };
    await loadApp(mergeSnapshot);

    const legend = screen.getByRole("region", { name: "Map legend" });
    expect(within(legend).getByText("Unsaved edits")).toBeInTheDocument();
    expect(document.querySelectorAll(".map-canvas path.track.joining")).toHaveLength(1);
    expect(document.querySelectorAll(".map-canvas path.track:not(.joining)")).toHaveLength(2);
    expect(document.querySelector(".map-row.is-head .row-tag")).toHaveTextContent("merge");
  });
});

describe("App actions on unsaved edits", () => {
  beforeEach(resetMocks);
  afterEach(cleanup);

  it("shows an unsaved-edits stop on the map that opens the grouped edits list", async () => {
    await loadApp(dirtySnapshot);

    expect(screen.getByRole("status", { name: "Where you are" })).toHaveTextContent(
      "3 files changed · 1 included"
    );
    fireEvent.click(screen.getByRole("button", { name: /Unsaved edits: 3 files changed/ }));

    expect(screen.getByText("Ready to save")).toBeInTheDocument();
    expect(screen.getByText("Not included yet")).toBeInTheDocument();
    expect(screen.getByText("New files")).toBeInTheDocument();
    for (const name of ["staged.ts", "modified.ts", "newfile.ts"]) {
      expect(within(screen.getByRole("tabpanel")).getByText(name)).toBeInTheDocument();
    }
  });

  it("synchronizes the pending stop, file selection and note across history and tabs", async () => {
    await loadApp(dirtySnapshot);
    const pending = screen.getByRole("button", { name: /Unsaved edits: 3 files/ });
    fireEvent.click(mapRows()[0]);
    fireEvent.click(pending);
    expect(pending).toHaveAttribute("aria-current", "true");
    expect(document.querySelector(".map-row.is-selected:not(.is-pending)")).toBeNull();
    expect(screen.queryByRole("complementary", { name: "Selected save point" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /modified.ts Edited/ }));
    fireEvent.click(screen.getByRole("button", { name: "Include modified.ts" }));
    fireEvent.change(screen.getByLabelText("What did you change?"), { target: { value: "My draft" } });
    fireEvent.click(mapRows()[0]);
    expect(inspector()).toHaveTextContent("Older feature work");
    expect(pending).not.toHaveAttribute("aria-current");
    fireEvent.click(screen.getByRole("tab", { name: "Project" }));
    fireEvent.click(screen.getByRole("tab", { name: /Edits/ }));
    expect(screen.getByLabelText("What did you change?")).toHaveValue("My draft");
    expect(screen.getByRole("button", { name: "Leave out modified.ts" })).toBeVisible();
    expect(pending).toHaveClass("is-selected");
    expect(applySavePlan).not.toHaveBeenCalled();
  });

  it("previews a partly staged file once with two different diffs and preserves the later edits at review", async () => {
    const partial = { ...snapshot, status: {
      clean: false, version: "day5", files: [{ path: "Notes.md", index: "M", workingTree: "M" }]
    } };
    await loadApp(partial);
    loadWorkingFileDiff.mockImplementation(async (_repo, _path, scope) => ({
      patch: `@@ -0,0 +1,1 @@\n+${scope === "staged" ? "Day 4" : "Day 5"}\n`, truncated: false
    }));
    fireEvent.click(screen.getByRole("tab", { name: /Edits/ }));
    expect(within(screen.getByRole("tabpanel")).getAllByText("Notes.md")).toHaveLength(1);
    expect(await screen.findByText("+Day 4")).toBeVisible();
    expect(document.querySelector(".edit-preview.included")).toHaveTextContent("+Day 4");
    expect(document.querySelector(".edit-preview.included")).not.toHaveTextContent("+Day 5");
    expect(document.querySelector(".edit-preview.excluded")).toHaveTextContent("+Day 5");
    fireEvent.change(screen.getByLabelText("What did you change?"), { target: { value: "Save day four" } });
    fireEvent.click(screen.getByRole("button", { name: "Review save" }));
    const review = await screen.findByRole("complementary", { name: "Review your selection" });
    expect(review).toHaveTextContent("Earlier edits only");
    expect(review).toHaveTextContent("Later edits only");
    expect(review).toHaveTextContent('git commit -m "Save day four"');
    expect(review).not.toHaveTextContent("git add");
    fireEvent.click(within(review).getByRole("button", { name: "Back to edits" }));
    expect(applySavePlan).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/Which edits/), { target: { value: "all" } });
    expect(loadWorkingFileDiff).toHaveBeenLastCalledWith("/repo", "Notes.md", "all");
    expect(screen.queryByText("Left out")).not.toBeInTheDocument();
    expect(screen.getByLabelText("What did you change?")).toHaveValue("Save day four");
  });

  it("keeps practice separate from an open project and resumes without losing the real draft", async () => {
    await loadApp(dirtySnapshot);
    fireEvent.click(screen.getByRole("button", { name: "Review edits" }));
    fireEvent.change(screen.getByLabelText("What did you change?"), { target: { value: "Real draft" } });
    const learn = screen.getByRole("button", { name: "Learn Git" });
    fireEvent.click(learn);
    const demo = screen.getByRole("dialog", { name: "Interactive Git demo" });
    fireEvent.click(within(demo).getByRole("button", { name: /Try a branch/ }));
    fireEvent.click(within(demo).getByRole("button", { name: "Create & switch to drinks" }));
    fireEvent.click(within(demo).getByRole("button", { name: "Add & save lemonade" }));
    fireEvent.keyDown(demo, { key: "Escape" });
    expect(screen.getByLabelText("What did you change?")).toHaveValue("Real draft");
    fireEvent.click(learn);
    expect(screen.getByText("Check the original")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Exit demo" }));
    expect(createBranch).not.toHaveBeenCalled();
    expect(switchBranch).not.toHaveBeenCalled();
    expect(applySavePlan).not.toHaveBeenCalled();
    expect(saveIdentity).not.toHaveBeenCalled();
  });

  it("leaves the confirmation when a file is selected, without losing the note", async () => {
    await loadApp(dirtySnapshot);
    fireEvent.click(screen.getByRole("button", { name: "Review edits" }));
    fireEvent.change(screen.getByLabelText("What did you change?"), { target: { value: "My draft" } });
    fireEvent.click(screen.getByRole("button", { name: "Review save" }));
    expect(await screen.findByRole("button", { name: "Save now" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "modified.ts Edited" }));
    expect(screen.getByRole("button", { name: "Include modified.ts" })).toBeVisible();
    expect(screen.getByLabelText("What did you change?")).toHaveValue("My draft");
    expect(screen.queryByRole("button", { name: "Save now" })).not.toBeInTheDocument();
    expect(applySavePlan).not.toHaveBeenCalled();
  });

  it("keeps shortcuts inside a diff and restores focus without applying a file choice", async () => {
    await loadApp(dirtySnapshot);
    fireEvent.click(screen.getByRole("button", { name: "Review edits" }));
    const trigger = screen.getByRole("button", { name: /View full diff/ });
    trigger.focus();
    fireEvent.click(trigger);
    const dialog = screen.getByRole("dialog");
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    fireEvent.keyDown(document.activeElement!, { key: "k" });
    fireEvent.keyDown(document.activeElement!, { key: "d" });
    expect(document.querySelector(".map-panel")).toHaveClass("density-roomy");
    expect(document.querySelector(".is-pending")).toHaveAttribute("aria-current", "true");
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(trigger).toHaveFocus();
    expect(applySavePlan).not.toHaveBeenCalled();
  });

  it("checks external edits on focus and invalidates the review when the files change", async () => {
    await loadApp();
    loadWorkingState.mockResolvedValue({ ...dirtySnapshot });
    fireEvent.focus(window);
    fireEvent.click(await screen.findByRole("button", { name: "Review edits" }));
    fireEvent.change(screen.getByLabelText("What did you change?"), { target: { value: "Fix it" } });
    fireEvent.click(screen.getByRole("button", { name: "Review save" }));
    expect(await screen.findByRole("button", { name: "Save now" })).toBeEnabled();
    loadWorkingState.mockResolvedValue({ ...dirtySnapshot, status: { ...dirtySnapshot.status, version: "new" } });
    fireEvent.focus(window);
    expect(await screen.findByRole("alert")).toHaveTextContent("changed during review");
    expect(screen.queryByRole("button", { name: "Save now" })).toBeNull();
    expect(screen.getByLabelText("What did you change?")).toHaveValue("Fix it");
    expect(applySavePlan).not.toHaveBeenCalled();
  });

  it("opens first-save guidance with an expandable folder of individual files", async () => {
    await loadApp({ ...snapshot, commits: [], head: "", status: {
      clean: false, version: "new", files: ["photos/a", "photos/b", "photos/c"].map((path) => ({ path, index: "?", workingTree: "?" }))
    } });
    expect(screen.getByRole("tab", { name: /Edits/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Choose the files for your first save.")).toBeVisible();
    expect(screen.queryByRole("region", { name: "Map legend" })).not.toBeInTheDocument();
    const folder = screen.getByRole("button", { name: /photos.*3/ });
    expect(folder).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(folder);
    expect(screen.queryByRole("button", { name: "photos/b New" })).not.toBeInTheDocument();
    fireEvent.click(folder);
    fireEvent.click(screen.getByRole("button", { name: "photos/b New" }));
    fireEvent.click(screen.getByRole("button", { name: "Include photos/b" }));
    expect(screen.getByText("1 of 3 included")).toBeInTheDocument();
    expect(applySavePlan).not.toHaveBeenCalled();
  });

  it("keeps inclusion local until confirming the exact selection command", async () => {
    applySavePlan.mockResolvedValue({ ok: true, summary: "Updated your selection.", command: "git add -- modified.ts" });
    await loadApp(dirtySnapshot);
    fireEvent.click(screen.getByRole("tab", { name: /Edits/ }));
    fireEvent.click(screen.getByRole("button", { name: /modified\.ts Edited/ }));
    fireEvent.click(screen.getByRole("button", { name: "Include modified.ts" }));
    expect(applySavePlan).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Review selection only" }));
    const review = await screen.findByRole("complementary", { name: "Review your selection" });
    expect(within(review).getByText("git add -- modified.ts")).toBeInTheDocument();
    expect(within(review).getByRole("heading", { name: /Update the selection/ })).toHaveFocus();
    expect(applySavePlan).not.toHaveBeenCalled();
    fireEvent.click(within(review).getByRole("button", { name: "Apply selection" }));
    await waitFor(() => expect(applySavePlan).toHaveBeenCalledWith("/repo", {
      version: "edits", include: ["modified.ts"], leaveOut: [], message: undefined
    }));
    expect(await screen.findByText(/Updated your selection/)).toBeInTheDocument();
  });

  it("asks before saving a save point and only commits after confirmation", async () => {
    applySavePlan.mockResolvedValue({ ok: true, summary: "Saved.", command: 'git commit -m "Fix it"', hash: "aaa1111aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" });
    await loadApp(dirtySnapshot);
    fireEvent.click(screen.getByRole("tab", { name: /Edits/ }));

    const saveButton = screen.getByRole("button", { name: "Review save" });
    expect(saveButton).toBeDisabled();
    fireEvent.change(screen.getByLabelText("What did you change?"), { target: { value: "Fix it" } });
    fireEvent.click(saveButton);

    const confirm = await screen.findByRole("complementary", { name: "Review your selection" });
    expect(within(confirm).getByRole("heading", { name: "Save 1 file to main?" })).toHaveFocus();
    expect(loadWorkingState).toHaveBeenCalledWith("/repo");
    expect(within(confirm).getByText('git commit -m "Fix it"')).toBeInTheDocument();
    expect(applySavePlan).not.toHaveBeenCalled();

    fireEvent.click(within(confirm).getByRole("button", { name: "Save now" }));
    await waitFor(() => expect(applySavePlan).toHaveBeenCalledWith("/repo", {
      version: "edits", include: [], leaveOut: [], message: "Fix it"
    }));
  });

  it("explains a refused switch in place instead of failing silently", async () => {
    switchBranch.mockRejectedValue(new Error("You have unsaved changes that would be lost."));
    await loadApp(dirtySnapshot);

    expect(screen.queryByRole("button", { name: "Switch to feature" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "feature" }));
    expect(inspector()).toHaveTextContent("You’re still on main");
    fireEvent.click(screen.getByRole("button", { name: "Switch to feature" }));
    const confirm = screen.getByRole("group", { name: "Switch to feature?" });
    expect(switchBranch).not.toHaveBeenCalled();
    fireEvent.click(within(confirm).getByRole("button", { name: "Switch to feature" }));

    expect(await within(confirm).findByRole("alert")).toHaveTextContent("would be lost");
  });

  it("warns before saving when git does not know the user's name, and opens Settings to fix it", async () => {
    const empty = { global: { name: "", email: "" }, project: null, effective: { name: "", email: "" } };
    loadIdentity.mockResolvedValue(empty);
    saveIdentity.mockResolvedValue({
      ok: true,
      summary: "Your saves will now be signed Grace Hopper <grace@example.com>.",
      command: 'git config --global user.name "Grace Hopper" && git config --global user.email grace@example.com',
      identity: {
        global: { name: "Grace Hopper", email: "grace@example.com" },
        project: { path: "/repo", name: "", email: "" },
        effective: { name: "Grace Hopper", email: "grace@example.com" }
      }
    });
    await loadApp(dirtySnapshot);
    fireEvent.click(screen.getByRole("tab", { name: /Edits/ }));
    fireEvent.change(screen.getByLabelText("What did you change?"), { target: { value: "Fix it" } });

    expect(await screen.findByText("Git needs your name and email before it can save.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Review save" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Add my name" }));
    const settings = await screen.findByRole("complementary", { name: "Settings" });
    fireEvent.change(await within(settings).findByLabelText("Name"), { target: { value: "Grace Hopper" } });
    fireEvent.change(within(settings).getByLabelText("Email"), { target: { value: "grace@example.com" } });
    expect(within(settings).getByText(/git config --global user.name "Grace Hopper"/)).toBeInTheDocument();
    fireEvent.click(within(settings).getByRole("button", { name: "Save name and email" }));

    await waitFor(() =>
      expect(saveIdentity).toHaveBeenCalledWith({ name: "Grace Hopper", email: "grace@example.com", scope: "global", path: "/repo" })
    );
    expect(await within(settings).findByText(/signed Grace Hopper/)).toBeInTheDocument();
    expect(await screen.findByText("Grace Hopper", { selector: ".signed-as strong" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Review save" })).toBeEnabled();
  });

  it("shows a long save point note as readable text that unfolds, not a cramped scroll box", async () => {
    const body = Array.from({ length: 10 }, (_, i) => `- Detail line ${i + 1}`).join("\n");
    await loadApp({ ...snapshot, commits: [{ ...snapshot.commits[0], body }, ...snapshot.commits.slice(1)] });

    const note = await within(inspector()).findByText(/Detail line 1\b/);
    expect(note.tagName).toBe("P");
    expect(note).toHaveClass("folded");
    const toggle = within(inspector()).getByRole("button", { name: "Show the whole note" });
    fireEvent.click(toggle);
    expect(note).not.toHaveClass("folded");
    expect(within(inspector()).getByRole("button", { name: "Show less" })).toHaveAttribute("aria-expanded", "true");
  });

  it("hides every changing action in read-only mode", async () => {
    await loadApp(dirtySnapshot, { defaultRepoPath: "/repo", readOnly: true });

    expect(screen.queryByRole("button", { name: "Switch to feature" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Start a new line of work")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: /Edits/ }));
    expect(screen.queryByLabelText("What did you change?")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Include modified\.ts/ })).not.toBeInTheDocument();
  });
});

describe("App welcome screen", () => {
  beforeEach(resetMocks);
  afterEach(cleanup);

  it("starts practice without opening a repository and returns to the Guide in read-only mode", async () => {
    loadConfig.mockResolvedValue({ defaultRepoPath: null, readOnly: true });
    suggestDirectories.mockResolvedValue([]);
    render(<App />);
    await screen.findByText(/Read-only mode is on/);
    fireEvent.click(screen.getByRole("button", { name: "Try the demo" }));
    fireEvent.click(screen.getByRole("button", { name: "Start tracking the folder" }));
    fireEvent.click(screen.getByRole("button", { name: "Exit demo" }));
    fireEvent.click(screen.getByRole("button", { name: "Guide" }));
    fireEvent.click(screen.getByRole("button", { name: "Try the interactive demo" }));
    expect(screen.getByRole("heading", { name: "Sign your work" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Exit demo" }));
    expect(screen.getByRole("dialog", { name: "Guide" })).toBeVisible();
    expect(loadRepository).not.toHaveBeenCalled();
  });

  it("offers the folder field and the project the server was started in", async () => {
    loadConfig.mockResolvedValue({ defaultRepoPath: "/workspace/demo", readOnly: false });
    suggestDirectories.mockResolvedValue([]);
    render(<App />);
    expect(screen.getByText(/history as a map/)).toBeInTheDocument();
    expect(screen.getByLabelText("Project folder")).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Open this project" })).toBeInTheDocument();
  });
});

describe("Folder browser", () => {
  beforeEach(resetMocks);
  afterEach(cleanup);

  const places = [
    { label: "Home", path: "/home/ada" },
    { label: "Computer", path: "/" }
  ];

  it("lets people click through folders and open a project without typing a path", async () => {
    loadConfig.mockResolvedValue({ defaultRepoPath: null, readOnly: false });
    loadRepository.mockResolvedValue(snapshot);
    loadCommitDetails.mockResolvedValue(defaultDetails);
    suggestDirectories.mockResolvedValue([]);
    browseFolder.mockImplementation(async (path?: string) => {
      if (path === "/home/ada/Projects") {
        return {
          path: "/home/ada/Projects",
          parent: "/home/ada",
          isGitRepo: false,
          entries: [
            { name: "notes", path: "/home/ada/Projects/notes", isGitRepo: false },
            { name: "website", path: "/home/ada/Projects/website", isGitRepo: true }
          ],
          places,
          truncated: false
        };
      }
      return {
        path: "/home/ada",
        parent: "/home",
        isGitRepo: false,
        entries: [{ name: "Projects", path: "/home/ada/Projects", isGitRepo: false }],
        places,
        truncated: false
      };
    });

    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: /Browse/ }));
    const dialog = await screen.findByRole("dialog", { name: "Choose a project folder" });
    fireEvent.click(await within(dialog).findByRole("button", { name: /Projects/ }));
    await waitFor(() => expect(browseFolder).toHaveBeenLastCalledWith("/home/ada/Projects", false));
    expect(await within(dialog).findByText("1 project in this folder. Click Open next to one.")).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: "Open website" }));
    await waitFor(() => expect(loadRepository).toHaveBeenCalledWith("/home/ada/Projects/website", expect.any(Number)));
    expect(screen.queryByRole("dialog", { name: "Choose a project folder" })).not.toBeInTheDocument();
  });
});
