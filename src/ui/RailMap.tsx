import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, ChevronUp, Cloud, GitBranch, Loader2, LocateFixed, Tag, X } from "lucide-react";
import { compactMetrics, roomyMetrics } from "../lib/diagramLayout";
import { plural, relativeTime } from "../lib/glossary";
import { sortRefsForDisplay } from "../lib/refs";
import type { GitDiagram, GitDiagramEdge, GitDiagramNode, GitRef } from "../lib/types";
import type { Theme } from "./useTheme";

export type MapDensity = "roomy" | "compact";

export type CompareHighlight = {
  ahead: Set<string>;
  behind: Set<string>;
};

type RailMapProps = {
  theme: Theme;
  repoKey: string;
  diagram: GitDiagram;
  density: MapDensity;
  onDensityChange: (density: MapDensity) => void;
  selectedHash: string | null;
  onSelect: (hash: string) => void;
  headHash: string | null;
  matchedHashes: Set<string> | null;
  compareHighlight: CompareHighlight | null;
  compareMergeBase: string | null;
  tracedLane: string | null;
  onClearTrace: () => void;
  dirtyCount: number;
  onOpenChanges: () => void;
  truncated: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
  canLoadMore: boolean;
  pendingSelected: boolean;
  onFindHead: () => void;
};

const VIRTUAL_BUFFER = 700;

type Shape = { x1: number; y1: number; x2: number; y2: number; bend: GitDiagramEdge["bend"] };

/** Each theme draws a change of track its own way: 45° like a metro map, a pen curve, or a drafted right angle. */
function trackPath(theme: Theme, { x1, y1, x2, y2, bend }: Shape, rowHeight: number): string {
  if (bend === "none" || x1 === x2) return `M ${x1} ${y1} L ${x2} ${y2}`;
  const rise = Math.min(Math.abs(x2 - x1), y2 - y1, rowHeight);

  if (theme === "blueprint") {
    const turnY = bend === "start" ? y1 + rowHeight / 2 : y2 - rowHeight / 2;
    return `M ${x1} ${y1} L ${x1} ${turnY} L ${x2} ${turnY} L ${x2} ${y2}`;
  }
  if (theme === "logbook") {
    return bend === "start"
      ? `M ${x1} ${y1} C ${x1} ${y1 + rise * 0.7}, ${x2} ${y1 + rise * 0.3}, ${x2} ${y1 + rise} L ${x2} ${y2}`
      : `M ${x1} ${y1} L ${x1} ${y2 - rise} C ${x1} ${y2 - rise * 0.3}, ${x2} ${y2 - rise * 0.7}, ${x2} ${y2}`;
  }
  return bend === "start"
    ? `M ${x1} ${y1} L ${x2} ${y1 + rise} L ${x2} ${y2}`
    : `M ${x1} ${y1} L ${x1} ${y2 - rise} L ${x2} ${y2}`;
}

function Station({ theme, node, merge, compact }: { theme: Theme; node: { x: number; y: number }; merge: boolean; compact: boolean }) {
  const { x, y } = node;
  if (theme === "blueprint") {
    const r = compact ? 4 : 5;
    return (
      <>
        <path d={`M ${x - r - 4} ${y} H ${x + r + 4} M ${x} ${y - r - 4} V ${y + r + 4}`} className="station-cross" />
        <circle cx={x} cy={y} r={r} className="station-core" />
        {merge && <circle cx={x} cy={y} r={r + 3.5} className="station-outer" />}
      </>
    );
  }
  if (theme === "logbook") {
    const r = compact ? 3.5 : 4.25;
    return merge ? (
      <circle cx={x} cy={y} r={r + 1.5} className="station-core open" />
    ) : (
      <circle cx={x} cy={y} r={r} className="station-core" />
    );
  }
  const r = compact ? 5 : 6.5;
  return merge ? (
    <circle cx={x} cy={y} r={r + 2} className="station-core interchange" />
  ) : (
    <circle cx={x} cy={y} r={r} className="station-core" />
  );
}

