// A deterministic, in-memory exercise. The command strings are captions only.
export const chapters = [
  "Your first save", "What gets saved?", "Read the map", "Try a branch",
  "Resolve a conflict", "Set work aside", "Work with a friend", "Review & release",
  "Undo & recover", "Move changes", "Find a mistake", "Practice on your own"
];

export type Answers = { snack: string; place: string; message: string };
export const defaults: Answers = { snack: "Apples", place: "Lake", message: "Plan a picnic" };

export type Stop = {
  id: string;
  parents: string[];
  subject: string;
  file: string;
  lane: number;
  author: string;
};
export type Repo = {
  initialized: boolean;
  file: string;
  index: string;
  stops: Stop[];
  branch: string;
  refs: Record<string, string>;
  merging?: "conflict" | "resolved";
  stash?: string;
  remote?: Stop;
};
type Exercise = {
  choose?: "snack" | "place";
  options?: string[];
  quiz?: [answer: string, hint?: string][];
  note?: boolean;
  display?: string;
};
export type Frame = Exercise & {
  chapter: number;
  title: string;
  prompt: string;
  action: string;
  command: string;
  result: string;
  repo: Repo;
};

export function tip(repo: Repo) {
  return repo.stops.find(s => s.id === repo.refs[repo.branch]);
}

export function status(repo: Repo) {
  if (!repo.initialized) return "Folder only";
  if (repo.merging) return repo.merging === "conflict" ? "Merge conflict" : "Ready to merge";
  if (!repo.index) return "Untracked file";
  const staged = repo.index !== tip(repo)?.file;
  if (repo.file !== repo.index) return staged ? "Partly staged" : "Unstaged edits";
  return staged ? "Staged for save" : "All changes saved";
}

// Short illustrative identifiers stay consistent when a learner changes an earlier choice.
function stop(subject: string, file: string, parents: string[], lane: number, author = "Alex (you)"): Stop {
  let hash = 0;
  for (const char of [subject, file, ...parents, author].join("\n")) {
    hash = Math.imul(31, hash) + char.charCodeAt(0);
  }
  return { id: (hash >>> 0).toString(16).padStart(8, "0").slice(-7), file, parents, subject, lane, author };
}

export const items = ["Frisbee", "Cherries", "Sunscreen"] as const;
export type Move = typeof items[number] | "Stage" | "Unstage" | "Commit" | "Push";
export type Round = { repo: Repo; feedback: string };
export function extra(file?: string) {
  return items.find(item => file?.endsWith("\n" + item));
}

export function practice(repo: Repo, move: Move): Round {
  const next = structuredClone(repo);
  const head = tip(repo)!;
  switch (move) {
    case "Stage":
      next.index = repo.file;
      return { repo: next, feedback: `The index now includes ${extra(next.index)}.` };
    case "Unstage":
      next.index = head.file;
      return { repo: next, feedback: "The index matches the last commit. Your edit is still in the folder." };
    case "Commit": {
      const saved = stop("Pack " + extra(repo.index), repo.index, [head.id], 0);
      next.stops.push(saved);
      next.refs.main = saved.id;
      return { repo: next, feedback: `Saved ${extra(saved.file)} locally. ${repo.file !== repo.index ? "Your later edit is still in the folder." : "Sam needs a push to see it."}` };
    }
    case "Push": {
      next.remote = head;
      next.refs["origin/main"] = head.id;
      const item = extra(head.file);
      return { repo: next, feedback: item ? `Sam can now pull ${item}. ${repo.file !== head.file ? "Your uncommitted change stayed here." : "The picnic is ready!"}` : "You shared the map and camera. Commit an extra item before pushing again." };
    }
    default:
      next.file = (extra(repo.file) ? repo.file.slice(0, repo.file.lastIndexOf("\n")) : repo.file) + "\n" + move;
      return { repo: next, feedback: `Your file says ${move}. ${next.file === next.index ? "It matches the index." : "The index hasn’t changed."}` };
  }
}

