import { describe, expect, it } from "vitest";
import { chapters, defaults, practice, status, story, tip, type Repo } from "./story";

const answers = { ...defaults, snack: "Grapes", message: "Alex’s plan" };
const steps = story(answers);
function at(title: string): Repo {
  return steps.find(s => s.title === title)!.repo;
}

describe("picnic history", () => {
  it("has a usable entry point for every chapter and a consistent graph throughout", () => {
    expect(new Set(steps.map(s => s.chapter)).size).toBe(chapters.length);
    for (const { repo, action, choose, quiz, chapter } of steps) {
      if (chapter < chapters.length - 1) expect(action || choose || quiz).toBeTruthy();
      const ids = new Set<string>();
      for (const stop of repo.stops) {
        expect(ids.has(stop.id)).toBe(false);
        for (const id of stop.parents) expect(ids.has(id)).toBe(true);
        ids.add(stop.id);
      }
      for (const id of Object.values(repo.refs)) expect(ids.has(id)).toBe(true);
      if (repo.stops.length) expect(tip(repo)).toBeDefined();
    }
  });

  it("commits only the staged copy and keeps later edits in the folder", () => {
    expect(status(at("Choose what to save"))).toBe("Untracked file");
    expect(status(at("Make your first save"))).toBe("Staged for save");
    const edited = at("Save just the snack");
    expect(edited.file).toContain("1 pm");
    expect(edited.index).toContain("Noon\nGrapes");
    expect(tip(edited)?.file).not.toContain("Grapes");
    const committed = at("Change your mind");
    expect(tip(committed)?.file).toBe(edited.index);
    expect(committed.file).toBe(edited.file);
    expect(status(at("Discard the time edit"))).toBe("Unstaged edits");
    expect(at("Read your route").file).toBe(edited.index);
  });

  it("distinguishes a visit, a fast-forward, and a two-parent merge", () => {
    const detached = at("Return to the latest plan");
    expect(tip(detached)?.subject).toBe(answers.message);
    expect(detached.refs.main).not.toBe(tip(detached)?.id);
    const ff = at("Retire the branch name");
    expect(ff.refs.main).toBe(ff.refs.drinks);
    expect(tip(ff)?.parents).toHaveLength(1);
    for (const place of ["Garden", "Lake", "Lakeside garden"]) {
      const scenes = story({ ...answers, place });
      const conflict = scenes.find(s => s.choose === "place")!.repo;
      expect(conflict.file).toContain("<<<<<<<");
      const merged = scenes.find(s => s.title === "Pause an unfinished edit")!.repo;
      expect(tip(merged)?.parents).toEqual([conflict.refs.main, conflict.refs.lakeside]);
      expect(merged.file.split("\n")[1]).toBe(place);
      expect(merged.file).not.toContain("<<<<<<<");
      expect(merged.file).toContain("Grapes");
    }
  });

  it("keeps remote, tracking branch and folder separate until pull", () => {
    const before = at("Get the new history");
    const fetched = at("Update your plan");
    expect(before.remote?.id).not.toBe(before.refs["origin/main"]);
    expect(fetched.remote?.id).toBe(fetched.refs["origin/main"]);
    expect(fetched.file).toBe(before.file);
    expect(at("Ask for a review").file).toBe(before.remote?.file);
  });

  it("recovers the same commit, rebases to a new ID, then copies only one change", () => {
    const old = at("Take back a local commit");
    expect(at("Find the missing stop").index).toBe(old.index);
    expect(at("Two ideas in parallel").refs.kite).toBe(old.refs.main);
    expect(at("Add another idea").refs.kite).not.toBe(old.refs.main);
    const last = steps.at(-1)!.repo;
    expect(last.file).toContain("Camera");
    expect(last.file).not.toContain("Kite");
    expect(last.file.split("\n")[8]).toBe("Cups");
    expect(last.refs.main).toBe(at("Who added cups?").refs.main);
  });

  it("lets the learner experiment with alternate paths without changing the starting frame", () => {
    const start = steps.at(-1)!.repo;
    const edit = practice(start, "Cherries").repo;
    const staged = practice(edit, "Stage").repo;
    expect(practice(staged, "Unstage").repo).toEqual(edit);
    const changed = practice(staged, "Frisbee").repo;
    const committed = practice(changed, "Commit").repo;
    const shared = practice(committed, "Push").repo;
    expect(shared.remote?.file).toBe(edit.file);
    expect(shared.file).toContain("Frisbee");
    expect(shared.refs.main).toBe(shared.refs["origin/main"]);
    expect(start.file).not.toContain("Cherries");
    expect(start.refs.main).not.toBe(shared.refs.main);
  });
});
