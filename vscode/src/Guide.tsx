import { useState } from "react";
import { getFileChoices, inclusion, isConflict, makePlan, type Inclusion } from "../../src/lib/edits";
import { TERMS } from "../../src/lib/glossary";
import type { GitCommit, GitRepositorySnapshot } from "../../src/lib/types";
import type { Request } from "./protocol";

export type Page = "map" | "edits" | "branches" | "recover" | "help";
type Props = {
  repo: GitRepositorySnapshot; selected?: GitCommit; page: Page; go: (page:Page)=>void;
  branches: {name:string; hash:string}[]; practice:(chapter:number)=>void;
  compare:(hash:string)=>void; send:(request:Request)=>void; busy:boolean;
  patch:string; showPatch:(path:string,scope:"all"|"staged"|"unstaged")=>void;
};

export function advice(repo: GitRepositorySnapshot) {
  const files = repo.status.files;
  const staged = files.filter(f=>inclusion(f)!=="none").length;
  if (files.some(isConflict)) return "Resolve conflicts in Source Control before saving.";
  if (repo.currentBranch === "(detached)") return "You’re visiting a commit. Create a branch to keep new work.";
  if (files.length) return files.length+" changed · "+staged+" staged. Review before committing.";
  if (!repo.head) return "Add a file to make your first save point.";
  return "No changes on disk. Select a stop to explore its history.";
}

