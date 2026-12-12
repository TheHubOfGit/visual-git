import type { GitCommit, GitRepositorySnapshot, GitCommitDetails } from "../../src/lib/types";

export type Data = {
  repo: GitRepositorySnapshot;
  file?: string;
  timeline?: { commits: GitCommit[]; truncated: boolean };
  limit: number;
};
export type Request =
  | { type: "apply"; action: Action }
  | { type: "patch"; path: string; scope: "all" | "staged" | "unstaged"; id: number }
  | { type: "mode"; beginner: boolean }
  | { type: "ready" | "refresh" | "older" | "choose" | "scm" | "activeFile" | "folder" }
  | { type: "expand"; hash?: string; file: boolean }
  | { type: "details"; hash: string; base?: string; id: number }
  | { type: "diff"; index: number; id: number }
  | { type: "copy"; hash: string };
export type Response =
  | { type: "result"; summary?: string; error?: string }
  | { type: "patch"; text: string; id: number }
  | { type: "mode"; beginner: boolean }
  | { type: "data"; data: Data; focus?: string }
  | { type: "focus"; hash: string }
  | { type: "details"; details: GitCommitDetails; id: number }
  | { type: "error"; error: string; id?: number }
  | { type: "learn" }
  | { type: "empty" };

export type Action =
  | { kind: "save"; plan: import("../../src/lib/types").SavePlan }
  | { kind: "switch" | "create"; name: string; start: string; version: string };
