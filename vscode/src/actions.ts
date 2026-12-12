import { applySavePlan, createBranch, readWorkingState, switchBranch } from "../../server/git";
import { describePlan, inclusion, isConflict, quoteArg } from "../../src/lib/edits";
import type { GitWorkingState } from "../../src/lib/types";
import type { Action } from "./protocol";

export function preview(state: GitWorkingState, action: Action) {
  const version = action.kind === "save" ? action.plan.version : action.version;
  if (version !== state.status.version) throw new Error("Your project changed. Review the latest state and try again.");
  if (state.status.files.some(isConflict)) throw new Error("Resolve conflicts in Source Control first.");
  if (action.kind === "save") {
    const plan = action.plan;
    if (plan.message && state.currentBranch === "(detached)") throw new Error("Create a branch for these edits first.");
    const included = state.status.files.filter(f => plan.include.includes(f.path) ||
      (inclusion(f) !== "none" && !plan.leaveOut.includes(f.path)));
    const files = included.map(f => f.path + (inclusion(f) === "partial" && !plan.include.includes(f.path) ? " (staged version only)" : ""));
    return {
      title: plan.message ? "Commit to " + state.currentBranch : "Update staging area",
      detail: (plan.message ? "Save locally. No upload." : "Only the staging area changes. Your edits stay on disk.") +
        "\n\nIncluded files\n" + (files.join("\n") || "None"), command: describePlan(state, plan)
    };
  }
  const create = action.kind === "create";
  if (!create && !state.status.clean) throw new Error("Save your edits before switching branches.");
  if (create && action.start !== state.head && !state.status.clean) throw new Error("Save your edits before visiting another commit.");
  if (!action.name.trim() || action.name.startsWith("-") || /[\s@{}]/.test(action.name)) throw new Error("Choose a simple branch name without spaces or special symbols.");
  return {
    title: (create ? "Create and switch to " : "Switch to ") + action.name,
    detail: state.currentBranch + " → " + action.name + " · " + action.start.slice(0,7) +
      (action.start === state.head ? "\nYour files stay in place." : "\nYour folder will show the selected snapshot. Your original history stays intact."),
    command: "git switch " + (create ? "-c " : "") + quoteArg(action.name) + (create && action.start ? " " + action.start : "")
  };
}

const writing = new Set<string>();
export async function execute(root: string, action: Action, confirm: (info: ReturnType<typeof preview>) => Promise<boolean>,
  check: () => void) {
  if (writing.has(root)) throw new Error("Finish the current review first.");
  writing.add(root);
  try {
    check();
    const info = preview(await readWorkingState(root), action);
    if (!await confirm(info)) return;
    check();
    if (action.kind === "save") return await applySavePlan(root, action.plan);
    preview(await readWorkingState(root), action);
    if (action.kind === "create") return await createBranch(root, action.name, action.start);
    const { execFile } = await import("node:child_process");
    const { promisify } = await import("node:util");
    const { stdout } = await promisify(execFile)("git", ["rev-parse", "--verify", "refs/heads/" + action.name], { cwd: root });
    if (stdout.trim() !== action.start) throw new Error("The target branch changed. Review it again.");
    return await switchBranch(root, action.name);
  } finally {
    writing.delete(root);
  }
}
