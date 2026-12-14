// Rooted dispersion with faulty agents (crash faults or Byzantine agents).
//
// A teaching model, not a reproduction of one specific paper. Time runs in
// synchronous rounds; in each round the travelling group crosses one edge.
// All n agents start at the root and run a depth-first traversal: at every
// empty node the smallest live ID settles.
//
// Two ways to keep the traversal's state:
//  - "trusting" (settler memory): the group carries almost nothing; the agent
//    settled at a node remembers its parent and the next port to try. Any agent
//    found at a node means "already visited".
//  - "verifying" (self-reliant): every agent of the group carries the traversal
//    state itself, and a node counts as visited only if it holds an agent that
//    this group settled (IDs cannot be forged: weak Byzantine model).
//
// Faults:
//  - crash: f agents stop for good at a random round (moving or settled). A
//    crashed agent stays visible with its ID, but its memory can no longer be read.
//  - byzantine: f agents leave at round 0 and run ahead to squat on empty nodes,
//    pretending to be settled; once the group has turned back, they move on.
import { rng } from "./dispersion-engine.js";

export const FAULTS = { crash: "Crash faults", byzantine: "Byzantine agents" };
export const FT_ALGS = {
  trusting: "Settler memory (trusts what it finds)",
  verifying: "Self-reliant (carries its own state)",
};

export function maxFaults(n) { return Math.max(1, Math.floor(n / 3)); }

function bfs(graph, src) {
  const n = graph.nodes.length;
  const dist = new Array(n).fill(Infinity), prev = new Array(n).fill(-1);
  dist[src] = 0;
  const q = [src];
  for (let i = 0; i < q.length; i++) {
    const u = q[i];
    for (const p of graph.adj[u]) if (dist[p.to] === Infinity) { dist[p.to] = dist[u] + 1; prev[p.to] = u; q.push(p.to); }
  }
  return { dist, prev };
}

const edgeOf = (graph, u, v) => graph.adj[u].find((p) => p.to === v).edge;

export function makeFaultSim(graph, { faults = "crash", f = 2, algorithm = "verifying", seed = 1 } = {}) {
  const rnd = rng(seed * 13 + 5);
  const n = graph.nodes.length;
  f = Math.max(0, Math.min(Math.round(f), maxFaults(n)));
  const root = Math.floor(rnd() * n);
  const ids = Array.from({ length: n }, (_, i) => i + 1);
  for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
  const faulty = new Set(ids.slice(0, f));
  const agents = Array.from({ length: n }, (_, i) => {
    const id = i + 1;
    const kind = !faulty.has(id) ? "honest" : faults === "crash" ? "crash" : "byz";
    return {
      id, kind, node: root,
      status: kind === "byz" ? "byz" : "group",
      crashAt: kind === "crash" ? 2 + Math.floor(rnd() * Math.max(4, n * 1.4)) : Infinity,
    };
  });
  const sim = {
    graph, n, f, faults, algorithm, root, rnd, agents,
    settler: new Array(n).fill(null),     // id of the agent the group settled there
    memory: new Array(n).fill(null),      // {parent, next}: in the settler (trusting) or in the group (verifying)
    blocked: new Set(),                   // nodes the trusting group turned away from without settling
    treeEdges: new Set(),
    bodies: [],                           // agents that crashed while travelling: {id, node}
    group: { node: root, members: agents.filter((a) => a.kind !== "byz").map((a) => a.id), move: null, arrival: { forward: true, from: null }, bounce: null, lost: false },
    byz: agents.filter((a) => a.kind === "byz").map((a) => ({ id: a.id, node: root, move: null, target: null })),
    round: 0, t: 0, moves: 0, status: null, reason: "",
  };
  boundary(sim);
  return sim;
}

function finish(sim, ok, reason) {
  sim.status = ok ? "dispersed" : "failed";
  sim.reason = reason;
  sim.group.move = null;
  sim.byz.forEach((b) => { b.move = null; });
}

const occupied = (sim, v) =>
  sim.settler[v] !== null || sim.bodies.some((b) => b.node === v) || sim.byz.some((b) => b.node === v);

function settle(sim, v, parent) {
  const G = sim.group;
  const id = G.members.shift();
  const a = sim.agents[id - 1];
  a.status = "settled"; a.node = v;
  sim.settler[v] = id;
  sim.memory[v] = { parent, next: 0 };
  sim.blocked.delete(v);
  if (parent !== null) sim.treeEdges.add(edgeOf(sim.graph, parent, v));
  if (!G.members.length) finish(sim, true, "every non-faulty agent has a node of its own");
}

