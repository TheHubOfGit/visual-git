// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, realpath, rename, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { applySavePlan, readRepositorySnapshot, readWorkingFileDiff, readWorkingState } from "./git";

describe("reviewing edits", () => {
  let repo: string;
  const git = (...args: string[]) => execFileSync("git", args, { cwd: repo, encoding: "utf8" });
  const write = (file: string, content: string) => writeFile(path.join(repo, file), content);
  const save = async (include: string[], leaveOut: string[] = [], message?: string) => {
    const { status } = await readWorkingState(repo);
    return applySavePlan(repo, { include, leaveOut, message, version: status.version });
  };

  beforeEach(async () => {
    repo = await realpath(await mkdtemp(path.join(tmpdir(), "visual-git-review-")));
    git("init", "-q", "-b", "main");
    git("config", "user.name", "Reviewer");
    git("config", "user.email", "review@example.invalid");
    git("config", "commit.gpgsign", "false");
    git("config", "core.hooksPath", path.join(repo, ".git", "no-hooks"));
  });
  afterEach(async () => { await rm(repo, { recursive: true, force: true }); });

  it("opens empty history, lists individual new files and saves just the chosen file", async () => {
    const empty = await readRepositorySnapshot(repo);
    expect(empty.head).toBe("");
    expect(empty.commits).toHaveLength(0);
    expect(empty.currentBranch).toBe("main");
    await mkdir(path.join(repo, "Trip photos"));
    await write("Trip photos/a b", "spring\n");
    await write("Trip photos/c", "summer\n");
    const state = await readWorkingState(repo);
    expect(state.status.files.map(f => f.path)).toEqual(["Trip photos/a b", "Trip photos/c"]);
    expect((await readWorkingFileDiff(repo, "Trip photos/a b", "unstaged")).patch).toMatch(/\+spring$/);
    await save(["Trip photos/a b"], [], "First save");
    expect(git("ls-tree", "-r", "--name-only", "HEAD")).toBe("Trip photos/a b\n");
    expect((await readWorkingState(repo)).status.files.map(f => f.path)).toEqual(["Trip photos/c"]);
  });

  it("previews and saves precisely the staged part while leaving new lines on disk", async () => {
    await write("notes", "day 3\n");
    await save(["notes"], [], "Start");
    await write("notes", "day 3\nday 4\n");
    await save(["notes"]);
    await write("notes", "day 3\nday 4\nday 5\n");
    const staged = await readWorkingFileDiff(repo, "notes", "staged");
    const unstaged = await readWorkingFileDiff(repo, "notes", "unstaged");
    expect(staged.patch).toContain("+day 4");
    expect(staged.patch).not.toContain("day 5");
    expect(unstaged.patch).toContain("+day 5");
    expect(unstaged.patch).not.toContain("+day 4");
    await save([], [], "Only day four");
    expect(git("show", "HEAD:notes")).toBe("day 3\nday 4\n");
    expect(git("diff")).toContain("+day 5");
  });

  it("refuses a stale review even if the branch and file status letters stayed the same", async () => {
    await write("draft", "a");
    const { status } = await readWorkingState(repo);
    await write("draft", "a second edit");
    await expect(applySavePlan(repo, { version: status.version, include: ["draft"], leaveOut: [], message: "A" })).rejects.toThrow(/changed during review/);
    expect(git("ls-files")).toBe("");
    await save(["draft"]);
    const ready = await readWorkingState(repo);
    await write("draft", "different");
    git("add", "draft");
    await expect(applySavePlan(repo, { version: ready.status.version, include: [], leaveOut: [], message: "A" })).rejects.toThrow(/changed during review/);
  });

  it("applies a mix of choices and treats special characters in file names literally", async () => {
    await write("a[1]", "one");
    await write("a1", "two");
    await write("b", "three");
    await save(["b"]);
    const result = await save(["a[1]"], ["b"], "A single file");
    expect(result.command).toMatch(/git rm --cached -- b\ngit --literal-pathspecs add -- "a\[1\]"\ngit commit/);
    expect(git("ls-files")).toBe("a[1]\n");
    expect(await readFile(path.join(repo, "b"), "utf8")).toBe("three");
  });

  it("keeps the two names in a rename together, including when leaving it out", async () => {
    await write("a file", "notes\n");
    await save(["a file"], [], "Start");
    await rename(path.join(repo, "a file"), path.join(repo, "new name"));
    git("add", "-A");
    const { status } = await readWorkingState(repo);
    expect(status.files).toEqual([{ index: "R", workingTree: " ", path: "new name", oldPath: "a file" }]);
    expect((await readWorkingFileDiff(repo, "new name", "staged")).patch).toContain("rename from a file");
    await save([], ["new name"]);
    expect(git("diff", "--cached")).toBe("");
    expect(await readFile(path.join(repo, "new name"), "utf8")).toBe("notes\n");
  });

  it("keeps an older checked-out branch and its current marker in a small page", async () => {
    await write("first.txt", "first");
    await save(["first.txt"], [], "Base");
    git("branch", "archive");
    for (let i = 1; i <= 4; i++) git("commit", "--allow-empty", "-qm", `Follow-up ${i}`);
    git("switch", "-q", "archive");
    const data = await readRepositorySnapshot(repo, 3);
    expect(data.truncated).toBe(true);
    expect(data.commits).toHaveLength(3);
    expect(data.commits.find((c) => c.hash === data.head)?.refs).toContainEqual({
      kind: "local", name: "archive", isCurrent: true
    });
  });

  it("replaces an earlier selection with the reviewed latest version on a first save", async () => {
    await write("entry", "day 1\n");
    await save(["entry"]);
    await write("entry", "day 1\nday 2\n");
    const earlier = await readWorkingFileDiff(repo, "entry", "staged");
    const later = await readWorkingFileDiff(repo, "entry", "unstaged");
    const all = await readWorkingFileDiff(repo, "entry", "all");
    expect(earlier.patch).toContain("+day 1");
    expect(earlier.patch).not.toContain("day 2");
    expect(later.patch).toContain("+day 2");
    expect(all.patch).toContain("+day 1\n+day 2");
    await save(["entry"], [], "Both days");
    expect(git("show", "HEAD:entry")).toBe("day 1\nday 2\n");
  });

  it("keeps the chosen file and leaves a different partially included file on disk", async () => {
    await write("notes", "one\n");
    await save(["notes"], [], "First");
    await write("notes", "one\ntwo\n");
    await save(["notes"]);
    await write("notes", "one\ntwo\nthree\n");
    await write("other", "save me\n");
    await save(["other"], ["notes"], "Just the other file");
    expect(git("show", "HEAD:notes")).toBe("one\n");
    expect(git("diff", "--cached")).toBe("");
    expect(git("diff")).toContain("+two\n+three");
  });

  it("handles empty, binary and large new files without inventing a text diff", async () => {
    await write("empty", "");
    await writeFile(path.join(repo, "binary"), Buffer.from([0, 255, 1]));
    await write("many", "\n".repeat(200_001));
    expect((await readWorkingFileDiff(repo, "empty")).patch).not.toContain("@@");
    expect((await readWorkingFileDiff(repo, "binary")).patch).toContain("Binary file");
    const large = await readWorkingFileDiff(repo, "many");
    expect(large.truncated).toBe(true);
    expect(large.patch.length).toBeLessThanOrEqual(200_000);
  });

  it.skipIf(process.platform === "win32")("previews a new symlink as the link text", async () => {
    await write("article", "contents of article");
    await symlink("article", path.join(repo, "link"));
    const diff = await readWorkingFileDiff(repo, "link");
    expect(diff.patch).toContain("+article");
    expect(diff.patch).not.toContain("contents of article");
  });

  it("does not interleave two reviews from different windows", async () => {
    await write("a", "a");
    await write("b", "b");
    const { status } = await readWorkingState(repo);
    const outcomes = await Promise.allSettled(["a", "b"].map((name) =>
      applySavePlan(repo, { version: status.version, include: [name], leaveOut: [], message: name })
    ));
    expect(outcomes.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(git("rev-list", "--count", "HEAD").trim()).toBe("1");
    expect(git("ls-tree", "--name-only", "HEAD").trim()).toMatch(/^[ab]$/);
    expect((await readWorkingState(repo)).status.files).toHaveLength(1);
  });
});
