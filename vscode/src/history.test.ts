// @vitest-environment node
import { execFileSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { beforeEach, afterEach, expect, it } from "vitest";
import { readFileTimeline, readSnapshotDiff } from "../../server/git";

let root: string;
const git = (...args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
const commit = (subject: string) => {
  git("add", ".");
  git("commit", "-qm", subject);
  return git("rev-parse", "HEAD");
};

beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), "visual-git-vscode-"));
  git("init", "-q", "-b", "main");
  git("config", "user.name", "History");
  git("config", "user.email", "test@example.org");
  git("config", "commit.gpgsign", "false");
  git("config", "core.hooksPath", path.join(root, ".git", "unused"));
  await writeFile(path.join(root, "plan.txt"), "Lunch\n");
  commit("Start a plan");
});
afterEach(() => rm(root, { recursive: true, force: true }));

it("follows a rename, treats brackets literally and pages file history", async () => {
  git("mv", "plan.txt", "plan[1].txt");
  commit("Rename plan");
  await writeFile(path.join(root, "plan1.txt"), "Unrelated\n");
  commit("Another file");
  const page = await readFileTimeline(root, "plan[1].txt", 1);
  expect(page.truncated).toBe(true);
  expect(page.commits.map(c=>c.subject)).toEqual(["Rename plan"]);
  const all = await readFileTimeline(root, "plan[1].txt", 10);
  expect(all.commits.map(c=>c.subject)).toEqual(["Rename plan", "Start a plan"]);
  expect(all.truncated).toBe(false);
});

it("compares both snapshots across a fork without moving HEAD or editing files", async () => {
  git("switch", "-qc", "other");
  await writeFile(path.join(root, "left"), "Left\n");
  const left = commit("Left");
  git("switch", "-q", "main");
  await writeFile(path.join(root, "right"), "Right\n");
  const right = commit("Right");
  const diff = await readSnapshotDiff(root, left, right);
  expect(diff.files.map(f=>[f.path,f.status])).toEqual([["left","D"],["right","A"]]);
  expect(git("rev-parse", "HEAD")).toBe(right);
  expect(git("status", "--porcelain")).toBe("");
});

import { execute } from "./actions";
import { readWorkingState } from "../../server/git";
import { journey } from "./journey";
import type { GitCommit } from "../../src/lib/types";

const confirm = async () => true;
const check = () => {};
it("cancels, stages, unstages and commits only after confirmation", async () => {
  await writeFile(path.join(root,"plan.txt"), "Tea\n");
  const save = async (include:string[], leaveOut:string[], message?:string, accept=confirm) => {
    const {status} = await readWorkingState(root);
    return execute(root,{kind:"save",plan:{version:status.version,include,leaveOut,message}},accept,check);
  };
  await save(["plan.txt"],[],undefined,async()=>false);
  expect(git("diff","--cached")).toBe("");
  await save(["plan.txt"],[]);
  expect(git("diff","--cached")).toContain("+Tea");
  await save([],["plan.txt"]);
  expect(git("diff","--cached")).toBe("");
  expect(git("diff")).toContain("+Tea");
  await save(["plan.txt"],[],"Plan tea");
  expect(git("log","-1","--format=%s")).toBe("Plan tea");
});

it("rejects changes made after opening the confirmation", async () => {
  await writeFile(path.join(root,"plan.txt"),"Tea");
  const {status} = await readWorkingState(root);
  await expect(execute(root,{kind:"save",plan:{version:status.version,include:["plan.txt"],leaveOut:[],message:"Tea"}},
    async()=>{await writeFile(path.join(root,"plan.txt"),"Dinner");return true;},check)).rejects.toThrow(/changed/);
  expect(git("diff","--cached")).toBe("");
});

it("recovers a snapshot on a new branch and returns without rewriting main", async () => {
  const first = git("rev-parse","HEAD");
  await writeFile(path.join(root,"plan.txt"),"Tea");
  const second = commit("Tea");
  const version = async ()=>(await readWorkingState(root)).status.version;
  await execute(root,{kind:"create",name:"rescue",start:first,version:await version()},confirm,check);
  expect(git("branch","--show-current")).toBe("rescue");
  expect(git("show","HEAD:plan.txt")).toBe("Lunch");
  await execute(root,{kind:"switch",name:"main",start:second,version:await version()},confirm,check);
  expect(git("rev-parse","HEAD")).toBe(second);
});

it("locates the fork and merge in the loaded graph",()=>{
  const rows=[["a"],["b","a"],["c","a"],["d","b","c"]].map(([hash,...parents])=>({hash,parents} as GitCommit));
  expect(journey(rows,"b","c").split?.hash).toBe("a");
  expect(journey(rows,"d","c").join?.hash).toBe("d");
});