function arrive(sim) {
  const G = sim.group, v = G.node, { forward, from } = G.arrival;
  G.arrival = null;
  if (!forward) return;
  if (from === null) { settle(sim, v, null); return; }
  const visited = sim.algorithm === "trusting" ? occupied(sim, v) : sim.settler[v] !== null;
  if (visited) {
    if (sim.settler[v] === null) sim.blocked.add(v);
    G.bounce = from;
    return;
  }
  settle(sim, v, from);
}

function moveGroup(sim, to, forward) {
  const G = sim.group;
  G.move = { from: G.node, to, forward };
  sim.moves++;
}

function decide(sim) {
  const G = sim.group, v = G.node;
  if (!G.members.length) { finish(sim, true, "every non-faulty agent has a node of its own"); return; }
  if (G.bounce !== null) { const to = G.bounce; G.bounce = null; moveGroup(sim, to, false); return; }
  if (sim.algorithm === "trusting") {
    const s = sim.settler[v];
    if (s === null || sim.agents[s - 1].status === "crashed") {
      G.lost = true;
      finish(sim, false, `the agent settled at this node crashed, so its memory is gone and the group cannot find its way back (${G.members.length} agent${G.members.length === 1 ? "" : "s"} stranded)`);
      return;
    }
  }
  const rec = sim.memory[v];
  const ports = sim.graph.adj[v];
  while (rec.next < ports.length) {
    const p = ports[rec.next++];
    if (p.to === rec.parent) continue;
    moveGroup(sim, p.to, true);
    return;
  }
  if (rec.parent === null) {
    finish(sim, false, `the traversal is over but ${G.members.length} agent${G.members.length === 1 ? "" : "s"} found no free node`);
    return;
  }
  moveGroup(sim, rec.parent, false);
}

function moveByzantine(sim, b) {
  const t = b.target;
  if (t === null || sim.settler[t] !== null || sim.blocked.has(t)) {
    // pick the nearest node that is still empty and not yet claimed by another Byzantine agent
    const { dist } = bfs(sim.graph, b.node);
    const taken = new Set(sim.byz.filter((o) => o !== b).map((o) => o.target));
    let best = null;
    for (let v = 0; v < sim.n; v++) {
      if (v === sim.root || sim.settler[v] !== null || sim.blocked.has(v) || taken.has(v) || dist[v] === Infinity) continue;
      if (best === null || dist[v] < dist[best] || (dist[v] === dist[best] && sim.rnd() < 0.5)) best = v;
    }
    b.target = best;
  }
  if (b.target === null || b.target === b.node) return;
  const { prev } = bfs(sim.graph, b.target);
  b.move = { from: b.node, to: prev[b.node] };
}

// One synchronous round boundary at time sim.round.
function boundary(sim) {
  const G = sim.group;
  if (G.move) { G.arrival = { forward: G.move.forward, from: G.move.from }; G.node = G.move.to; G.move = null; }
  for (const b of sim.byz) if (b.move) { b.node = b.move.to; b.move = null; }
  for (const a of sim.agents) {
    if (a.kind !== "crash" || a.status === "crashed" || a.crashAt !== sim.round) continue;
    if (a.status === "group") { G.members = G.members.filter((x) => x !== a.id); a.node = G.node; sim.bodies.push({ id: a.id, node: G.node }); }
    a.status = "crashed";
  }
  if (!G.members.length) { finish(sim, true, "every non-faulty agent has a node of its own"); sim.round++; return; }
  if (G.arrival) arrive(sim);
  if (!sim.status) decide(sim);
  if (!sim.status) for (const b of sim.byz) moveByzantine(sim, b);
  sim.round++;
  if (!sim.status && sim.round > sim.n * 8) finish(sim, false, "time limit reached");
}

// dt in rounds
export function stepFaults(sim, dt) {
  if (sim.status) return;
  sim.t += dt;
  while (!sim.status && sim.t >= sim.round) boundary(sim);
  if (sim.status) sim.t = sim.round - 1;
}

export function stepRound(sim) { if (!sim.status) stepFaults(sim, sim.round - sim.t); }

export function runFaultsToEnd(sim) {
  let guard = 0;
  while (!sim.status && guard++ < 10000) stepRound(sim);
}

export function faultMetrics(sim) {
  const live = sim.agents.filter((a) => a.kind !== "byz" && a.status !== "crashed");
  return {
    rounds: Math.max(0, sim.round - 1),
    moves: sim.moves,
    settled: live.filter((a) => a.status === "settled").length,
    live: live.length,
    crashed: sim.agents.filter((a) => a.status === "crashed").length,
    blocked: [...sim.blocked].filter((v) => sim.settler[v] === null).length,
    status: sim.status,
    reason: sim.reason,
  };
}
