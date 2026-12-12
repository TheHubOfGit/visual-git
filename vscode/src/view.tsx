import { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { ArrowDown, ArrowUp, Expand, History, Check, Copy, FolderGit2, GitBranch, GraduationCap, RefreshCw, Search, X } from "lucide-react";
import { layoutCommitDiagram, compactMetrics } from "../../src/lib/diagramLayout";
import { RailMap, type MapDensity } from "../../src/ui/RailMap";
import { Demo } from "../../src/ui/demo/Demo";
import type { GitCommit, GitCommitDetails } from "../../src/lib/types";
import type { Data, Request, Response } from "./protocol";
import "../../src/styles.css";
import "../../src/ui/demo/demo.css";
import "./view.css";
import { Guide, advice, type Page } from "./Guide";
import { journey } from "./journey";

declare function acquireVsCodeApi(): { postMessage(message: Request): void };
const sidebar = document.body.dataset.placement === "sidebar";
const host = acquireVsCodeApi();
const send = (message: Request) => host.postMessage(message);
const format = (date: string) => new Date(date).toLocaleDateString(undefined, { month:"short", day:"numeric", year:"numeric" });

function Activity({ commits, current, select }: { commits: GitCommit[]; current?: GitCommit; select: (id: string) => void }) {
  const [hover, show] = useState("");
  const bins = useMemo(() => {
    const sorted = [...commits].sort((a,b) => Date.parse(a.committerDate) - Date.parse(b.committerDate));
    if (!sorted.length) return [];
    const first = Date.parse(sorted[0].committerDate);
    const span = Date.parse(sorted.at(-1)!.committerDate) - first;
    const count = span === 0 ? 1 : Math.min(64, Math.max(24, Math.ceil(span / 86400000)));
    const groups = Array.from({ length: count }, (): GitCommit[] => []);
    for (const c of sorted) groups[Math.floor((Date.parse(c.committerDate) - first) * count / (span + 1))].push(c);
    return groups;
  }, [commits]);
  if (!bins.length) return null;
  const peak = Math.max(...bins.map(b => b.length));
  return <section className="activity" aria-label="Activity by commit date">
    <div><span>{format(bins[0][0].committerDate)}</span><strong>{hover || "Commit activity · Select a bar to jump"}</strong><span>{format(bins.at(-1)!.at(-1)!.committerDate)}</span></div>
    <div className="bars">{bins.map((bin,i) => {
      if (!bin.length) return <span key={i}/>;
      const last = bin.at(-1)!;
      const start = format(bin[0].committerDate), end = format(last.committerDate);
      const label = start + (end === start ? "" : " – " + end) + " · " + bin.length + (bin.length === 1 ? " commit" : " commits");
      return <button key={i} title={label} aria-label={label} onMouseEnter={()=>show(label)} onMouseLeave={()=>show("")} onFocus={()=>show(label)} onBlur={()=>show("")} aria-current={current && bin.some(c => c.hash === current.hash)}
        onClick={() => select(last.hash)}><i style={{height: (12 + 88 * bin.length / peak) + "%"}}/></button>;
    })}</div>
  </section>;
}

function View() {
  const [beginner, mode] = useState(true);
  const [page, go] = useState<Page>("map");
  const [lessonTarget, target] = useState<{chapter:number}>();
  const [writing, setWriting] = useState(false);
  const [notice, report] = useState("");
  const [patch, setPatch] = useState("");
  const patchId = useRef(0);
  const [empty, setEmpty] = useState(false);
  const [data, update] = useState<Data>();
  const [lessonOnly, lesson] = useState(false);
  const [learn, setLearn] = useState(false);
  const [fileChoice, setFileMode] = useState<boolean>();
  const fileMode = fileChoice ?? Boolean(data?.file);
  const [density, setDensity] = useState<MapDensity>(sidebar ? "compact" : "roomy");
  const [query, search] = useState("");
  const [trace, follow] = useState("");
  const [chosen, select] = useState("");
  const [pin, setPin] = useState<GitCommit>();
  const [details, inspect] = useState<GitCommitDetails>();
  const [error, fail] = useState("");
  const [busy, loading] = useState(false);
  const [copied, copy] = useState(false);
  const counter = useRef(0);
  const input = useRef<HTMLInputElement>(null);
  const fileList = useRef<HTMLDivElement>(null);
  useEffect(() => {
    function receive({ data: message }: MessageEvent<Response>) {
      if (message.type === "mode") return mode(message.beginner);
      if (message.type === "patch") {
        if (message.id === patchId.current) setPatch(message.text);
        return;
      }
      if (message.type === "result") {
        setWriting(false);
        if (message.error) fail(message.error);
        if (message.summary) {
          report(message.summary); go("map"); select(""); follow(""); setPin(undefined); search(""); setFileMode(false);
        }
        return;
      }
      if (message.type === "empty") return setEmpty(true);
      if (message.type === "focus") {
        go("map"); setLearn(false); setFileMode(false); search(""); follow(""); select(message.hash);
        return;
      }
      if (message.type === "learn") { lesson(true); return setLearn(true); }
      if (message.type === "details") {
        if (message.id === counter.current) inspect(message.details);
        return;
      }
      if (message.type === "error" && message.id !== undefined && message.id !== counter.current) return;
      loading(false);
      if (message.type === "error") return fail(message.error);
      if (message.focus) select(message.focus);
      update(message.data);
      const loaded = [...message.data.repo.commits, ...(message.data.timeline?.commits ?? [])];
      setPin(old => old && loaded.some(c => c.hash === old.hash) ? old : undefined);
    }
    window.addEventListener("message", receive);
    send({type:"ready"});
    return () => window.removeEventListener("message", receive);
  }, []);
  const repo = data?.repo;
  const graph = useMemo(() => layoutCommitDiagram(repo?.commits ?? [], {
    defaultBranch: repo?.defaultBranch, metrics: density === "compact" ? compactMetrics : undefined,
    pendingAfter: repo?.status.files.length ? repo.head : null
  }), [repo, density]);
  const commits = useMemo(() => fileMode ? [...(data?.timeline?.commits ?? [])].reverse() : graph.nodes, [fileMode, data, graph]);
  const current = commits.find(c => c.hash === chosen) ?? (!fileMode && commits.find(c => c.hash === repo?.head) || commits.at(-1));
  const hash = current?.hash;
  const base = pin?.hash !== hash ? pin?.hash : undefined;
  const term = query.trim().toLowerCase();
  const matches = useMemo(() => term ? commits.filter(c => [c.subject,c.body,c.authorName,c.authorEmail,c.hash,...c.refs.map(r=>r.name)]
    .some(field => field.toLowerCase().includes(term))) : commits, [term, commits]);
  const hits = useMemo(() => new Set(matches.map(c=>c.hash)), [matches]);
  useEffect(() => {
    if (fileMode && term && matches.length && (!hash || !hits.has(hash))) select(matches.at(-1)!.hash);
  }, [fileMode, term, matches, hash, hits]);
  const branches = useMemo(() => graph.nodes.flatMap(c => c.refs.filter(r=>r.kind==="local").map(r=>({name:r.name,hash:c.hash})))
    .sort((a,b)=>a.name.localeCompare(b.name)), [graph]);
  useEffect(() => {
    inspect(undefined);
    copy(false);
    const id = ++counter.current;
    if (hash) send({type:"details", hash, base, id});
  }, [hash, base, data]);
  useEffect(() => {
    fileList.current?.querySelector('[aria-current="true"]')?.scrollIntoView({block:"nearest"});
  }, [hash, fileMode, data]);

  function move(delta: number) {
    if (!matches.length) return;
    const index = matches.findIndex(c=>c.hash===hash);
    select(matches[index < 0 ? matches.length-1 : (index + delta + matches.length) % matches.length].hash);
  }
  function changeMode(file: boolean) {
    setFileMode(file); select(hash ?? ""); follow(""); search(""); setPin(undefined);
  }
  const traced = branches.find(b=>b.name===trace);
  const trunk = branches.find(b=>b.name===repo?.defaultBranch);
  const origin = base || (traced && traced.hash !== trunk?.hash ? trunk?.hash : repo?.head);
  const destination = base ? hash : traced?.hash;
  const path = useMemo(()=>origin && destination && origin !== destination && !fileMode
    ? journey(graph.nodes,origin,destination) : undefined,[origin,destination,graph,fileMode]);
  const demo = <Demo lesson={lessonTarget} open={learn} onClose={()=>setLearn(false)}/>;
  if (empty) return <div className="waiting">{demo}<p>Open a Git project to explore its history.</p>
    <button className="btn primary" onClick={()=>send({type:"folder"})}>Open folder…</button>
    <button className="btn" onClick={()=>setLearn(true)}>Learn Git</button></div>;
  if (!data || !repo) return <div className="waiting">{demo}
    {error || (lessonOnly ? "" : "Reading project history…")}
    {error && <button className="btn" onClick={()=>send({type:"refresh"})}>Retry</button>}
    {lessonOnly && !learn && <button className="btn" onClick={()=>setLearn(true)}>Learn Git</button>}
  </div>;
  const more = () => { loading(true); send({type:"older"}); };
  const selectedIndex = matches.findIndex(c=>c.hash===hash);
  const changes = details?.files ?? [];
  return <main className="history" onKeyDown={e=>{
    if (page!=="map" || learn || e.altKey || e.ctrlKey || e.metaKey || e.target instanceof HTMLSelectElement) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault(); move(e.key === "ArrowDown" ? 1 : -1);
    } else if (e.target !== input.current && e.key === "/") { e.preventDefault(); input.current?.focus(); }
    else if (e.target !== input.current && e.key === "d") setDensity(density==="roomy"?"compact":"roomy");
  }}>
    {demo}
    <header className="tools">
      <button className="btn project" title={repo.path + " · Choose project"} onClick={()=>send({type:"choose"})}><FolderGit2 size={16}/>{repo.name}</button>
      <span className="location"><GitBranch size={14}/>{repo.currentBranch || "Detached HEAD"}</span>
      <button className="btn small" onClick={()=>go("edits")}>{repo.status.clean ? "Clean on disk" : repo.status.files.length+" changed"}</button>
      <span className="spacer"/>
      {sidebar && <>
        <button className="icon-btn" aria-label="Show active file timeline" title="Show active file timeline" onClick={()=>send({type:"activeFile"})}><History size={16}/></button>
        <button className="icon-btn" aria-label="Open in editor" title="Open in editor" onClick={()=>send({type:"expand",hash,file:fileMode})}><Expand size={16}/></button>
      </>}
      <button className={sidebar?"icon-btn":"btn small"} title="Learn Git" aria-label="Learn Git" onClick={()=>{target(undefined);setLearn(true);}}><GraduationCap size={16}/>{!sidebar && "Learn Git"}</button>
      <button className="icon-btn" aria-label="Refresh history" title="Refresh history" disabled={busy} onClick={()=>{fail("");loading(true);send({type:"refresh"});}}><RefreshCw size={16} className={busy?"spin":""}/></button>
    </header>
    {error && <div className="problem" role="alert">{error}<button className="icon-btn" aria-label="Dismiss" onClick={()=>fail("")}><X size={14}/></button></div>}
    {notice && <div className="problem" role="status">{notice}<button className="icon-btn" aria-label="Dismiss message" onClick={()=>report("")}><X size={14}/></button></div>}
    <nav className="guide-tabs" aria-label="Git tools">
      {(["map","edits","branches","recover","help"] as const).map((item,i)=><button key={item} aria-pressed={page===item}
        onClick={()=>go(item)}>{["Map","Edits","Branches","Undo","Help"][i]}</button>)}
    </nav>
    <div className="guide-mode">
      <select aria-label="Experience level" value={beginner?"beginner":"advanced"} onChange={e=>{
        const beginner=e.target.value==="beginner"; mode(beginner);send({type:"mode",beginner});
      }}><option value="beginner">Beginner</option><option value="advanced">Advanced</option></select>
      {beginner && page==="map" && <button className="link-btn" onClick={()=>go(repo.currentBranch==="(detached)"?"branches":repo.status.clean?"help":"edits")}>
        {repo.currentBranch==="(detached)"?"Create branch":repo.status.clean?"How to read this":"Review edits"} →</button>}
      <button className="link-btn" onClick={()=>send({type:"scm"})}>Source Control</button>
    </div>
    <Guide key={repo.currentBranch+repo.status.version} repo={repo} selected={current} page={page} go={go} branches={branches}
      practice={chapter=>{target({chapter});setLearn(true);}} busy={writing} patch={patch}
      showPatch={(path,scope)=>{setPatch("Loading…");send({type:"patch",path,scope,id:++patchId.current});}}
      send={request=>{if(request.type==="apply"){setWriting(true);fail("");report("");}send(request);}}
      compare={id=>{changeMode(false); select(id); setPin(repo.commits.find(c=>c.hash===repo.head)); go("map");}}/>
    {page==="map" && beginner && <div className="advice">{advice(repo)}</div>}
    <div className="filters" hidden={page!=="map"}>
      {data.file && <div className="segmented"><button className={!fileMode?"active":""} onClick={()=>changeMode(false)}>Project</button><button className={fileMode?"active":""} onClick={()=>changeMode(true)}>File</button></div>}
      {!fileMode && <select aria-label="Follow a branch" value={trace} onChange={e=>{
        follow(e.target.value); const branch=branches.find(b=>b.name===e.target.value); if(branch) select(branch.hash);
      }}><option value="">All branches</option>{branches.map(b=><option key={b.name}>{b.name}</option>)}</select>}
      <div className="lookup"><Search size={15}/><input ref={input} aria-label="Search history" placeholder={sidebar?"Search history":"Search messages, authors, refs or IDs"} value={query}
        onChange={e=>search(e.target.value)} onKeyDown={e=>{if(e.key==="Enter") move(e.shiftKey?1:-1); if(e.key==="Escape")search("");}}/>
        {term && <><span>{matches.length ? selectedIndex < 0 ? matches.length+" matches" : (selectedIndex+1)+" / "+matches.length : "No matches"}</span><button className="icon-btn" aria-label="Clear search" onClick={()=>search("")}><X size={14}/></button></>}
      </div>
      <button className="icon-btn" title="Older commit" aria-label="Older commit" disabled={!matches.length} onClick={()=>move(-1)}><ArrowUp size={16}/></button>
      <button className="icon-btn" title="Newer commit" aria-label="Newer commit" disabled={!matches.length} onClick={()=>move(1)}><ArrowDown size={16}/></button>
    </div>
    <div className="workspace" hidden={page!=="map"}>

      <div className="route">
        {path && <div className="path-info">
          {path.split ? <button className="link-btn" onClick={()=>select(path.split!.hash)}>Common point · {path.split.shortHash}</button> : "Common point outside loaded history"}
          {path.join && <button className="link-btn" onClick={()=>select(path.join!.hash)}>Joined · {path.join.shortHash}</button>}
          {!base && <span>{path.ahead.size} unique to {trace} · {path.behind.size} unique to {origin===trunk?.hash ? repo.defaultBranch : repo.currentBranch} {repo.truncated && "(loaded history)"}</span>}
        </div>}
        <Activity commits={commits} current={current} select={id=>{search(""); select(id);}}/>
        {fileMode ? <>
          <header className="file-title"><strong>{data.file}</strong><span>{commits.length} revisions · HEAD</span></header>
          <div className="file-list" ref={fileList}>
            {term && !matches.length && <p>No matching revisions. Try another name or message.</p>}
            {data.timeline?.truncated && data.limit<5000 && <button className="btn" onClick={more} disabled={busy}>Load older revisions</button>}
            {!commits.length && <p>No committed versions of this file on the current branch.</p>}
            {commits.map(c=><button key={c.hash} className="revision" aria-current={c.hash===hash}
              hidden={!!term && !hits.has(c.hash)} onClick={()=>select(c.hash)}>
              <span>{format(c.committerDate)}</span><strong>{c.subject}</strong><small>{c.authorName} · {c.shortHash}</small>
            </button>)}
          </div>
        </> : <RailMap theme="transit" repoKey={repo.path} diagram={graph} density={density} onDensityChange={setDensity}
          selectedHash={hash??null} onSelect={select} headHash={repo.head} matchedHashes={term?hits:null}
          compareHighlight={path && !trace ? path : null} compareMergeBase={path?.split?.hash??null} tracedLane={trace||null} onClearTrace={()=>follow("")}
          dirtyCount={repo.status.files.length} onOpenChanges={()=>go("edits")} truncated={repo.truncated}
          loadingMore={busy} onLoadMore={more} canLoadMore={data.limit<5000} pendingSelected={false} onFindHead={()=>select(repo.head)}/>}
      </div>
      <aside className="revision-detail" key={hash}>
        {fileMode && term && !matches.length ? <p>No matching revisions.</p> : current ? <>
          <div className="stamp"><button title="Copy full commit ID" className="btn small" onClick={()=>{send({type:"copy",hash:current.hash});copy(true);}}>
            {copied?<Check size={13}/>:<Copy size={13}/>}{current.shortHash}</button>
            {current.hash===repo.head && <span className="here-flag">You are here</span>}</div>
          <h2>{current.subject}</h2>
          {beginner && <p>{current.parents.length>1?"This merge joins multiple lines of work.":current.hash===repo.head?"Your checked-out save point (HEAD).":"Viewing this save leaves your files unchanged."}</p>}
          <p>{current.authorName} · {new Date(current.date).toLocaleString()}</p>
          {current.refs.length>0 && <p className="refs">{current.refs.map(r=>r.name).join(" · ")}</p>}
          {current.body && <details><summary>Full message</summary><p>{current.body}</p></details>}
          {!fileMode && current.parents.length>0 && <div className="parents">Parents {current.parents.map(id=>
            <button key={id} className="link-btn" disabled={!commits.some(c=>c.hash===id)} onClick={()=>select(id)}>{id.slice(0,7)}</button>)}</div>}
          <button className="btn small" onClick={()=>go("recover")}>Recover here</button>{" "}
          <button className="btn small" onClick={()=>setPin(pin?undefined:current)}>{pin?"Clear comparison":"Compare from here"}</button>
          {pin && <p className="compare">{base ? pin.shortHash+" → "+current.shortHash : "Select another commit to compare its files with this one."}</p>}
          <h3>{details ? changes.length+" changed "+(changes.length===1?"file":"files") : "Loading changes…"}</h3>
          {fileMode && <p>All files in this change</p>}
          {!base && current.parents.length>1 && <p>Compared with the first parent</p>}
          {changes.map((f,i)=><button key={i} className="changed" title={"Open diff · "+(f.oldPath?f.oldPath+" → ":"")+f.path}
            onClick={()=>send({type:"diff",index:i,id:counter.current})}>
            <b title={({A:"Added",M:"Modified",D:"Deleted",R:"Renamed",C:"Copied",T:"Type changed",U:"Unmerged",X:"Unknown"})[f.status]}>{f.status}</b><span>{f.oldPath && <small>{f.oldPath} → </small>}{f.path}</span>{f.additions!==null && <small><em>+{f.additions}</em> −{f.deletions}</small>}
          </button>)}
        </> : <p>Select a commit to inspect its changes.</p>}
      </aside>
    </div>
  </main>;
}
createRoot(document.getElementById("root")!).render(<View/>);
