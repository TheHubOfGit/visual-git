import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, CircleCheck, GraduationCap, Pause, Play, RotateCcw, X } from "lucide-react";
import { Modal } from "../Modal";
import { Scene } from "./Scene";
import { chapters, defaults, extra, practice, story, type Round } from "./story";
import { Practice } from "./Practice";

type DemoProps = { lesson?: { chapter: number }; open: boolean; onClose: () => void };

export function Demo({ open, onClose, lesson }: DemoProps) {
  const [answers, setAnswers] = useState(defaults);
  const [index, setIndex] = useState(0);
  const [visited, setVisited] = useState(new Set<number>());
  const [hint, setHint] = useState("");
  const [playing, setPlaying] = useState(false);
  const [replaying, setReplaying] = useState(false);
  const [jumped, setJumped] = useState(false);
  const [round, setRound] = useState<(Round & { before: Round["repo"] })>();
  const heading = useRef<HTMLHeadingElement>(null);
  const frames = useMemo(() => open ? story({ ...answers, message: answers.message.trim() || defaults.message }) : [], [answers, open]);
  useEffect(() => {
    if (open && lesson) go(Math.max(0, frames.findIndex(f => f.chapter === lesson.chapter)), true);
  }, [lesson]);
  const frame = frames[index];
  const last = index === frames.length - 1;

  function go(to: number, jump = false) {
    setRound(undefined);
    setIndex(to);
    setJumped(jump);
    setHint("");
    setPlaying(false);
    setReplaying(false);
  }
  function advance(automatic = false) {
    setVisited(prev => new Set(prev).add(index));
    go(index + 1);
    setPlaying(automatic);
  }
  function close() {
    setPlaying(false);
    setReplaying(false);
    setHint("");
    onClose();
  }
  function restart() {
    setVisited(new Set());
    setAnswers(defaults);
    go(0);
  }

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    const panel = heading.current?.closest(".demo-instructions");
    if (panel) panel.scrollTop = 0;
    const demo = heading.current?.closest(".demo");
    if (demo && panel) {
      // On phones the diagram and lesson share one scroll area. Keep the
      // action in reach, while leaving as much of the diagram visible as fits.
      const controls = panel.querySelector(".demo-controls")!;
      const bottom = controls.getBoundingClientRect().top - demo.getBoundingClientRect().top + demo.scrollTop;
      demo.scrollTop = Math.max(0, bottom - demo.clientHeight + 8);
    }
  }, [index, open]);

  useEffect(() => {
    if (!playing || !open) return;
    if (!frame.action || frame.note || last) {
      setPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => advance(true), 7500);
    return () => window.clearTimeout(timer);
  }, [index, playing, open]);

  useEffect(() => {
    if (!replaying) return;
    const timer = window.setTimeout(() => setReplaying(false), 850);
    return () => window.clearTimeout(timer);
  }, [replaying]);

  if (!open) return null;
  const { chapter, title, prompt, display, command, result, action, choose, options, quiz, note } = frame;
  const start = (c: number) => frames.findIndex(f => f.chapter === c);
  const count = frames.filter(f => f.chapter === chapter).length;
  const canPlay = !!action && !note && !last;
  const previous = round?.before ?? frames[index - 1]?.repo;
  const repo = round?.repo ?? frame.repo;

  return (
    <Modal label="Interactive Git demo" className="demo-layer" onClose={close}>
      <div className="demo">
        <header className="demo-bar">
          <GraduationCap size={25} />
          <strong>Learn Git</strong>
          <span>Practice only. Your files stay untouched.</span>
          <button className="btn" onClick={close}><X size={16} />Exit demo</button>
        </header>
        <nav aria-label="Git lessons" className="demo-lessons">
          <header>
            <strong>Chapters</strong>
            <span>{visited.size} of {frames.length} steps</span>
          </header>
          <progress value={visited.size} max={frames.length} aria-label="Steps completed" />
          <select aria-label="Choose chapter" value={chapter} onChange={e => go(start(Number(e.target.value)), true)}>
            {chapters.map((name,i) => <option value={i} key={name}>{i + 1}. {name}</option>)}
          </select>
          <ol>
            {chapters.map((name, i) => {
              const complete = frames.every((f, j) => f.chapter !== i || visited.has(j));
              return (
                <li key={name}>
                  <button onClick={() => go(start(i), true)} aria-current={chapter === i ? "step" : undefined}>
                    <span>{complete ? <Check aria-label="Completed" size={16} /> : i + 1}</span>{name}
                  </button>
                </li>
              );
            })}
          </ol>
          <button className="btn demo-restart" onClick={restart} aria-label="Start over" title="Restart all lessons"><RotateCcw size={15} /><span>Start over</span></button>
        </nav>
        <Scene repo={replaying ? previous : repo} previous={jumped || replaying ? undefined : previous} onInspect={() => setPlaying(false)} />
        <section className="demo-instructions" aria-label="Current lesson">
          <div className="demo-step">
            <span>{last ? "Practice on your own" : `Step ${index - start(chapter) + 1} of ${count}`}</span>
            {canPlay && <button className="btn small" onClick={() => setPlaying(!playing)} title="Play until the next question or choice">
              {playing ? <Pause size={14} /> : <Play size={14} />}{playing ? "Pause" : "Auto-play"}
            </button>}
          </div>
          <h2 tabIndex={-1} ref={heading} data-initial-focus="true">{title}</h2>
          <p>{prompt}</p>
          {display && <pre className="demo-output">{display}</pre>}
          {note && <label>Commit message
            <input value={answers.message} maxLength={42} onChange={e => setAnswers({ ...answers, message: e.target.value })} />
          </label>}
          {command && <div className="demo-command">
            <strong>Git command{command.includes("\n") ? "s" : ""}</strong>
            <pre>{command}</pre>
          </div>}
          {!last && <div className="demo-actions">
            {action && <button className="btn primary" disabled={note && !answers.message.trim()} onClick={() => advance()}>
              {action}<ArrowRight size={18} />
            </button>}
            {choose && options?.map(label => (
              <button className="btn" key={label} onClick={() => {
                setAnswers({ ...answers, [choose]: label });
                advance();
              }}>{label}<ArrowRight size={17} /></button>
            ))}
            {quiz?.map(([answer, feedback]) => (
              <button className="btn" key={answer} onClick={() => feedback ? setHint(feedback) : advance()}>{answer}</button>
            ))}
          </div>}
          {last && <Practice repo={repo} close={close}
            feedback={round?.feedback ?? (jumped ? "Your map and camera are saved locally. Pick an extra to add." : result)}
            reset={() => go(index, true)}
            move={move => {
              const next = practice(repo, move);
              setJumped(false);
              setReplaying(false);
              setRound({ ...next, before: repo });
              if (extra(next.repo.remote?.file)) setVisited(prev => new Set(prev).add(index));
            }} />}
          {hint && <p className="demo-hint" role="alert">{hint} Try again.</p>}
          {result && !last && !jumped && <div className="demo-result" key={index} role="status">
            <CircleCheck size={19} />
            <span>{result}</span>
          </div>}
          <div className="demo-controls">
            <button className="btn" disabled={!index} onClick={() => go(index - 1)}><ArrowLeft size={16} />Back</button>
            <button className="btn" disabled={!index || replaying || jumped} onClick={() => {
              setPlaying(false);
              setReplaying(true);
            }}><RotateCcw size={15} />{replaying ? "Replaying…" : "Replay step"}</button>
          </div>
        </section>
      </div>
    </Modal>
  );
}
