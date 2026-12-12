import * as vscode from "vscode";
import { randomBytes } from "node:crypto";
import path from "node:path";
import { execute } from "./actions";
import { readWorkingFileDiff, readCommitDetails, readFileTimeline, readRepositorySnapshot, readSnapshotDiff } from "../../server/git";
import type { Request, Response } from "./protocol";

interface Repository {
  rootUri: vscode.Uri;
  state: { onDidChange: vscode.Event<void> };
}
interface Git {
  repositories: Repository[];
  onDidOpenRepository: vscode.Event<Repository>;
  onDidCloseRepository: vscode.Event<Repository>;
  getRepository(uri: vscode.Uri): Repository | null;
  toGitUri(uri: vscode.Uri, ref: string): vscode.Uri;
}

export async function activate(context: vscode.ExtensionContext) {
  const ext = vscode.extensions.getExtension("vscode.git");
  const git: Git = (await ext!.activate()).getAPI(1);
  const panels = new Map<string, vscode.WebviewPanel>();
  const empty = "visual-git-empty";
  context.subscriptions.push(vscode.workspace.registerTextDocumentContentProvider(empty, { provideTextDocumentContent: () => "" }));

  const assets = vscode.Uri.joinPath(context.extensionUri, "dist");
  context.subscriptions.push(
    vscode.commands.registerCommand("visualGit.show", () => vscode.commands.executeCommand("visualGit.sidebar.focus")),
    vscode.window.registerWebviewViewProvider("visualGit.sidebar", {
      resolveWebviewView(view) {
        view.webview.options = { enableScripts: true, localResourceRoots: [assets] };
        let current: Repository | undefined;
        let session: vscode.Disposable | undefined;
        function show(repo?: Repository, file?: string) {
          session?.dispose();
          current = repo;
          session = mount(view, repo, file, undefined, show);
        }
        const active = vscode.window.activeTextEditor?.document.uri;
        show((active && git.getRepository(active)) || git.repositories[0]);
        const opened = git.onDidOpenRepository(repo => { if (!current) show(repo); });
        const closed = git.onDidCloseRepository(repo => {
          if (current === repo) show(git.repositories.find(other => other !== repo));
        });
        view.onDidDispose(() => {
          opened.dispose();
          closed.dispose();
          session?.dispose();
        });
      }
    }, { webviewOptions: { retainContextWhenHidden: true } })
  );

  async function choose() {
    const repos = git.repositories;
    if (!repos.length) {
      vscode.window.showInformationMessage("Open a Git repository in VS Code, then open Visual Git again.");
      return;
    }
    if (repos.length === 1) return repos[0];
    return (await vscode.window.showQuickPick(repos.map(repo => ({
      label: path.basename(repo.rootUri.fsPath), description: repo.rootUri.fsPath, repo
    })), { title: "Choose a project for Visual Git" }))?.repo;
  }

  async function open(mode: "map" | "file" | "learn", target?: vscode.Uri | vscode.SourceControl, focus?: string) {
    const uri = target instanceof vscode.Uri ? target : target?.rootUri;
    const source = uri ?? vscode.window.activeTextEditor?.document.uri;
    const repo = mode === "learn" ? undefined : mode === "file" || uri
      ? source && git.getRepository(source) : await choose();
    if (!repo && mode !== "learn") {
      if (mode === "file" || uri) vscode.window.showInformationMessage("Select a file inside an open Git repository.");
      return;
    }
    const root = repo?.rootUri.fsPath ?? "";
    const file = mode === "file" ? path.relative(root, source!.fsPath).split(path.sep).join("/") : undefined;
    if (file !== undefined && (!file || file.startsWith("../") || path.isAbsolute(file))) return;
    const key = JSON.stringify([root, file]);
    const existing = panels.get(key);
    if (existing) {
      existing.reveal();
      if (focus) void existing.webview.postMessage({type: "focus", hash: focus});
      return;
    }
    const panel = vscode.window.createWebviewPanel("visualGit.history",
      repo ? "Visual Git · " + path.basename(file ?? root) : "Learn Git", vscode.ViewColumn.Active,
      { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [assets] });
    panels.set(key, panel);
    const session = mount(panel, repo ?? undefined, file, focus);
    panel.onDidDispose(() => { panels.delete(key); session.dispose(); });
  }

  function mount(panel: vscode.WebviewPanel | vscode.WebviewView, repo?: Repository, file?: string,
    focus?: string, show?: (repo: Repository, file?: string) => void): vscode.Disposable {
    const root = repo?.rootUri.fsPath ?? "";
    const web = panel.webview;
    const post = (message: Response) => web.postMessage(message);
    const disposables: vscode.Disposable[] = [];
    let disposed = false;
    let limit = 300;
    let generation = 0;
    let selected = 0;
    let details: Extract<Response, { type: "details" }> | undefined;
    let allowed = new Set<string>();
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function load() {
      if (!repo) return post(show ? { type: "empty" } : { type: "learn" });
      const request = ++generation;
      try {
        const snapshot = await readRepositorySnapshot(root, limit);
        const timeline = file && snapshot.head ? await readFileTimeline(root, file, limit) : undefined;
        if (request !== generation) return;
        allowed = new Set([...snapshot.commits, ...(timeline?.commits ?? [])].map(c => c.hash));
        const initial = focus;
        focus = undefined;
        return post({ type: "data", data: { repo: snapshot, file, timeline, limit }, focus: initial });
      } catch (error) {
        if (request === generation) void post({ type: "error", error: String(error) });
      }
    }
    if (repo) {
      let stale = false;
      const visible = () => {
        if (panel.visible && stale) { stale = false; void load(); }
      };
      disposables.push(repo.state.onDidChange(() => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          if (panel.visible) void load();
          else stale = true;
        }, 500);
      }), "onDidChangeVisibility" in panel ? panel.onDidChangeVisibility(visible) : panel.onDidChangeViewState(visible));
    }
    disposables.push(web.onDidReceiveMessage(async (msg: Request) => {
      try {
        if (msg.type === "ready") void post({type:"mode", beginner: context.globalState.get("beginner", true)});
        if (msg.type === "mode") return context.globalState.update("beginner", msg.beginner);
        if (msg.type === "ready" || msg.type === "refresh") return void load();
        if (msg.type === "folder" && show) return vscode.commands.executeCommand("vscode.openFolder");
        if (!repo) return;
        if (msg.type === "patch") {
          const patch = await readWorkingFileDiff(root, msg.path, msg.scope).catch(error=>({patch:String(error),truncated:false}));
          return post({type:"patch", id:msg.id, text:patch.patch + (patch.truncated ? "\nPreview truncated" : "")});
        }
        if (msg.type === "apply") {
          try {
            const action = msg.action;
            const result = await execute(root, action, async info => {
              const confirm = "Confirm";
              return await vscode.window.showWarningMessage(info.title + "?", {
                modal:true, detail:root + "\n\n" + info.detail + "\n\n" + info.command
              }, confirm) === confirm;
            }, () => {
              if (disposed || !vscode.workspace.isTrusted || !git.repositories.some(r=>r.rootUri.fsPath===root)) throw new Error("Reopen the project to continue.");
              if (action.kind !== "save" && !allowed.has(action.start)) throw new Error("Select a loaded commit.");
              if (vscode.workspace.textDocuments.some(doc => doc.isDirty && doc.uri.scheme === "file" &&
                git.getRepository(doc.uri)?.rootUri.fsPath === root)) throw new Error("Save your open editor changes to disk first, then review again.");
            });

            void post({type:"result", summary:result?.summary});
            if (!disposed && result) void load();
          } catch (error) {
            void post({type:"result",error:String(error)});
            return;
          }

          return;
        }
        if (msg.type === "expand" && show) {
          const target = file && msg.file ? vscode.Uri.joinPath(repo.rootUri, file) : repo.rootUri;
          return open(file && msg.file ? "file" : "map", target, msg.hash);
        }
        if (msg.type === "activeFile" && show) {
          const uri = vscode.window.activeTextEditor?.document.uri;
          const owner = uri?.scheme === "file" && git.getRepository(uri);
          if (!owner || !uri) return vscode.window.showInformationMessage("Open a file in a Git project to see its timeline.");
          return show(owner, path.relative(owner.rootUri.fsPath, uri.fsPath).split(path.sep).join("/"));
        }
        if (msg.type === "older") { limit = Math.min(5000, limit + 500); return void load(); }
        if (msg.type === "choose") {
          if (!show) return open("map");
          const next = await choose();
          if (next && next !== repo) show(next);
          return;
        }
        if (msg.type === "scm") return vscode.commands.executeCommand("workbench.view.scm");
        if (msg.type === "copy" && allowed.has(msg.hash)) return vscode.env.clipboard.writeText(msg.hash);
        if (msg.type === "details" && allowed.has(msg.hash) && (!msg.base || allowed.has(msg.base))) {
          selected = msg.id;
          const result = msg.base ? await readSnapshotDiff(root, msg.base, msg.hash) : await readCommitDetails(root, msg.hash);
          if (selected !== msg.id) return;
          details = { type: "details", id: msg.id, details: result };
          return post(details);
        }
        if (msg.type === "diff" && details && msg.id === details.id) {
          const { base, hash, files } = details.details;
          const f = files[msg.index];
          if (!f) return;
          const revision = (name: string, id: string | null) => {
            const resource = vscode.Uri.joinPath(repo.rootUri, name);
            return id ? git.toGitUri(resource, id) : resource.with({ scheme: empty });
          };
          const left = revision(f.oldPath ?? f.path, f.status === "A" ? null : base);
          const right = revision(f.path, f.status === "D" ? null : hash);
          return await vscode.commands.executeCommand("vscode.diff", left, right,
            path.basename(f.path) + " · " + (base?.slice(0,7) ?? "New") + " ↔ " + hash.slice(0,7),
            { viewColumn: vscode.ViewColumn.Beside, preview: true });
        }
      } catch (error) {
        void post({ type: "error", error: String(error), id: msg.type === "details" ? msg.id : undefined });
      }
    }));
    const asset = (name: string) => web.asWebviewUri(vscode.Uri.joinPath(assets, name));
    const nonce = randomBytes(16).toString("hex");
    web.html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${web.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}'">
      <link rel="stylesheet" href="${asset("view.css")}"></head>
      <body data-placement="${show ? "sidebar" : "editor"}"><div id="root"></div><script nonce="${nonce}" src="${asset("view.js")}"></script></body></html>`;
    return new vscode.Disposable(() => {
      disposed = true;
      generation++;
      clearTimeout(timer);
      disposables.forEach(d => d.dispose());
    });
  }
  for (const mode of ["map", "file", "learn"] as const) {
    context.subscriptions.push(vscode.commands.registerCommand("visualGit." + mode, (target, hash) => open(mode, target, hash)));
  }
  context.subscriptions.push({ dispose: () => panels.forEach(panel => panel.dispose()) });
}