export function Guide({repo,selected,page,go,branches,practice,compare,send,busy,patch,showPatch}:Props) {
  const [picks,pick] = useState(new Map<string,Inclusion>());
  const [note,write] = useState("");
  const [name,rename] = useState("");
  const [target,setTarget] = useState("");
  const [viewing,view] = useState("");
  if (page==="map") return null;
  const choices = getFileChoices(repo.status.files,picks);
  const included = choices.filter(c=>c.choice!=="none");
  const changed = choices.some(c=>c.choice!==c.original);
  const conflict = choices.some(c=>isConflict(c.file));
  const version = repo.status.version;
  const branch = branches.find(b=>b.name===target);
  const recovery = page==="recover";
  const start = recovery ? selected?.hash : repo.head;
  const canCreate = !!start && (repo.status.clean || start===repo.head);
  const lesson = (chapter:number,text:string) => <button className="link-btn" onClick={()=>practice(chapter)}>Practice {text} ↗</button>;
  const create = <>
    <h3>{recovery?"Recover on a new branch":"Start a new branch"}</h3>
    <p>{recovery?"Keep your current branch intact and open this saved version separately.":"Give this line of work a new name. Your current edits come with you."}</p>
    {start ? <>
      <label>New branch name<input placeholder={recovery?"recovered-plan":"new-idea"} value={name} onChange={e=>rename(e.target.value)}/></label>
      <div className="journey">{start.slice(0,7)} → <strong>{name.trim()||"new branch"}</strong></div>
      {!canCreate && <p>Save your edits before visiting another snapshot.</p>}
      <button className="btn primary" disabled={busy||!canCreate||!name.trim()} onClick={()=>send({type:"apply",action:{kind:"create",start,name:name.trim(),version}})}>Review creation & switch</button>
    </> : <p>Make a first commit before branching.</p>}
  </>;
  return <section key={page} className="guide-page" aria-label="Git guidance">
    <button className="link-btn" onClick={()=>go("map")}>← Back to history</button>
    {page==="edits" && <>
      <h2>Review your edits</h2>
      <p>Choose what goes into the next save point (commit). Staging records a copy. Later edits stay in your folder.</p>
      {lesson(conflict?4:1,conflict?"conflict resolution":"staging")}
      {conflict ? <button className="btn" onClick={()=>send({type:"scm"})}>Resolve in Source Control</button> : choices.length ? <>
        <div className="journey">Folder → <strong>{included.length} staged after review</strong> → Commit</div>
        <div className="guide-actions">
          <button className="btn small" onClick={()=>pick(new Map(choices.map(c=>[c.file.path,"all"])))}>Include all</button>
          <button className="btn small" onClick={()=>pick(new Map(choices.map(c=>[c.file.path,"none"])))}>Leave all out</button>
          <button className="btn small" onClick={()=>pick(new Map())}>Reset choices</button>
        </div>
        {choices.map(({file,original,choice})=><div className="review-row" key={file.path}>
          <label>{file.oldPath && file.oldPath+" → "}{file.path}
            <select aria-label={"Include "+file.path} value={choice} onChange={e=>pick(new Map(picks).set(file.path,e.target.value as Inclusion))}>
              <option value="none">Leave out</option>
              {original==="partial" && <option value="partial">Keep staged version</option>}
              <option value="all">Include all edits</option>
            </select>
          </label>
          <div className="guide-actions">
            {(["all","staged","unstaged"] as const).filter(scope=>scope==="all"||original==="partial").map(scope=>
              <button key={scope} className="link-btn" onClick={()=>{view(file.path);showPatch(file.path,scope);}}>{scope==="all"?"View changes":scope}</button>)}
          </div>
          {viewing===file.path && <pre>{patch||"No net difference"}</pre>}
        </div>)}
        <button className="btn" disabled={busy||!changed} onClick={()=>send({type:"apply",action:{kind:"save",plan:makePlan(version,choices)}})}>Review staging only</button>
        <label>What changed?<input value={note} placeholder="Describe this save point" onChange={e=>write(e.target.value)}/></label>
        <button className="btn primary" disabled={busy||!included.length||!note.trim()||repo.currentBranch==="(detached)"} onClick={()=>send({type:"apply",action:{kind:"save",plan:makePlan(version,choices,note)}})}>Review commit · {included.length} {included.length===1?"file":"files"}</button>
      </> : <p>No changes on disk. Save editor buffers first.</p>}
    </>}
    {page==="branches" && <>
      <h2>Branches</h2><p>A branch marks a line of work. Comparing leaves your files alone. Switching updates your folder.</p>
      {lesson(3,"branching")}
      <label>Compare or switch to<select value={target} onChange={e=>setTarget(e.target.value)}>
        <option value="">Choose another branch</option>{branches.filter(b=>b.name!==repo.currentBranch).map(b=><option key={b.name}>{b.name}</option>)}
      </select></label>
      {branch && <>
        <div className="journey">{repo.currentBranch} → {branch.name}</div>
        <button className="btn" onClick={()=>compare(branch.hash)}>Compare snapshots</button>
        <button className="btn" disabled={busy||!repo.status.clean} onClick={()=>send({type:"apply",action:{kind:"switch",name:branch.name,start:branch.hash,version}})}>Review switch</button>
        {!repo.status.clean && <p>Save edits before switching to another branch.</p>}
      </>}
      {create}
    </>}
    {recovery && <>
      <h2>Undo & recover</h2>
      <p>To undo staging, choose “Leave out” and review staging only. Your file stays on disk.</p>
      <button className="btn" onClick={()=>go("edits")}>Review staged files</button>
      {selected && <div className="journey">
        <strong>Current · {repo.currentBranch}</strong> · {repo.head.slice(0,7)}<br/>
        ↓ Original branch stays here<br/>
        <strong>New branch · {selected.shortHash}</strong><br/>{selected.subject}
      </div>}
      {create}
      <h3>Already shared a mistake?</h3>
      <p>Revert adds a correction without deleting history. Reset can remove work. Try both safely in the demo.</p>
      {lesson(8,"undo and recovery")}
    </>}
    {page==="help" && <>
      <h2>Reading the map</h2>
      <p>Older saves are above newer ones. Follow the colored lines through splits and joins. Yellow marks your checkout. Selecting a stop only looks inside it.</p>
      {lesson(2,"reading history")}
      {Object.entries(TERMS).map(([key,t])=><details key={key}><summary>{t.plain} · {t.git}</summary><p>{t.meaning}</p></details>)}
    </>}
  </section>;
}
