import { useLayoutEffect, useRef, useState } from "react";
import { ArrowRight, Check, Cloud, FileText, FolderOpen, GitBranch, GitCommitHorizontal, Layers, X } from "lucide-react";
import { status, tip, type Repo } from "./story";

function Picnic() {
  return (
    <svg className="picnic" viewBox="0 0 254 90" aria-hidden="true">
      <circle cx="166" cy="30" r="21" fill="#ffcc39" />
      <path d="M0 88Q62 22 141 60T255 42V90H0" fill="#aadac7" />
      <path d="M30 90Q140 79 195 50Q225 36 254 46V90" fill="#54b486" />
      <g stroke="#192627" strokeWidth="2.4" strokeLinejoin="round">
        <path d="M48 70V38M210 65V29M231 60V43" />
        <path d="M48 22L32 57H64ZM210 5L188 49H232ZM231 23L216 51H246Z" fill="#1c805c" />
        <path d="M85 66L169 66L195 87H57Z" fill="#fff6e2" />
        <path d="M77 73H177M68 80H185M99 66L82 86M118 66L112 86M135 66L142 86M155 66L173 86" stroke="#ed604b" strokeWidth="4" />
        <path d="M106 51Q105 22 120 22Q135 22 135 51" strokeWidth="4" fill="none" />
        <circle cx="106" cy="48" r="9" fill="#ea553a" />
        <path d="M123 53L146 28Q154 21 158 28Q160 32 155 39L142 55Z" fill="#ffc35e" />
        <path d="M143 32L149 37M136 40L142 45" />
        <path d="M92 49H148L142 72H99Z" fill="#ee9e48" />
        <path d="M91 49H149V55H91ZM105 56L108 71M134 56L131 71M120 56V71M96 63H144" fill="#ffd38b" />
        <path d="M74 18q5 0 7 5q2-5 7-5M175 9q4 0 6 4q2-4 6-4" fill="none" />
      </g>
    </svg>
  );
}

function Copies({ repo, previous }: { repo: Repo; previous?: Repo }) {
  const saved = tip(repo)?.file;
  const stages = [
    { title: "Your folder", icon: FolderOpen, value: repo.file, before: previous?.file, compare: repo.index, empty: "" },
    { title: "Staging area", icon: Layers, value: repo.merging === "conflict" ? "" : repo.index, before: previous?.index, compare: saved,
      empty: repo.merging === "conflict" ? "Waiting for a resolution" : "Nothing staged" },
    { title: "Last commit", icon: GitCommitHorizontal, value: saved, before: previous && tip(previous)?.file, compare: saved, empty: "No saves yet" }
  ];
  return (
    <div className="demo-copies" aria-label="Three versions of picnic.txt">
      {stages.map(({ title, icon: Icon, value, before, compare, empty }, i) => (
        <div key={title} className="demo-copy" role="group" aria-label={title}>
          <h3><Icon size={18} />{title}</h3>
          <div className="demo-sheet">
            {value ? value.split("\n").map((line, n) =>
              <div key={line} className={[
                compare && !compare.split("\n").includes(line) ? "different" : "",
                previous && !before?.split("\n").includes(line) ? "arriving" : ""
              ].join(" ")}><span aria-hidden="true">{n + 1}</span>{line}</div>
            ) : <p>{empty}</p>}
          </div>
          {i > 0 && <span className="demo-arrow" key={value}>
            <ArrowRight size={17} />
            {previous && value && value !== before && value === stages[i - 1].value &&
              <FileText className="demo-moving-file" size={22} />}
          </span>}
        </div>
      ))}
    </div>
  );
}

const row = 48;
const x = (lane: number) => 18 + lane * 26;

