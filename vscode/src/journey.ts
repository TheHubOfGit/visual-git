import type { GitCommit } from "../../src/lib/types";

// Describe only ancestry visible in the loaded history. Git does not store a branch creation date.
export function journey(commits: GitCommit[], base: string, tip: string) {
  const byId = new Map(commits.map(c=>[c.hash,c]));
  function ancestors(id: string) {
    const seen = new Set<string>(), stack = [id];
    while (stack.length) {
      const next = stack.pop()!;
      const c = byId.get(next);
      if (!c || seen.has(next)) continue;
      seen.add(next);
      stack.push(...c.parents);
    }
    return seen;
  }
  const left = ancestors(base), right = ancestors(tip);
  const join = commits.find(c=>left.has(c.hash)&&c.parents.slice(1).some(p=>right.has(p)) && !right.has(c.hash));
  const beforeJoin = join ? ancestors(join.parents[0]) : left;
  const split = [...commits].reverse().find(c=>beforeJoin.has(c.hash)&&right.has(c.hash));
  const ahead = new Set([...right].filter(id=>!left.has(id)));
  const behind = new Set([...left].filter(id=>!right.has(id)));
  return {split,join,ahead,behind};
}
