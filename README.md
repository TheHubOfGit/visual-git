# <img src="packaging/visualgit.png" width="44" height="44" align="absmiddle" alt="Visual Git icon" /> Visual Git

Visual Git is a local web app that draws a project's Git history as a map and explains it in plain words. It is made for people who do not know Git yet.

[Download Visual Git](#install) · [Explore the VS Code extension](#vs-code-extension)

![History map of the Field Notes project showing four branches, a merge, the current commit on main and three unsaved edits](docs/screenshots/history.png)

## Learn Git with a picnic plan

Choose **Learn Git** in the toolbar, **Try the demo** on the opening screen or **Try the interactive demo** in the Guide. You can start without a repository, including in read-only mode.

Plan a picnic with Sam and watch one file move from the working folder to the staging area and into history. Choose a snack, solve a merge conflict, share changes and recover a lost commit. The later chapters cover review, tags, rebase, cherry-pick, blame and bisect. The final exercise lets you try different sequences of edits, commits and pushes.

![Picnic exercise showing conflicting meeting spots on two branches and three ways to resolve the conflict](docs/screenshots/learn-git.png)

Select a chapter to start from a prepared example. Select any stop to inspect its snapshot. **Auto-play** pauses at questions and choices. **Exit demo** returns to your project and keeps the lesson in memory until you refresh or close the tab. **Start over** clears practice progress.

The demo simulates Git in the browser. Commands and short commit IDs illustrate the example. No demo action runs Git, changes files or contacts a remote.

## Install

Download the [VS Code extension (.vsix)](https://github.com/TheHubOfGit/visual-git/releases/download/v0.5.0/visual-git-vscode-0.2.0.vsix), [Windows (.zip)](https://github.com/TheHubOfGit/visual-git/releases/download/v0.5.0/visual-git-0.5.0.zip) or [macOS and Linux (.tar.gz)](https://github.com/TheHubOfGit/visual-git/releases/download/v0.5.0/visual-git-0.5.0.tar.gz). See [the latest release](https://github.com/TheHubOfGit/visual-git/releases/latest) for updates.

Visual Git runs entirely on your own computer. Neither installer needs administrator rights or sudo.

### Windows

1. Get `visual-git-<version>.zip` (see [Making a release](#making-a-release)) and unzip it anywhere.
2. Double-click `install.cmd`. If Windows shows "Windows protected your PC", choose **More info → Run anyway**.

The installer copies Visual Git to `%LOCALAPPDATA%\VisualGit`, adds a Start Menu shortcut and the `visualgit` command for your user, and asks for the name and email Git puts on save points. Only when they are missing, it downloads private copies of Node.js (from nodejs.org, checksum verified) and Git (MinGit, from the Git for Windows releases) into that same folder. Nothing system-wide changes. `uninstall.cmd` removes it all.

No internet on that machine? Put the Node.js "Windows Binary (.zip)" and a MinGit `.zip` next to `install.cmd` before running it, and the installer uses them instead of downloading.

To try it without installing, double-click `visualgit.cmd` (needs Node.js 20+ and Git already present).

### macOS and Linux

```bash
tar -xzf visual-git-<version>.tar.gz
sh visual-git/install.sh
```

This installs to `~/.local/share/visual-git` with the command at `~/.local/bin/visualgit`, and downloads a private Node.js only if Node 20+ is missing. Remove it with `sh ~/.local/share/visual-git/install.sh --uninstall`.

### With npm (if Node.js is already installed)

```bash
npm install -g /path/to/visual-git   # a checkout or a packed .tgz
```

On Windows a global npm install goes into your user profile and also needs no admin rights. The installed package has no runtime dependencies.

## Command line

```bash
visualgit                  # open the repository in the current directory
visualgit /path/to/repo    # open a specific repository
visualgit --port 5000      # use a specific port
visualgit --no-open        # don't open the browser; just print the URL
visualgit --read-only      # turn off every action that changes the repository
visualgit --version
visualgit --help
```

Started outside a repository (for example from the Start Menu), it opens a screen for picking a project folder. It picks the first free port starting at 4127 and serves the UI and the API from that single port.

## Making a release

```bash
npm install
npm run release
```

With Node.js 22 or newer, this packages the VS Code extension in `release/`, builds the UI, bundles the server into one dependency-free file (`build/cli.mjs`), and writes `release/visual-git/` plus `release/visual-git-<version>.zip` (Windows) and `.tar.gz` (macOS/Linux). The archives are about 1 MB and work on any machine with or without Node.js. The installer and launcher sources live in `packaging/`.

## Development

```bash
npm install
npm run dev
```

Open the Vite URL printed by the terminal, then enter an absolute path to a local repository, for example:

```text
/Users/you/Documents/Projects/some-repo
```

Looking around never changes a repository. Visual Git only changes one when you confirm one of its built-in actions (include or leave out files, save a commit, switch branch, create a branch). Start it with `--read-only` to turn those off.

## Review and save edits

Select **Review edits**, the **Edits** tab, or the dashed **Unsaved edits** stop. Choose a file to see what would go into the save. If Git already has an earlier version selected, the preview separates those edits from later ones. You can keep just the earlier edits, include the latest version, or leave the file out.

![Reviewing Checklist.md with the camera already staged and a later edit for spare batteries left out of the next commit](docs/screenshots/review.png)

Write a note and choose **Review save**. Check the included files, anything staying in your folder, and the Git commands. **Save now** creates the local commit. To stage or unstage files without committing, choose **Review selection only** and then **Apply selection**.

File choices and notes stay in memory for each project and branch while you navigate. Reloading or closing the page clears those drafts. Visual Git rechecks the files before applying a review. If the project has changed, review the updated selection.

## What It Shows

- A rail map of history: one row per commit (oldest at the top), one coloured track per branch, tracks reused once a branch has merged, dated headings, and a "You are here" marker on the checked-out commit
- Plain wording first with the Git term beside it ("Save point (commit)"); every term opens its entry in the built-in Guide and glossary
- A status line that says which branch you are on, how many files are unsaved, and the next step
- Unsaved edits drawn as a dashed stop after "You are here", grouped into ready to save, not included yet, and new files, with per-file diffs
- Safe actions, each showing what will happen and the equivalent Git command: stage, unstage, commit, switch branch, create a branch (also from any commit)
- Per-commit changed files with inline and side-by-side diffs, branch comparison with map highlighting, search with match stepping, follow-a-branch tracing
- Transit map, Logbook, and Blueprint in **Settings**. Narrow windows show one section at a time with **History** and **Edits** in the navigation.
- A pinned current branch. Selecting another branch previews its history. The switch action appears with the preview.
- Search starts with up to 300 save points. **Search older history** loads another batch, up to 5,000 in total.
- Live `.git` watching, working folder checks while visible and on return, manual refresh, folder autocomplete, keyboard navigation (`j`/`k`/`p`/`/`/`d`), and shareable `?path=&commit=` URLs

## Scripts

```bash
npm test
npm run build
npm run dev
npm start          # run the CLI against the current directory
npm run release    # build the installable archives in release/
```

## VS Code extension

The [VS Code extension](vscode/README.md) runs inside the editor and shares the history map, Git readers and interactive tutorial with the standalone application. It does not require the web server.

| Follow a branch | Choose edits to save | Compare branches |
| --- | --- | --- |
| ![Sidebar history map with an activity timeline and the current commit highlighted](docs/screenshots/sidebar.png) | ![Sidebar edit review with a staged checklist and two files left out](docs/screenshots/sidebar-edits.png) | ![Sidebar branch tools comparing main with bird-count and offering a new branch](docs/screenshots/sidebar-branches.png) |

Download the [VSIX](https://github.com/TheHubOfGit/visual-git/releases/download/v0.5.0/visual-git-vscode-0.2.0.vsix). In VS Code, run **Extensions: Install from VSIX…**, select the downloaded file, open a trusted Git project and run **Visual Git: Show Sidebar**. For a single file, right-click it in Explorer and choose **Visual Git: Show File Timeline**.
