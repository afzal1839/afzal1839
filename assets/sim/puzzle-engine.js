// "You are the agents": the dispersion puzzle. One group of k agents starts at a node of a weighted
// graph. Entering an empty node settles one agent there; crossing an edge of length w with g agents
// still in the group costs w * g. Total cost = total distance walked by all agents.
import { makeGraph, rng } from "./dispersion-engine.js";

export const LEVELS = {
  small: { name: "Small", n: 8, k: 6 },
  medium: { name: "Medium", n: 12, k: 8 },
  large: { name: "Large", n: 15, k: 10 },
};

export const edgeBetween = (graph, a, b) => graph.adj[a].find((p) => p.to === b)?.edge;

// ---------------------------------------------------------------- one run
export function newRun(puzzle) {
  const run = { puzzle, at: puzzle.source, walk: [puzzle.source], settled: [], group: puzzle.k, cost: 0, moves: 0 };
  settle(run);
  return run;
}

function settle(run) {
  if (run.group && !run.settled.includes(run.at)) { run.settled.push(run.at); run.group--; }
}

export const isDone = (run) => run.group === 0;

export function move(run, to) {
  const e = edgeBetween(run.puzzle.graph, run.at, to);
  if (e === undefined || isDone(run)) return false;
  run.cost += run.puzzle.graph.edges[e].w * run.group;
  run.moves++;
  run.at = to;
  run.walk.push(to);
  settle(run);
  return true;
}

// Edges that leave the explored part: what the agents can see but have not crossed.
export function openPorts(run, v) {
  return run.puzzle.graph.adj[v].filter((p) => !run.settled.includes(p.to));
}

// Distances from the group over explored nodes only (the part of the map the agents have built).
export function knownPaths(run) {
  return dijkstra(run.puzzle.graph, run.at, new Set(run.settled));
}

function dijkstra(graph, src, allowed) {
  const n = graph.nodes.length;
  const dist = new Array(n).fill(Infinity), prev = new Array(n).fill(-1), done = new Array(n).fill(false);
  dist[src] = 0;
  for (;;) {
    let u = -1;
    for (let v = 0; v < n; v++) if (!done[v] && dist[v] < Infinity && (u < 0 || dist[v] < dist[u])) u = v;
    if (u < 0) return { dist, prev };
    done[u] = true;
    for (const p of graph.adj[u]) {
      if (allowed && !allowed.has(p.to)) continue;
      const d = dist[u] + graph.edges[p.edge].w;
      if (d < dist[p.to]) { dist[p.to] = d; prev[p.to] = u; }
    }
  }
}

export function pathTo(paths, v) {
  const path = [];
  for (let u = v; u !== -1; u = paths.prev[u]) path.unshift(u);
  return path.slice(1);
}

// ---------------------------------------------------------------- two rules that use only the local view

// Depth-first: take the smallest unexplored port; when there is none, step back.
export function runDFS(puzzle) {
  const run = newRun(puzzle), stack = [puzzle.source];
  while (!isDone(run)) {
    const port = openPorts(run, run.at)[0];
    if (port) { move(run, port.to); stack.push(port.to); } else { stack.pop(); move(run, stack[stack.length - 1]); }
  }
  return run;
}

// Nearest first: go to the unexplored edge whose far end is closest, walking back if needed.
export function runNearest(puzzle) {
  const run = newRun(puzzle);
  while (!isDone(run)) {
    const paths = knownPaths(run);
    let best = null;
    for (const v of run.settled) for (const p of openPorts(run, v)) {
      const d = paths.dist[v] + puzzle.graph.edges[p.edge].w;
      if (!best || d < best.d) best = { d, v, to: p.to };
    }
    for (const v of pathTo(paths, best.v)) move(run, v);
    move(run, best.to);
  }
  return run;
}

// ---------------------------------------------------------------- the best route with the full map
// The cost of a group walk is the sum, over the agents, of the distance walked when each one settles:
// the minimum latency problem. Solved exactly by dynamic programming over (settled set, position).
export function runBest(puzzle) {
  const { graph, source, k } = puzzle;
  const n = graph.nodes.length;
  const all = graph.nodes.map((_, v) => dijkstra(graph, v));
  const size = 1 << n;
  const cost = new Float64Array(size * n).fill(Infinity);
  const from = new Int8Array(size * n).fill(-1);
  const count = new Uint8Array(size);
  for (let m = 1; m < size; m++) count[m] = count[m >> 1] + (m & 1);
  cost[(1 << source) * n + source] = 0;
  let end = -1;
  for (let m = 1; m < size; m++) {
    if (!(m & (1 << source)) || count[m] > k) continue;
    for (let v = 0; v < n; v++) {
      const c = cost[m * n + v];
      if (c === Infinity) continue;
      if (count[m] === k) { if (end < 0 || c < cost[end]) end = m * n + v; continue; }
      for (let u = 0; u < n; u++) {
        if (m & (1 << u)) continue;
        const to = (m | (1 << u)) * n + u, d = c + all[v].dist[u] * (k - count[m]);
        if (d < cost[to]) { cost[to] = d; from[to] = v; }
      }
    }
  }
  const order = [];
  for (let s = end; s >= 0;) {
    const v = s % n, m = (s - v) / n;
    order.unshift(v);
    s = from[s] < 0 ? -1 : (m ^ (1 << v)) * n + from[s];
  }
  const run = newRun(puzzle);
  for (let i = 1; i < order.length && !isDone(run); i++) for (const v of pathTo(all[order[i - 1]], order[i])) move(run, v);
  return run;
}

// With the full map and agents free to split up, each takes a shortest path to one of the k nearest nodes.
export function splitCost(puzzle) {
  return dijkstra(puzzle.graph, puzzle.source).dist.sort((a, b) => a - b).slice(0, puzzle.k).reduce((s, d) => s + d, 0);
}

// ---------------------------------------------------------------- puzzles
// The same seed gives everyone the same puzzle. Graphs on which a simple rule is already optimal are skipped.
export function makePuzzle(seed, level = "medium") {
  const { n, k } = LEVELS[level];
  for (let i = 0; ; i++) {
    const s = (Math.imul(seed, 2654435761) + i * 7919) >>> 0;
    const graph = makeGraph({ family: "random", n, weights: "random", seed: s });
    const puzzle = { seed, level, graph, k, source: Math.floor(rng(s ^ 0x5bd1e995)() * n) };
    puzzle.dfs = runDFS(puzzle);
    puzzle.nearest = runNearest(puzzle);
    puzzle.best = runBest(puzzle);
    puzzle.split = splitCost(puzzle);
    if (i >= 40 || Math.min(puzzle.dfs.cost, puzzle.nearest.cost) > puzzle.best.cost) return puzzle;
  }
}