function History({ repo, onInspect }: { repo: Repo; onInspect: () => void }) {
  const list = useRef<HTMLDivElement>(null);
  const [selected, inspect] = useState<string>();
  const current = tip(repo);
  const active = repo.stops.find(s => s.id === selected);
  const { stops } = repo;
  const position = (id?: string) => stops.findIndex(s => s.id === id) * row + row / 2;
  useLayoutEffect(() => inspect(undefined), [repo]);
  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    const y = position(active?.id ?? current?.id);
    function reveal() {
      if (!el) return;
      if (y + row > el.scrollTop + el.clientHeight || y < el.scrollTop + row / 2)
        el.scrollTop = y - el.clientHeight / 2;
    }
    reveal();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(reveal);
    observer.observe(el);
    return () => observer.disconnect();
  }, [repo, active]);

  return (
    <section className="demo-map" aria-label="Practice history">
      <header>
        <h3>History map</h3>
        <span>{stops.length ? "Select a stop to look inside" : "0 commits"}</span>
      </header>
      {!stops.length ? (
        <div className="demo-empty-map">
          <GitCommitHorizontal size={36} />
          <strong>Your first save will appear here</strong>
          <span>Each commit adds a stop to the map.</span>
        </div>
      ) : (
        <div className="demo-rail" ref={list}>
          <svg width="68" height={stops.length * row} aria-hidden="true">
            {stops.map((s, i) => s.parents.map(id => {
              const parent = stops.find(p => p.id === id)!;
              const y = position(id);
              const end = i * row + row / 2;
              return <path key={s.id + id} pathLength={1} className="demo-track"
                d={`M${x(parent.lane)} ${y} C${x(parent.lane)} ${y+30} ${x(s.lane)} ${end-30} ${x(s.lane)} ${end}`}
                stroke={`var(--lane-${s.parents.length > 1 ? parent.lane : s.lane})`} />;
            }))}
            {stops.map((s, i) => <circle key={s.id} className="demo-stop" r="7" cx={x(s.lane)} cy={row * i + row / 2}
              stroke={`var(--lane-${s.lane})`} />)}
            <circle className="demo-location" r="10" style={{ transform: `translate(${x(current!.lane)}px, ${position(current?.id)}px)` }} />
          </svg>
          {stops.map(s => (
            <button key={s.id} style={{ height: row }} className="demo-stop-row"
              aria-expanded={s.id === selected} aria-current={s.id === current?.id ? "location" : undefined}
              onClick={() => {
                onInspect();
                inspect(s.id === selected ? undefined : s.id);
              }}>
              <span className="demo-subject">{s.subject}</span>
              <span className="demo-refs">
                {s.id === current?.id && <b>{repo.branch === "HEAD" ? "HEAD" : "HEAD → " + repo.branch}</b>}
                {Object.entries(repo.refs).map(([name, id]) => id === s.id && name !== repo.branch && <span key={name}>{name}</span>)}
              </span>
              <code>{s.id}</code>
            </button>
          ))}
        </div>
      )}
      {active && <div className="demo-inspect" role="status">
        <button className="icon-btn" aria-label="Close snapshot" onClick={() => inspect(undefined)}><X size={16} /></button>
        <strong>{active.subject} · {active.author}</strong>
        <div>Commit {active.id} · {active.parents.length ? `Parent${active.parents.length > 1 ? "s" : ""} ${active.parents.join(", ")}` : "No parent"}</div>
        <div>picnic.txt — {active.file.split("\n").join(" · ")}</div>
      </div>}
    </section>
  );
}

export function Scene({ repo, previous, onInspect }: { repo: Repo; previous?: Repo; onInspect: () => void }) {
  return (
    <div className="demo-scene">
      <header className="demo-landscape">
        <div>
          <h2>Saturday picnic</h2>
          <span><GitBranch size={16} />{!repo.initialized ? "No repository yet" : repo.branch === "HEAD" ? "Detached HEAD" : repo.branch}</span>
        </div>
        <Picnic />
      </header>
      <section className="demo-versions" aria-label="Practice file">
        <header>
          <strong><FileText size={17} />picnic.txt</strong>
          <span key={status(repo)}>{status(repo) === "All changes saved" && <Check size={15} />}{status(repo)}</span>
        </header>
        <Copies repo={repo} previous={previous} />
        {repo.remote && <div key={repo.remote.id} className="demo-remote">
          <Cloud size={17} /> Shared main <strong>{repo.remote.subject}</strong> <code>{repo.remote.id}</code>
        </div>}
      </section>
      <History repo={repo} onInspect={onInspect} />
    </div>
  );
}