export function story({ snack, place, message }: Answers) {
  const frames: Frame[] = [];
  let chapter = 0;
  let result = "";
  const r: Repo = {
    initialized: false, branch: "main", refs: {}, stops: [],
    file: "Saturday\nPark\nNoon", index: ""
  };
  // Capture the scene before each action. Rebuilding from choices makes Back and
  // jumping into a later lesson work even when the learner skipped earlier steps.
  function step(title: string, prompt: string, action: string, command: string, outcome: string, extra?: Exercise) {
    frames.push({ chapter, title, prompt, action, command, result, repo: structuredClone(r), ...extra });
    result = outcome;
  }
  function save(subject: string, lane = 0, other?: string) {
    const parent = r.refs[r.branch];
    const next = stop(subject, r.index, other ? [parent, other] : parent ? [parent] : [], lane);
    r.stops.push(next);
    r.refs[r.branch] = next.id;
    return next;
  }
  function switchTo(name: string, id: string) {
    r.branch = name;
    r.refs[name] = id;
    r.file = r.index = tip(r)!.file;
  }
  function append(line: string) {
    r.file += "\n" + line;
    r.index = r.file;
  }

  step("Start a picnic plan", "You and Sam are planning lunch. Your plan is in picnic.txt. Turn its folder into a Git project (a repository) so you can go back to any saved version.",
    "Start tracking the folder", "git init -b main", "Git created a hidden .git folder. Your file is still untracked.");
  r.initialized = true;
  step("Sign your work", "Git records a name and email on each save. Set them just for this example. These details can become visible when you share your work.",
    "Set a practice name", 'git config user.name "Alex"\ngit config user.email alex@example.org', "Alex is the author of your practice saves.");
  step("What does Git see?", "Check the folder before you save. Status tells you which files are new, changed or ready to save.",
    "Check status", "git status --short", "The two question marks mean Git sees a new file.");
  step("Choose what to save", "Stage picnic.txt to copy its current contents into a proposed snapshot. Git calls that middle space the index. You can keep editing the original.",
    "Stage picnic.txt", "git add picnic.txt", "The index now holds a copy. Nothing is in history yet.", { display: "?? picnic.txt" });
  r.index = r.file;
  step("Make your first save", "A commit stores the staged snapshot with a short note. Give your first stop on the map a name.",
    "Commit the plan", `git commit -m '${message.replaceAll("'", "'\\''")}'`, "Your first commit is on main. The index and folder match it.", { note: true });
  const first = save(message);

  chapter++;
  step("Pick a snack", "Add one line to the plan. Watch which copy changes when you edit a file in your working folder.", "", "", `Only your folder has ${snack.toLowerCase()}. The last commit stays the same.`,
    { choose: "snack", options: ["Apples", "Cookies", "Grapes"] });
  r.file += "\n" + snack;
  step("Stage the snack", "Update the proposed snapshot with the snack you picked. Compare the three copies.",
    "Stage the change", "git add picnic.txt", "The snack is ready to commit.");
  r.index = r.file;
  step("Make a second edit", "Sam suggests meeting at 1 pm. Edit the time after staging the snack. The same file can have staged and unstaged edits.",
    "Change noon to 1 pm", "", "The index still says noon. Staging captured a version of the file.");
  r.file = r.file.replace("Noon", "1 pm");
  step("See exactly what changed", "A diff compares two versions. Compare the folder with the index, then compare the index with your last commit.",
    "Compare both edits", "git diff\ngit diff --staged", "The minus line went away. The plus lines are additions.");
  step("Which time will Git save?", "You staged the snack, then changed the meeting time. Predict what a plain git commit will record.", "", "",
    "Correct. A commit uses the index, which still says noon.", {
      display: `Folder vs index\n− Noon\n+ 1 pm\n\nIndex vs last save\n+ ${snack}`,
      quiz: [["Noon"], ["1 pm", "Look at the middle copy. Changing the file didn’t refresh the index."]]
    });
  step("Save just the snack", "Commit what you staged. Your later time change will stay in your folder.",
    "Commit the snack", `git commit -m "Pack ${snack.toLowerCase()}"`, "The snack is saved. The new time is still an unstaged edit.");
  save("Pack " + snack.toLowerCase());
  step("Change your mind", "Practice taking an edit out of the next save. First, stage the new time.",
    "Stage 1 pm", "git add picnic.txt", "The time is staged. You can still take it out.");
  r.index = r.file;
  step("Take it out of the save", "Unstage the time. This puts the saved version back into the index and keeps your edit in the folder.",
    "Unstage the time", "git restore --staged picnic.txt", "Your 1 pm edit is still in the folder.");
  r.index = tip(r)!.file;
  step("Discard the time edit", "Noon works after all. Restore the file from the index. This discards unstaged edits to this file, so check the diff first in a real project.",
    "Restore noon", "git restore picnic.txt", "All three copies match again.");
  r.file = r.index;

  chapter++;
  step("Read your route", "Each stop is a commit. Its short ID comes from a hash. A parent is the previous stop. Select any stop to inspect its contents without changing the folder.",
    "Read the log", "git log --oneline", "The log lists newest first. The map grows from top to bottom.");
  const second = tip(r)!;
  step("Visit the first version", "HEAD points to your current position, usually through a branch name. Check out the first commit directly to see the plan before the snack.",
    "Visit the first commit", "git switch --detach " + first.id, "HEAD now points directly at a commit. The main branch hasn’t moved.",
    { display: `${second.id} ${second.subject}\n${first.id} ${first.subject}` });
  switchTo("HEAD", first.id);
  step("Return to the latest plan", "This is called detached HEAD. If you make a new save here, create a branch to keep it easy to find. For now, go back to main.",
    "Switch to main", "git switch main", "The snack is back. HEAD follows main again.");
  delete r.refs.HEAD;
  switchTo("main", second.id);

  chapter++;
  step("Try an idea separately", "A branch is a movable name for a commit. Start a drinks branch at the current stop. Your original plan stays on main.",
    "Create & switch to drinks", "git switch -c drinks", "Both names point at the same stop. Your next save moves drinks alone.");
  switchTo("drinks", second.id);
  step("Pack lemonade", "Add lemonade in the editor, stage it and commit on drinks. The route splits when you save.",
    "Add & save lemonade", 'git add picnic.txt\ngit commit -m "Pack lemonade"', "Only the drinks branch includes lemonade.");
  append("Lemonade");
  const drinks = save("Pack lemonade", 1);
  step("Check the original", "Switch back to main. Git updates the clean folder and index to that branch’s snapshot.",
    "Switch to main", "git switch main", "Lemonade is gone from your folder. It’s still saved on drinks.");
  switchTo("main", second.id);
  step("Bring the idea home", "Main hasn’t moved since drinks branched off. Git can slide main forward to the drinks commit. That’s a fast-forward merge.",
    "Fast-forward main", "git merge --ff-only drinks", "Main caught up to drinks. No extra merge commit was needed.");
  switchTo("main", drinks.id);
  step("Retire the branch name", "The drinks save is now part of main’s history. Remove the extra name. Watch what stays on the map.",
    "Remove the drinks label", "git branch -d drinks", "The branch name disappeared. Main still leads to the lemonade commit.");
  delete r.refs.drinks;

  chapter++;
  step("Propose a new spot", "Try a lakeside picnic on a new branch. Change Park to Lake, stage the edit and save it there.",
    "Save Lake on lakeside", 'git switch -c lakeside\ngit commit -am "Meet at the lake"', "Lakeside says Lake. Main still says Park.");
  switchTo("lakeside", drinks.id);
  r.index = r.file = r.file.replace("Park", "Lake");
  const lake = save("Meet at the lake", 1);
  step("Make a competing edit", "Back on main, change the very same line to Garden. The -a option stages changes to tracked files as part of the commit.",
    "Save Garden on main", 'git switch main\ngit commit -am "Meet in the garden"', "Two routes now lead away from the same parent, their merge base.");
  switchTo("main", drinks.id);
  r.index = r.file = r.file.replace("Park", "Garden");
  save("Meet in the garden");
  step("Join the two routes", "Merge lakeside into main. Git compares each side with their common starting point. Both sides replaced Park differently.",
    "Try to merge", "git merge lakeside", "Git paused. The markers in your file show two alternatives.");
  r.merging = "conflict";
  r.file = r.file.replace("Garden", "<<<<<<< HEAD\nGarden\n=======\nLake\n>>>>>>> lakeside");
  step("Where will you meet?", "Sam can do either spot. Resolve the conflict by replacing the whole marked block with one agreed line. You could also cancel with git merge --abort.",
    "", "", `You chose ${place}. The markers are gone, but Git still needs your decision staged.`, { choose: "place", options: ["Lake", "Garden", "Lakeside garden"] });
  r.file = lake.file.replace("Lake", place);
  step("Confirm the resolution", "Staging the corrected file tells Git you have resolved the conflict.",
    "Stage the resolution", "git add picnic.txt", "The conflict is resolved. The merge still needs a commit.");
  r.merging = "resolved";
  r.index = r.file;
  step("Save both histories", "This commit has two parents, one from each line of work. Both proposals will remain in the history.",
    "Finish the merge", 'git commit -m "Agree on a meeting spot"', "The two tracks have joined. Inspect the new stop to see both parents.");
  const merged = save("Agree on a meeting spot", 0, lake.id);
  delete r.merging;

  chapter++;
  step("Pause an unfinished edit", "You start a packing list, but Sam needs the agreed plan first. Add a blanket to the file without saving it in Git.",
    "Write “Blanket”", "", "You have a local edit. A stash can hold it temporarily.");
  r.file += "\nBlanket";
  step("Put the change aside", "Stash your edit to get back to the clean plan. By default Git stashes tracked changes. Include new untracked files with -u.",
    "Stash the blanket", 'git stash push -m "Packing list"', "The blanket is in your local stash. Your branch stayed put.");
  r.stash = r.file;
  r.file = r.index;
  step("Bring it back", "Apply the most recent stash. Pop removes the stash entry after a successful application. A conflict would keep it for recovery.",
    "Pop the stash", "git stash pop", "The blanket is back in your folder as an unstaged edit.", { display: "stash@{0}   Packing list\n+ Blanket" });
  r.file = r.stash;
  delete r.stash;
  step("Finish packing", "Stage and commit the blanket. A stash is a temporary shelf. A commit becomes part of the project’s history.",
    "Save the packing list", 'git add picnic.txt\ngit commit -m "Bring a blanket"', "The blanket has its own stop on main.");
  r.index = r.file;
  const packing = save("Bring a blanket");
  step("Keep scratch files out", "Imagine your editor creates picnic.tmp. A *.tmp rule in .gitignore keeps new matching files out of normal status and add. Already tracked files stay tracked.",
    "Check the ignore rule", "git check-ignore -v picnic.tmp", "The example rule matched. Ignore rules are no protection for secrets.", { display: ".gitignore\n*.tmp" });

  chapter++;
  step("Give the shared copy a name", "Sam needs a copy. Add a shortcut called origin for an empty shared repository. A remote is simply another repository. This example address is fictional.",
    "Connect origin", "git remote add origin https://example.org/picnic.git", "Origin is a local name for the address. Nothing has been sent.");
  step("Send the plan", "Push sends missing commits and updates a branch on the remote. The -u option connects main to origin/main for later pulls and pushes.",
    "Push main", "git push -u origin main", "Your main and the shared main are at the same stop.");
  r.remote = packing;
  r.refs["origin/main"] = packing.id;
  step("See Sam’s side", "Sam can clone the shared project to get a separate folder, history and local main. Each of you can work offline.",
    "Clone for Sam", "git clone https://example.org/picnic.git", "Sam has an independent copy of the plan.", { display: "Sam’s computer" });
  step("Sam adds cups", "Sam edits picnic.txt, commits and pushes from that clone. Watch the shared copy move while your local main and origin/main stay put.",
    "Follow Sam’s push", 'git commit -am "Bring cups"\ngit push', "Sam’s commit is on the server. Your last known position is still one save behind.", { display: "Sam’s computer\n+ Cups" });
  const cups = stop("Bring cups", packing.file + "\nCups", [packing.id], 0, "Sam");
  r.remote = cups;
  step("Look before you combine", "Fetch downloads new history and updates origin/main, your local record of the shared branch. What happens to picnic.txt in your folder?",
    "", "", "Exactly. Fetch leaves your working folder alone.", { quiz: [["Cups appear", "Fetch only updates your knowledge of the remote. You still need to integrate the change."], ["It stays the same"]] });
  step("Get the new history", "Fetch Sam’s commit. Watch the origin/main label move one stop ahead of your current position.",
    "Fetch from origin", "git fetch origin", "You have Sam’s commit locally. Main still points to the blanket.");
  r.stops.push(cups);
  r.refs["origin/main"] = cups.id;
  step("Update your plan", "Pull fetches and then integrates. With --ff-only, it stops if the two sides have diverged. Here main can move straight to Sam’s stop.",
    "Pull the cups", "git pull --ff-only", "Your folder now includes the cups. Main and origin/main agree.");
  switchTo("main", cups.id);

  chapter++;
  step("Ask for a review", "Add napkins on a branch and push it. On a hosting site you can then open a pull request to discuss the change before merging.",
    "Publish the napkins branch", 'git switch -c supplies\ngit commit -am "Add napkins"\ngit push -u origin supplies', "Sam can review the proposed change. Shared main hasn’t changed.");
  switchTo("supplies", cups.id);
  append("Napkins");
  const supplies = save("Add napkins", 1);
  r.refs["origin/supplies"] = supplies.id;
  step("Accept Sam’s approval", "Sam approves on the hosting site. Here you integrate the reviewed change locally, then push main. A pull request is a hosting feature, separate from git pull.",
    "Merge & push main", "git switch main\ngit merge --ff-only supplies\ngit push", "Everyone can pull the reviewed plan.");
  switchTo("main", supplies.id);
  r.remote = supplies;
  r.refs["origin/main"] = supplies.id;
  step("Mark the invitation", "A tag gives one commit a lasting name. Tag the version you sent out and share that tag explicitly. Branch names can keep moving.",
    "Tag the plan as v1", 'git tag -a v1 -m "Invitation"\ngit push origin v1', "Tag v1 marks the invitation. Future saves won’t move it.");
  r.refs.v1 = supplies.id;

  chapter++;
  step("An accidental change", "Imagine changing Saturday to Sunday and pushing the wrong day. How do you put Saturday back without disrupting Sam’s copy?",
    "Simulate a published mistake", 'git commit -am "Move to Sunday"\ngit push', "The mistake is shared. Keep its history so both copies can move forward.");
  r.index = r.file = r.file.replace("Saturday", "Sunday");
  r.remote = save("Move to Sunday");
  r.refs["origin/main"] = r.remote.id;
  step("Undo a shared save", "Revert makes a new commit with the inverse change. Push it so Sam can get the correction too.",
    "Revert & push", "git revert --no-edit HEAD\ngit push", "Saturday is back. Both the mistake and the correction are visible.");
  r.index = r.file = supplies.file;
  r.remote = save('Revert "Move to Sunday"');
  r.refs["origin/main"] = r.remote.id;
  step("Try a private save", "Add a kite and commit it locally. Leave it unpublished so you can safely practice moving your own branch back.",
    "Save a kite locally", 'git commit -am "Bring a kite"', "Main is one save ahead of origin/main.");
  append("Kite");
  const kite = save("Bring a kite");
  step("Take back a local commit", "A soft reset moves the branch back to its parent and keeps the change staged. A mixed reset also resets the index. A hard reset can discard work.",
    "Reset one save, keep edits", "git reset --soft HEAD~1", "The kite is still staged. Your old commit is off the branch.");
  r.refs.main = r.remote.id;
  r.stops.pop();
  step("Find the missing stop", "Your local reflog records recent movements of HEAD. Find the kite commit there before old entries expire. It can’t recover edits you never recorded.",
    "Read the reflog", "git reflog -2", "HEAD@{1} names the position before your reset.");
  step("Rescue the commit", "Attach a branch name to the old commit, then switch to it. Your staged copy already matches its contents.",
    "Recover as kite", 'git branch kite "HEAD@{1}"\ngit switch kite', "The old commit is reachable again. Its ID is unchanged.",
    { display: `${r.remote.id} HEAD@{0} reset\n${kite.id} HEAD@{1} Bring a kite` });
  r.stops.push({ ...kite, lane: 1 });
  switchTo("kite", kite.id);

  chapter++;
  step("Two ideas in parallel", "Leave the kite on its private branch. Switch to main, add a map at the top of the file and save.",
    "Save a map on main", 'git switch main\ngit commit -am "Bring a map"', "Main and kite have each gained a separate change.");
  switchTo("main", r.remote.id);
  r.index = r.file = "Map\n" + r.file;
  const map = save("Bring a map");
  step("Replay your private work", "Rebase replays your kite change on top of the updated main. The new parent means a new ID. Avoid rewriting a branch others are using.",
    "Rebase kite onto main", "git switch kite\ngit rebase main", "The kite now follows the map, with a new ID.", { display: "Original kite commit  " + kite.id });
  r.stops = r.stops.filter(s => s.id !== kite.id);
  switchTo("kite", map.id);
  append("Kite");
  const replayed = save("Bring a kite", 1);
  step("Add another idea", "On kite, save a separate change for a camera. Now you have two changes beyond main.",
    "Save a camera", 'git commit -am "Bring a camera"', "The camera and kite are separate commits.", { display: `Kite  ${kite.id} → ${replayed.id}` });
  r.file = r.index = r.file.replace("Map", "Map\nCamera");
  const camera = save("Bring a camera", 1);
  step("Pick just one change", "You want the camera without the kite. A cherry-pick copies one commit’s change onto your current branch as a new commit.",
    "Copy the camera to main", "git switch main\ngit cherry-pick " + camera.id, "Main has the camera. The kite stayed on its own branch.");
  switchTo("main", map.id);
  r.file = r.index = r.file.replace("Map", "Map\nCamera");
  save("Bring a camera");

  chapter++;
  step("Who added cups?", "Blame shows the last commit to touch each line. Use it to find the context for a line, then read that commit’s message.",
    "Trace the cups line", "git blame -L 9,9 picnic.txt", "Sam added cups. Inspect that save to see the plan at the time.");
  step("When did the day change?", "Bisect narrows down a problem by testing commits between a known good and bad version. Practice with the old Sunday mistake. Temporarily test the first stop Git picks.",
    "Start a bisect", `git bisect start ${r.remote.parents[0]} ${merged.id}`, "Test the day in the checked-out file. Good means it still says Saturday.",
    { display: `${cups.id}   Sam   Cups` });
  const final = r.refs.main;
  switchTo("HEAD", cups.id);
  step("Check the cups version", "Look at the day in the folder. Is this a good Saturday plan or a bad Sunday one?", "", "", "You marked the cups version good with git bisect good. Git moved to the napkins version.",
    { quiz: [["Good · Saturday"], ["Bad · Sunday", "The cups version still says Saturday."]] });
  switchTo("HEAD", supplies.id);
  step("Check the napkins version", "Saturday is still correct. Mark this stop good too. The next stop is the first bad one.",
    "Mark this version good", "git bisect good", "The first bad commit was “Move to Sunday”.");
  step("Finish investigating", "End the search to return to the branch and version you started from. The correction is already in its history.",
    "Return to main", "git bisect reset", "You’re back on main. Your private map and camera are still here.",
    { display: `First bad commit\n${r.remote.parents[0]} Move to Sunday` });
  delete r.refs.HEAD;
  switchTo("main", final);
  chapter++;
  step("One last thing to pack", "Choose an extra item, save it and share it with Sam. Try changing the item after staging. Which version will Sam get?",
    "", "", "");
  return frames;
}