function RefBadge({ gitRef }: { gitRef: GitRef }) {
  if (gitRef.kind === "head") return null;
  const Icon = gitRef.kind === "tag" ? Tag : gitRef.kind === "remote" ? Cloud : GitBranch;
  const kindLabel = gitRef.kind === "tag" ? "Milestone (tag)" : gitRef.kind === "remote" ? "Online copy (remote branch)" : "Line of work (branch)";
  return (
    <span className={`ref-badge ref-${gitRef.kind}`} title={`${kindLabel}: ${gitRef.name}`}>
      <Icon size={11} aria-hidden="true" />
      <span>{gitRef.name}</span>
    </span>
  );
}

export function RailMap({
  theme,
  repoKey,
  diagram,
  density,
  onDensityChange,
  selectedHash,
  onSelect,
  headHash,
  matchedHashes,
  compareHighlight,
  compareMergeBase,
  tracedLane,
  onClearTrace,
  dirtyCount,
  onOpenChanges,
  truncated,
  loadingMore,
  onLoadMore,
  canLoadMore,
  pendingSelected,
  onFindHead
}: RailMapProps) {
  const compact = density === "compact";
  const metrics = compact ? compactMetrics : roomyMetrics;
  const { rowHeight } = diagram;

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [viewportHeight, setViewportHeight] = useState(0);
  const [scrollTop, setScrollTop] = useState(0);

  const count = diagram.nodes.length;
  const nodeByHash = useMemo(() => new Map(diagram.nodes.map((node) => [node.hash, node])), [diagram.nodes]);

  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const update = () => setViewportHeight(element.clientHeight);
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [count === 0]);

  // Every save point reachable from the tip of the line being followed.
  const tracedHashes = useMemo(() => {
    if (!tracedLane) return null;
    const tip = diagram.nodes.find((node) => node.refs.some((ref) => ref.kind === "local" && ref.name === tracedLane))?.hash;
    if (!tip) return null;
    const visited = new Set<string>();
    const stack = [tip];
    while (stack.length > 0) {
      const current = stack.pop()!;
      if (visited.has(current)) continue;
      visited.add(current);
      for (const parent of nodeByHash.get(current)?.parents ?? []) {
        if (nodeByHash.has(parent)) stack.push(parent);
      }
    }
    return visited;
  }, [tracedLane, diagram.nodes, nodeByHash]);

  function scrollToNode(node: { y: number }, force = false) {
    const element = scrollRef.current;
    if (!element?.clientHeight || !element.scrollTo) return;
    const y = node.y + (element.querySelector<HTMLElement>(".map-canvas")?.offsetTop ?? 0);
    const top = element.scrollTop;
    const bottom = top + element.clientHeight;
    const margin = rowHeight * 1.5;
    if (force || y - margin < top || y + margin > bottom) {
      const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      element.scrollTo({ top: Math.max(0, y - element.clientHeight / 2), behavior: reduce ? "auto" : "smooth" });
    }
  }

  // Anchor the visible history when older rows are inserted above it. A new search
  // result or an explicit selection takes precedence over the scroll anchor.
  const previous = useRef<{
    repoKey: string;
    diagram: GitDiagram;
    offset: number;
    selection: string | null;
    viewportHeight: number;
  } | null>(null);
  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const offset = element.querySelector<HTMLElement>(".map-canvas")?.offsetTop ?? 0;
    const selection = pendingSelected ? "edits" : selectedHash;
    const before = previous.current;
    previous.current = { repoKey, diagram, offset, selection, viewportHeight };
    if (!viewportHeight) return;
    const node = pendingSelected ? diagram.pending : selectedHash ? nodeByHash.get(selectedHash) : undefined;
    if (!before?.viewportHeight || before.repoKey !== repoKey) {
      if (node) element.scrollTop = Math.max(0, node.y + offset - element.clientHeight / 2);
    } else if (selection !== before.selection || rowHeight !== before.diagram.rowHeight) {
      if (node) scrollToNode(node);
    } else if (count > before.diagram.nodes.length) {
      const old = before.diagram.nodes.find((item) => item.y + before.offset >= element.scrollTop);
      const anchor = old && nodeByHash.get(old.hash);
      if (anchor && old) element.scrollTop += anchor.y + offset - old.y - before.offset;
    } else if (before.viewportHeight > viewportHeight && node) {
      const y = node.y + offset;
      if (y >= element.scrollTop && y < element.scrollTop + before.viewportHeight) scrollToNode(node);
    }
    setScrollTop(element.scrollTop - offset);
  }, [selectedHash, pendingSelected, diagram, nodeByHash, viewportHeight, repoKey, count, rowHeight]);

  const { visibleNodes, visibleEdges } = useMemo(() => {
    if (viewportHeight === 0) return { visibleNodes: diagram.nodes.slice(0, 40), visibleEdges: diagram.edges.slice(0, 60) };
    const minY = scrollTop - VIRTUAL_BUFFER;
    const maxY = scrollTop + viewportHeight + VIRTUAL_BUFFER;
    return {
      visibleNodes: diagram.nodes.filter((node) => node.y >= minY && node.y <= maxY),
      visibleEdges: diagram.edges.filter((edge) => edge.toY >= minY && edge.fromY <= maxY)
    };
  }, [diagram.nodes, diagram.edges, viewportHeight, scrollTop]);

  const focusActive = matchedHashes !== null || compareHighlight !== null || tracedHashes !== null;
  const inFocus = (hash: string): boolean => {
    if (matchedHashes !== null) return matchedHashes.has(hash);
    if (compareHighlight !== null) {
      return compareHighlight.ahead.has(hash) || compareHighlight.behind.has(hash) || compareMergeBase === hash;
    }
    if (tracedHashes !== null) return tracedHashes.has(hash);
    return true;
  };

  const headNode = headHash ? nodeByHash.get(headHash) : undefined;

  if (!count) {
    return (
      <section className="map-panel map-first" aria-label="History map">
        <header className="map-toolbar"><h2 className="map-title">History map</h2></header>
        <div className="first-save">
          <h3>No save points yet</h3>
          <p>{dirtyCount ? "Choose the files for your first save." : "Add a file to this folder to start your project’s history."}</p>
          {dirtyCount > 0 && (
            <button type="button" className={`first-stop is-pending ${pendingSelected ? "is-selected" : ""}`}
              aria-current={pendingSelected ? "true" : undefined} onClick={onOpenChanges}>
              <i aria-hidden="true" />
              <span>Unsaved edits</span>
              {plural(dirtyCount, "file")}
              <ArrowRight size={16} />
            </button>
          )}
        </div>
      </section>
    );
  }

  return (
    <section className={`map-panel density-${density}`} aria-label="History map">
      <header className="map-toolbar">
        <div className="map-toolbar-lead">
          <h2 className="map-title">History map</h2>
          <span className="map-count" title="Oldest at the top, newest at the bottom">
            {plural(count, "save point")}
            {truncated ? " loaded" : ""}
          </span>

          {tracedLane && (
            <button type="button" className="chip-btn" onClick={onClearTrace} title="Stop following this line">
              <span>Following: {tracedLane}</span>
              <X size={12} aria-hidden="true" />
            </button>
          )}
        </div>
        <div className="map-toolbar-tools">
          {headNode && (
            <button
              type="button"
              className="btn small"
              onClick={() => {
                onFindHead();
                scrollToNode(headNode, true);
              }}
              title="Return to your current save point (HEAD)"
            >
              <LocateFixed size={13} aria-hidden="true" />
              <span>Find me</span>
            </button>
          )}
          <div className="segmented" role="group" aria-label="Row spacing">
            <button type="button" className={density === "roomy" ? "active" : ""} aria-pressed={density === "roomy"} onClick={() => onDensityChange("roomy")}>
              Roomy
            </button>
            <button type="button" className={compact ? "active" : ""} aria-pressed={compact} onClick={() => onDensityChange("compact")} title="Compact rows (press d)">
              Compact
            </button>
          </div>
        </div>
      </header>

      <div className="map-scroll" ref={scrollRef} aria-label="Save points" role="region"
        tabIndex={pendingSelected || visibleNodes.some((node) => node.hash === selectedHash) ? -1 : 0}
        onScroll={(event) => setScrollTop(event.currentTarget.scrollTop - (previous.current?.offset ?? 0))}>
        {truncated && (
          <div className="map-more">
            {canLoadMore ? (
              <button type="button" className="btn" onClick={onLoadMore} disabled={loadingMore}>
                {loadingMore ? <Loader2 size={14} className="spin" /> : <ChevronUp size={14} />}
                <span>{loadingMore ? "Loading older save points…" : "Load older save points"}</span>
              </button>
            ) : <span>Reached the limit of 5,000 loaded save points.</span>}
          </div>
        )}
        <div className="map-canvas" style={{ height: diagram.height, minWidth: diagram.railWidth + 190, "--rail": `${diagram.railWidth}px` } as React.CSSProperties}>
          {diagram.dayMarkers.map((marker) => (
            <div
              key={marker.key}
              className="map-day"
              style={{ top: marker.y, height: metrics.dayHeaderHeight, paddingLeft: diagram.railWidth }}
            >
              <span>{marker.label}</span>
            </div>
          ))}

          {visibleNodes.map((node) => {
            const selected = node.hash === selectedHash;
            const isHead = node.hash === headHash;
            const isMerge = node.parents.length > 1;
            const isMatch = matchedHashes?.has(node.hash) ?? false;
            const ahead = compareHighlight?.ahead.has(node.hash) ?? false;
            const behind = compareHighlight?.behind.has(node.hash) ?? false;
            const isSplit = compareHighlight !== null && compareMergeBase === node.hash;
            const dim = focusActive && !inFocus(node.hash) && !selected && node.hash !== headHash;
            const refs = sortRefsForDisplay(node.refs).filter((ref) =>
              ref.kind !== "head" && !(ref.kind === "local" && ref.name === node.laneName));
            const labels = refs.map((ref) => ref.name).join(", ");

            const className = [
              "map-row",
              selected ? "is-selected" : "",
              isHead ? "is-head" : "",
              isMatch ? "is-match" : "",
              ahead ? "is-ahead" : "",
              behind ? "is-behind" : "",
              isSplit ? "is-split" : "",
              dim ? "is-dim" : ""
            ]
              .filter(Boolean)
              .join(" ");

            return (
              <button
                key={node.hash}
                type="button"
                className={className}
                data-hash={node.hash}
                title={labels ? `${node.subject} · ${labels}` : node.subject}
                aria-current={selected ? "true" : undefined}
                tabIndex={selected ? 0 : -1}
                style={{ top: node.y - rowHeight / 2, height: rowHeight, paddingLeft: diagram.railWidth }}
                onClick={() => onSelect(node.hash)}
              >
                <span className="row-main">
                  <span className="row-subject">{node.subject || "(no description)"}</span>
                  {isHead && <span className="here-flag">You are here</span>}
                  {compact && !isHead && <span className="row-hash">{node.shortHash}</span>}
                </span>
                {!compact && (
                  <span className="row-meta">
                    <i className={`lane-dot lane-c${node.colorIndex}`} aria-hidden="true" />
                    <span className="row-lane">{node.laneName}</span>
                    {refs.length === 1 ? <RefBadge gitRef={refs[0]} /> : refs.length > 1 ? (
                      <span className="ref-badge" title={labels} aria-label={labels}>+{refs.length}</span>
                    ) : null}
                    {isMerge && <span className="row-tag">merge</span>}
                    {ahead && <span className="row-tag ahead">new</span>}
                    {behind && <span className="row-tag behind">missing</span>}
                    {isSplit && <span className="row-tag split">split point</span>}
                    <span aria-hidden="true">·</span>
                    <span className="row-author">{node.authorName.split(" ")[0] || "Unknown"}</span>
                    <span aria-hidden="true">·</span>
                    <span className="row-time">{relativeTime(node.date)}</span>
                    <span className="row-hash">{node.shortHash}</span>
                  </span>
                )}
              </button>
            );
          })}

          {diagram.pending && (
            <button
              type="button"
              className={`map-row is-pending ${pendingSelected ? "is-selected" : ""}`}
              aria-current={pendingSelected ? "true" : undefined}
              tabIndex={pendingSelected ? 0 : -1}
              style={{ top: diagram.pending.y - rowHeight / 2, height: rowHeight, paddingLeft: diagram.railWidth }}
              onClick={onOpenChanges}
              aria-label={`Unsaved edits: ${plural(dirtyCount, "file")} changed. Review them`}
            >
              <span className="row-main">
                <span className="row-subject">Unsaved edits</span>
                <ArrowRight className="pending-arrow" size={15} aria-hidden="true" />
              </span>
              {!compact && (
                <span className="row-meta">
                  {plural(dirtyCount, "file")} changed · Review edits
                </span>
              )}
            </button>
          )}

          <svg className="map-svg" width="100%" height={diagram.height} aria-hidden="true">
            {visibleEdges.map((edge) => {
              const dim = focusActive && !(inFocus(edge.from) && inFocus(edge.to));
              return (
                <path
                  key={`${edge.from}-${edge.to}`}
                  d={trackPath(theme, { x1: edge.fromX, y1: edge.fromY, x2: edge.toX, y2: edge.toY, bend: edge.bend }, rowHeight)}
                  className={`track lane-s${edge.colorIndex} ${edge.secondary ? "joining" : ""} ${dim ? "is-dim" : ""}`}
                />
              );
            })}

            {diagram.pending && (
              <path
                d={trackPath(
                  theme,
                  {
                    x1: diagram.pending.fromX,
                    y1: diagram.pending.fromY,
                    x2: diagram.pending.x,
                    y2: diagram.pending.y,
                    bend: diagram.pending.x === diagram.pending.fromX ? "none" : "start"
                  },
                  rowHeight
                )}
                className={`track pending lane-s${diagram.pending.colorIndex}`}
              />
            )}

            {visibleNodes.map((node) => {
              const selected = node.hash === selectedHash;
              const dim = focusActive && !inFocus(node.hash) && !selected && node.hash !== headHash;
              return (
                <g
                  key={node.hash}
                  className={`station lane-s${node.colorIndex} ${selected ? "is-selected" : ""} ${node.hash === headHash ? "is-head" : ""} ${dim ? "is-dim" : ""}`}
                >
                  <line x1={node.x + 12} y1={node.y} x2={diagram.railWidth - 8} y2={node.y} className="leader" />
                  {node.hash === headHash && <circle cx={node.x} cy={node.y} r={compact ? 10 : 13} className="here-ring" />}
                  {selected && <circle cx={node.x} cy={node.y} r={compact ? 9 : 11.5} className="select-ring" />}
                  <Station theme={theme} node={node} merge={node.parents.length > 1} compact={compact} />
                </g>
              );
            })}

            {diagram.pending && (
              <g className={`station is-pending lane-s${diagram.pending.colorIndex}`}>
                <line x1={diagram.pending.x + 12} y1={diagram.pending.y} x2={diagram.railWidth - 8} y2={diagram.pending.y} className="leader" />
                {pendingSelected && <circle cx={diagram.pending.x} cy={diagram.pending.y} r={compact ? 9 : 11.5} className="select-ring" />}
                <circle cx={diagram.pending.x} cy={diagram.pending.y} r={compact ? 5 : 6.5} className="station-core" />
              </g>
            )}
          </svg>
        </div>
      </div>

      <footer className="map-legend" role="region" aria-label="Map legend">
        <span className="legend-item">
          <svg width="30" height="14" aria-hidden="true">
            <line x1="0" y1="7" x2="30" y2="7" className="track lane-s0" />
            <circle cx="15" cy="7" r="4.5" className="legend-station lane-s0" />
          </svg>
          Save point
        </span>
        <span className="legend-item">
          <svg width="30" height="14" aria-hidden="true">
            <path d="M 0 3 L 12 3 L 20 11 L 30 11" className="track lane-s2" />
          </svg>
          Split or join
        </span>
        <span className="legend-item">
          <svg width="30" height="14" aria-hidden="true">
            <line x1="0" y1="7" x2="30" y2="7" className="track pending lane-s0" />
          </svg>
          Unsaved edits
        </span>
        <span className="legend-item">
          <span className="here-flag">You are here</span>
          Current save point
        </span>
      </footer>
    </section>
  );
}
