# Visual Git for VS Code

Select the **Visual Git** branch icon in the Activity Bar or run **Visual Git: Show Sidebar**. The interactive map and timeline appear directly in the sidebar. Select a stop to inspect its changes below the map. Scroll that lower panel for the changed files. Select a file to open its diff in the editor.

Use the clock icon to show the active file’s timeline in the sidebar. Select **Project** to return to the graph. The expand icon opens the current view in a larger editor tab. Select the project name to switch repositories.

Open a trusted Git folder and run **Visual Git: Open History Map** from the Command Palette. You can also use the graph button in Source Control. With several repositories open, choose a project from the list.

- Read from oldest at the top to newest at the bottom. Each circle marks a commit. Coloured tracks split at branches and join at merges. The yellow marker shows your current checkout.
- Select an activity bar to jump to the latest commit in that period. Bar height counts commits by commit date across loaded history.
- Follow a local branch or search commit messages, authors, refs and IDs. Press **/** to search, **Enter** to step through matches and **D** to toggle row spacing. Up and down arrows step through history.
- Select a commit to see its author, parents and changed files. Select a file to open a native diff beside the map. For a merge, the default comparison uses its first parent.
- Choose **Compare from here**, then select any second commit to compare their exact snapshots.
- Right-click a file in Explorer and select **Visual Git: Show File Timeline**. This follows renames on the current branch. Switch between the file and project views in that tab.
- Run **Visual Git: Learn Git** to explore an animated practice project with no repository changes.

**Beginner** shows guidance for your current branch and edits on disk. **Advanced** hides coaching. Both modes have the same Git tools.

- **Edits** previews changes and lets you stage, unstage or commit selected files. Partly staged files keep their staged version unless you choose otherwise.
- **Branches** compares snapshots, creates branches and switches to existing ones. Follow a branch on the map to inspect common ancestry and merges within loaded history.
- **Undo** lets you undo staging or recover a selected snapshot on a new branch. History rewriting and reverting shared work are taught in the sandbox only.
- **Help** explains terms. Practice links jump directly to the related lesson.

The extension shows a native confirmation with the Git commands before making changes. Save open editor changes to disk first. Use Source Control to resolve conflicts. Nothing is pushed automatically.

The extension reads local Git data. It requires VS Code 1.96 or newer, the built-in Git extension and Git on PATH. No separate server or Visual Git installation is needed. It loads 300 commits initially. Scroll to the top to request older history, up to 5,000 commits. Git rename detection is heuristic.
