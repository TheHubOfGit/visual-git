import type { GitStatusFile, GitWorkingState, SavePlan } from "./types";

export type Inclusion = "none" | "partial" | "all";

export function isConflict(file: GitStatusFile) {
  return file.index === "U" || file.workingTree === "U";
}

export function inclusion(file: GitStatusFile): Inclusion {
  if (isConflict(file) || file.index === " " || file.index === "?") return "none";
  return file.workingTree === " " ? "all" : "partial";
}

export type FileChoice = { file: GitStatusFile; original: Inclusion; choice: Inclusion };

export function getFileChoices(files: GitStatusFile[], picks: ReadonlyMap<string, Inclusion>): FileChoice[] {
  return files.map((file) => {
    const original = inclusion(file);
    const pick = picks.get(file.path) ?? original;
    const choice = isConflict(file) || (pick === "partial" && original !== "partial") ? original : pick;
    return { file, original, choice };
  });
}

export function makePlan(version: string, choices: FileChoice[], message?: string): SavePlan {
  const include: string[] = [];
  const leaveOut: string[] = [];
  for (const { file, choice, original } of choices) {
    if (choice === original) continue;
    if (choice === "all") include.push(file.path);
    if (choice === "none") leaveOut.push(file.path);
  }
  return { version, include, leaveOut, message: message?.trim() };
}

export function quoteArg(value: string): string {
  return /^[\w@%+=:,./-]+$/.test(value) ? value : `"${value.replace(/(["\\$`])/g, "\\$1")}"`;
}

/** Both the final review and the server use the same paths, including both sides of a rename. */
export function selectionCommands(state: GitWorkingState, plan: SavePlan): string[][] {
  const commands: string[][] = [];
  if (plan.leaveOut.length) {
    const files = new Map(state.status.files.map((f) => [f.path, f]));
    const paths = plan.leaveOut.flatMap((path) => {
      const file = files.get(path);
      return file?.index === "R" && file.oldPath ? [file.oldPath, path] : [path];
    });
    commands.push(state.head ? ["restore", "--staged", "--", ...paths] : ["rm", "--cached", "--", ...paths]);
  }
  if (plan.include.length) commands.push(["add", "--", ...plan.include]);
  return commands;
}

export function describePlan(state: GitWorkingState, plan: SavePlan): string {
  const lines = selectionCommands(state, plan).map((args) => {
    const paths = args.slice(args.indexOf("--") + 1);
    const literal = paths.some((name) => name.startsWith(":") || /[*?[\]\\]/.test(name));
    return `git ${literal ? "--literal-pathspecs " : ""}${args.map(quoteArg).join(" ")}`;
  });
  if (plan.message) lines.push(`git commit -m ${quoteArg(plan.message)}`);
  return lines.join("\n");
}
