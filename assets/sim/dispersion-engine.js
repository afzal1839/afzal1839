// Dispersion of mobile agents on a graph: graph generators, algorithms, simulation.
// Time is measured in abstract units: crossing an edge of weight w takes w units
// (1 unit when the graph is unweighted). The view decides how fast a unit plays.

export function rng(seed) {
  let s = seed >>> 0;
  return function () {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const FAMILIES = {
  random: "Random planar",
  grid: "Grid",
  tree: "Tree",
  ring: "Ring",
  lollipop: "Lollipop (clique + path)",
};

export const WEIGHTS = { none: "Unweighted", random: "Random weights 1–9", euclidean: "Euclidean lengths" };

export const ALGORITHMS = {
  dfs: "DFS-based dispersion (local)",
  greedy: "Nearest empty node (global baseline)",
};

// ---------------------------------------------------------------- graphs
// Node coordinates live in [0,1] x [0,1]; the view stretches them to the canvas.

function finish(nodes, pairs, weights, rnd) {
  const edges = [];
  const seen = new Set();
  for (const [a, b] of pairs) {
    const k = a < b ? `${a}-${b}` : `${b}-${a}`;
    if (a === b || seen.has(k)) continue;
    seen.add(k);
    let w = 1;
    if (weights === "random") w = 1 + Math.floor(rnd() * 9);
    if (weights === "euclidean") {
      const dx = (nodes[a].x - nodes[b].x) * 1.5, dy = nodes[a].y - nodes[b].y;
      w = Math.max(1, Math.round(Math.hypot(dx, dy) * 9));
    }
    edges.push({ a, b, w });
  }
  const adj = nodes.map(() => []);
  edges.forEach((e, i) => { adj[e.a].push({ to: e.b, edge: i }); adj[e.b].push({ to: e.a, edge: i }); });
  // port numbers: clockwise from east, as an agent would see them
  adj.forEach((list, v) => {
    list.sort((p, q) =>
      Math.atan2(nodes[p.to].y - nodes[v].y, nodes[p.to].x - nodes[v].x) -
      Math.atan2(nodes[q.to].y - nodes[v].y, nodes[q.to].x - nodes[v].x));
    list.forEach((p, i) => { p.port = i; });
  });
  return { nodes, edges, adj, weighted: weights !== "none" };
}

function randomPlanar(n, rnd) {
  const COLS = Math.max(3, Math.ceil(Math.sqrt(n * 1.7 * 1.5)));
  const ROWS = Math.max(2, Math.ceil((n * 1.7) / COLS));
  const key = (c, r) => r * COLS + c;
  const chosen = new Map();
  const start = key(Math.floor(COLS / 2), Math.floor(ROWS / 2));
  chosen.set(start, -1);
  const frontier = [start];
  while (chosen.size < n && frontier.length) {
    const from = frontier[Math.floor(rnd() * frontier.length)];
    const c = from % COLS, r = Math.floor(from / COLS);
    const nb = [[c + 1, r], [c - 1, r], [c, r + 1], [c, r - 1]]
      .filter(([x, y]) => x >= 0 && y >= 0 && x < COLS && y < ROWS && !chosen.has(key(x, y)));
    if (!nb.length) { frontier.splice(frontier.indexOf(from), 1); continue; }
    const [x, y] = nb[Math.floor(rnd() * nb.length)];
    chosen.set(key(x, y), from);
    frontier.push(key(x, y));
  }
  const cells = [...chosen.keys()];
  const idx = new Map(cells.map((c, i) => [c, i]));
  const nodes = cells.map((cell) => ({
    x: ((cell % COLS) + 0.5 + (rnd() - 0.5) * 0.42) / COLS,
    y: (Math.floor(cell / COLS) + 0.5 + (rnd() - 0.5) * 0.42) / ROWS,
  }));
  const pairs = [];
  for (const [cell, parent] of chosen) if (parent >= 0) pairs.push([idx.get(cell), idx.get(parent)]);
  for (const cell of cells) {
    const c = cell % COLS, r = Math.floor(cell / COLS);
    const right = key(c + 1, r), down = key(c, r + 1);
    if (c + 1 < COLS && chosen.has(right) && rnd() < 0.5) pairs.push([idx.get(cell), idx.get(right)]);
    if (r + 1 < ROWS && chosen.has(down) && rnd() < 0.5) pairs.push([idx.get(cell), idx.get(down)]);
    const [dc, ok] = rnd() < 0.5 ? [1, c + 1 < COLS] : [-1, c - 1 >= 0];
    const diag = key(c + dc, r + 1);
    if (ok && r + 1 < ROWS && chosen.has(diag) && rnd() < 0.15) pairs.push([idx.get(cell), idx.get(diag)]);
  }
  return { nodes, pairs };
}

function grid(n) {
  const cols = Math.max(2, Math.ceil(Math.sqrt(n * 1.5)));
  const rows = Math.ceil(n / cols);
  const nodes = [], pairs = [];
  for (let i = 0; i < n; i++) {
    const c = i % cols, r = Math.floor(i / cols);
    nodes.push({ x: (c + 0.5) / cols, y: (r + 0.5) / rows });
    if (c > 0) pairs.push([i, i - 1]);
    if (r > 0) pairs.push([i, i - cols]);
  }
  return { nodes, pairs };
}

function tree(n, rnd) {
  const parent = [-1];
  for (let i = 1; i < n; i++) parent.push(Math.floor(rnd() * Math.min(i, Math.max(2, Math.ceil(i * 0.6)))));
  const kids = Array.from({ length: n }, () => []);
  parent.forEach((p, i) => { if (p >= 0) kids[p].push(i); });
  const depth = new Array(n).fill(0);
  let maxD = 0;
  const order = [0];
  for (let i = 0; i < order.length; i++) for (const k of kids[order[i]]) { depth[k] = depth[order[i]] + 1; maxD = Math.max(maxD, depth[k]); order.push(k); }
  const leaves = new Array(n).fill(0);
  for (let i = order.length - 1; i >= 0; i--) { const v = order[i]; leaves[v] = kids[v].length ? kids[v].reduce((s, k) => s + leaves[k], 0) : 1; }
  const x = new Array(n);
  (function place(v, lo) {
    x[v] = lo + leaves[v] / 2;
    let at = lo;
    for (const k of kids[v]) { place(k, at); at += leaves[k]; }
  })(0, 0);
  const nodes = x.map((xv, i) => ({ x: xv / leaves[0], y: (depth[i] + 0.5) / (maxD + 1) }));
  return { nodes, pairs: parent.map((p, i) => [i, p]).filter(([, p]) => p >= 0) };
}

function ring(n) {
  const nodes = [], pairs = [];
  for (let i = 0; i < n; i++) {
    const t = (2 * Math.PI * i) / n - Math.PI / 2;
    nodes.push({ x: 0.5 + 0.42 * Math.cos(t), y: 0.5 + 0.42 * Math.sin(t) });
    pairs.push([i, (i + 1) % n]);
  }
  return { nodes, pairs };
}

function lollipop(n) {
  const m = Math.max(3, Math.ceil(n / 3));
  const nodes = [], pairs = [];
  for (let i = 0; i < m; i++) {
    const t = (2 * Math.PI * i) / m;
    nodes.push({ x: 0.2 + 0.16 * Math.cos(t), y: 0.5 + 0.36 * Math.sin(t) });
    for (let j = 0; j < i; j++) pairs.push([i, j]);
  }
  const rest = n - m;
  for (let i = 0; i < rest; i++) {
    nodes.push({ x: 0.4 + (0.56 * (i + 1)) / rest, y: 0.5 + (i % 2 ? 0.06 : -0.06) });
    pairs.push([m + i, i === 0 ? 0 : m + i - 1]);
  }
  return { nodes, pairs };
}

export function makeGraph({ family = "random", n = 15, weights = "none", seed = 1 } = {}) {
  const rnd = rng(seed);
  n = Math.max(3, Math.round(n));
  const build = { random: randomPlanar, grid, tree, ring, lollipop }[family] || randomPlanar;
  const { nodes, pairs } = build(n, rnd);
  return finish(nodes, pairs, weights, rnd);
}

// ---------------------------------------------------------------- simulation

function spreadSources(graph, k, rnd) {
  const n = graph.nodes.length;
  const picks = [Math.floor(rnd() * n)];
  while (picks.length < k) {
    let best = -1, bestD = -1;
    for (let v = 0; v < n; v++) {
      if (picks.includes(v)) continue;
      const d = Math.min(...picks.map((p) => Math.hypot(graph.nodes[p].x - graph.nodes[v].x, graph.nodes[p].y - graph.nodes[v].y)));
      if (d > bestD) { bestD = d; best = v; }
    }
    picks.push(best);
  }
  return picks;
}

function shortestPaths(graph, src) {
  const n = graph.nodes.length;
  const dist = new Array(n).fill(Infinity), prev = new Array(n).fill(-1), done = new Array(n).fill(false);
  dist[src] = 0;
  for (let it = 0; it < n; it++) {
    let u = -1;
    for (let v = 0; v < n; v++) if (!done[v] && (u < 0 || dist[v] < dist[u])) u = v;
    if (u < 0 || dist[u] === Infinity) break;
    done[u] = true;
    for (const p of graph.adj[u]) {
      const nd = dist[u] + graph.edges[p.edge].w;
      if (nd < dist[p.to] || (nd === dist[p.to] && u < prev[p.to])) { dist[p.to] = nd; prev[p.to] = u; }
    }
  }
  return { dist, prev };
}

export const SETTLE_TIME = 0.35;

export function makeSim(graph, { agents, sources = 1, algorithm = "dfs", seed = 1 } = {}) {
  const rnd = rng(seed * 7 + 3);
  const n = graph.nodes.length;
  const k = Math.max(1, Math.min(agents ?? n, n));
  const s = Math.max(1, Math.min(sources, k, n));
  const srcs = s === 1 ? [Math.floor(rnd() * n)] : spreadSources(graph, s, rnd);
  const sizes = srcs.map((_, i) => Math.floor(k / s) + (i < k % s ? 1 : 0));
  const sim = {
    graph, algorithm, k, n, sources: srcs,
    occupant: new Array(n).fill(null),       // {id, g}
    treeEdges: new Map(),                    // edge -> group index
    movers: [],
    time: 0, moves: 0, distance: 0, settled: 0, events: 0,
    agentDist: new Array(k + 1).fill(0),
    finishedAt: null,
  };
  let id = 1;
  if (algorithm === "greedy") {
    // Centralised baseline: agents, in ID order, walk a shortest path to the
    // nearest node that no earlier agent has claimed.
    const claimed = new Set();
    srcs.forEach((src, g) => {
      const { dist, prev } = shortestPaths(graph, src);
      for (let a = 0; a < sizes[g]; a++) {
        let target = -1;
        for (let v = 0; v < n; v++) if (!claimed.has(v) && (target < 0 || dist[v] < dist[target] || (dist[v] === dist[target] && v < target))) target = v;
        claimed.add(target);
        const path = [];
        for (let v = target; v !== -1; v = prev[v]) path.unshift(v);
        sim.movers.push({ kind: "walker", g, src, node: src, agents: [id++], path, step: 0, target, move: null, wait: 0, done: false, started: false });
      }
    });
  } else {
    srcs.forEach((src, g) => {
      sim.movers.push({
        kind: "dfs", g, src, node: src,
        agents: Array.from({ length: sizes[g] }, () => id++),
        stack: [], visited: new Set(), move: null, wait: 0, done: false, started: false,
      });
    });
  }
  return sim;
}

function settleAt(sim, m, v) {
  if (!sim.occupant[v] && m.agents.length) {
    const a = m.agents.shift();
    sim.occupant[v] = { id: a, g: m.g };
    sim.settled++;
    m.wait = SETTLE_TIME;
  }
  if (!m.agents.length) m.done = true;
}

function arrive(sim, m, v, forward) {
  sim.events++;
  m.node = v;
  if (m.kind === "dfs") {
    if (forward) { m.stack.push(v); m.visited.add(v); }
    settleAt(sim, m, v);
  } else if (v === m.target) {
    settleAt(sim, m, v);
  }
}

function startMove(sim, m, to, edge, forward) {
  const w = sim.graph.edges[edge].w;
  m.move = { from: m.node, to, edge, forward, t: 0, dur: w };
  sim.moves++;
  sim.distance += w * m.agents.length;
  m.agents.forEach((a) => { sim.agentDist[a] += w; });
  if (forward) sim.treeEdges.set(edge, m.g);
}

function plan(sim, m) {
  if (m.done) return;
  const v = m.node;
  if (m.kind === "walker") {
    if (m.step + 1 >= m.path.length) { m.done = true; return; }
    const to = m.path[++m.step];
    startMove(sim, m, to, sim.graph.adj[v].find((p) => p.to === to).edge, true);
    return;
  }
  const port = sim.graph.adj[v].find((p) => !m.visited.has(p.to));   // smallest unexplored port
  if (port) { startMove(sim, m, port.to, port.edge, true); return; }
  m.stack.pop();                                                      // backtrack along the DFS tree
  if (!m.stack.length) { m.done = true; return; }
  const to = m.stack[m.stack.length - 1];
  startMove(sim, m, to, sim.graph.adj[v].find((p) => p.to === to).edge, false);
}

export function step(sim, dt) {
  sim.time += dt;
  for (const m of sim.movers) {
    if (m.done) continue;
    if (!m.started) { m.started = true; arrive(sim, m, m.src, true); }
    let budget = dt;
    while (budget > 1e-9 && !m.done) {
      if (m.wait > 0) { const u = Math.min(m.wait, budget); m.wait -= u; budget -= u; continue; }
      if (!m.move) { plan(sim, m); if (!m.move) break; }
      const mv = m.move;
      const u = Math.min(mv.dur - mv.t, budget);
      mv.t += u; budget -= u;
      if (mv.t >= mv.dur - 1e-9) { m.move = null; arrive(sim, m, mv.to, mv.forward); }
    }
  }
  if (sim.finishedAt === null && sim.movers.every((m) => m.done)) sim.finishedAt = sim.time;
}

// Advance until the next arrival or settlement (for the Step button).
export function stepEvent(sim) {
  const target = sim.events + 1;
  let guard = 0;
  while (sim.finishedAt === null && sim.events < target && guard++ < 10000) step(sim, 0.02);
}

export function runToEnd(sim) {
  let guard = 0;
  while (sim.finishedAt === null && guard++ < 200000) step(sim, 0.1);
}

export function metrics(sim) {
  return {
    settled: sim.settled,
    agents: sim.k,
    nodes: sim.n,
    time: sim.finishedAt ?? sim.time,
    moves: sim.moves,
    distance: sim.distance,
    maxDistance: Math.max(0, ...sim.agentDist),
    done: sim.finishedAt !== null,
  };
}
