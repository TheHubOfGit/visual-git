import { Check, RotateCcw } from "lucide-react";
import { extra, items, tip, type Move, type Repo } from "./story";

export function Practice({ repo, move, reset, feedback, close }: {
  repo: Repo; move: (action: Move) => void; reset: () => void; feedback: string; close: () => void;
}) {
  const published = extra(repo.remote?.file);
  const staged = repo.index !== tip(repo)?.file;
  return (
    <>
      <div className="demo-choices" role="group" aria-label="Edit the last line">
        {items.map(item => <button className="btn small" key={item} aria-pressed={extra(repo.file) === item}
          onClick={() => move(item)}>{item}</button>)}
      </div>
      <div className="demo-practice">
        {([
          ["Stage", repo.file !== repo.index, "git add picnic.txt"],
          ["Unstage", staged, "git restore --staged picnic.txt"],
          ["Commit", staged, `git commit -m "Pack ${extra(repo.index) ?? "…"}"`],
          ["Push", repo.refs.main !== repo.refs["origin/main"], "git push"]
        ] as const).map(([op, enabled, command]) => (
          <button className="btn" key={op} disabled={!enabled} onClick={() => move(op)}>
            {op} <span>{command}</span>
          </button>
        ))}
      </div>
      <div className="demo-result" role="status">{published && <Check size={18} />}{feedback}</div>
      {published && <button className="btn primary" onClick={close}>Finish demo</button>}
      <button className="btn" onClick={reset}><RotateCcw size={15} />Reset practice</button>
    </>
  );
}
