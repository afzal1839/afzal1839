// Step-by-step graph algorithm visualizations (visualizations.html).
// Each algorithm is run once to record a list of frames; the player then moves
// back and forth through them.
import { FAMILIES, makeGraph } from "./dispersion-engine.js";
import { readTheme, fitCanvas } from "./dispersion-view.js";

export const VIZ = {
  dfs: { name: "Depth-first search", ds: "Stack (top first)", weighted: false },
  bfs: { name: "Breadth-first search", ds: "Queue (front first)", weighted: false },
  dijkstra: { name: "Dijkstra's shortest paths", ds: "Priority queue (node: distance)", weighted: true },
  prim: { name: "Prim's minimum spanning tree", ds: "Priority queue (node: key)", weighted: true },
  kruskal: { name: "Kruskal's minimum spanning tree", ds: "Edges still to consider (by weight)", weighted: true },
};

const L = (v) => (v < 26 ? String.fromCharCode(65 + v) : `N${v}`);

function recorder(g) {
  const n = g.nodes.length;
  const st = { node: new Array(n).fill("unseen"), tree: new Set(), rejected: new Set(), label: new Array(n).fill(""), comp: null, order: [] };
  const frames = [];
  const snap = (note, extra = {}) => frames.push({
    node: [...st.node], tree: new Set(st.tree), rejected: new Set(st.rejected), label: [...st.label],
    comp: st.comp ? [...st.comp] : null, order: [...st.order], note,
    cur: extra.cur ?? null, edge: extra.edge ?? null, ds: extra.ds ?? [],
  });
  return { st, frames, snap };
}

function dfs(g, s) {
  const { st, frames, snap } = recorder(g);
  const parent = new Array(g.nodes.length).fill(-1);
  const stack = [{ v: s, i: 0 }];
  const ds = () => stack.map((e) => L(e.v)).reverse();
  st.node[s] = "frontier"; st.order.push(s);
  snap(`Start at ${L(s)}: mark it discovered and push it on the stack.`, { cur: s, ds: ds() });
  while (stack.length) {
    const top = stack[stack.length - 1], v = top.v;
    if (top.i < g.adj[v].length) {
      const p = g.adj[v][top.i++];
      if (p.to === parent[v]) continue;
      if (st.node[p.to] === "unseen") {
        parent[p.to] = v;
        st.node[p.to] = "frontier"; st.order.push(p.to); st.tree.add(p.edge);
        stack.push({ v: p.to, i: 0 });
        snap(`Port ${p.port} of ${L(v)} leads to ${L(p.to)}, which is new: discover it and push it.`, { cur: p.to, edge: p.edge, ds: ds() });
      } else {
        snap(`Port ${p.port} of ${L(v)} leads to ${L(p.to)}, already discovered: skip it.`, { cur: v, edge: p.edge, ds: ds() });
      }
    } else {
      stack.pop(); st.node[v] = "done";
      const back = stack.length ? stack[stack.length - 1].v : null;
      snap(`${L(v)} has no unexplored ports left: pop it${back !== null ? ` and backtrack to ${L(back)}` : ""}.`, { cur: back, ds: ds() });
    }
  }
  snap(`Done. Discovery order: ${st.order.map(L).join(", ")}. The coloured edges form the DFS tree.`);
  return frames;
}

function bfs(g, s) {
  const { st, frames, snap } = recorder(g);
  const dist = new Array(g.nodes.length).fill(Infinity);
  const q = [s];
  const ds = () => q.map(L);
  dist[s] = 0; st.label[s] = "0"; st.node[s] = "frontier"; st.order.push(s);
  snap(`Start at ${L(s)}: its distance is 0. Put it in the queue.`, { cur: s, ds: ds() });
  while (q.length) {
    const v = q.shift();
    snap(`Dequeue ${L(v)} (distance ${dist[v]}) and look at its neighbours.`, { cur: v, ds: ds() });
    for (const p of g.adj[v]) {
      if (st.node[p.to] !== "unseen") continue;
      dist[p.to] = dist[v] + 1; st.label[p.to] = String(dist[p.to]);
      st.node[p.to] = "frontier"; st.order.push(p.to); st.tree.add(p.edge); q.push(p.to);
      snap(`Discover ${L(p.to)} from ${L(v)}: distance ${dist[p.to]}. Enqueue it.`, { cur: v, edge: p.edge, ds: ds() });
    }
    st.node[v] = "done";
  }
  snap(`Done. Each label is the number of hops from ${L(s)}; the coloured edges form a BFS tree of shortest paths.`);
  return frames;
}

// Dijkstra and Prim share one loop; only the priority of a neighbour differs.
function pqSearch(g, s, prim) {
  const { st, frames, snap } = recorder(g);
  const n = g.nodes.length;
  const key = new Array(n).fill(Infinity), via = new Array(n).fill(-1);
  const pq = new Set([s]);
  key[s] = 0;
  st.label = st.label.map((_, v) => (v === s ? "0" : "∞"));
  st.node[s] = "frontier";
  const ds = () => [...pq].sort((a, b) => key[a] - key[b] || a - b).map((v) => `${L(v)}: ${key[v]}`);
  snap(prim ? `Start the tree at ${L(s)} with key 0; every other key is ∞.` : `Start at ${L(s)} with distance 0; every other distance is ∞.`, { cur: s, ds: ds() });
  let total = 0;
  while (pq.size) {
    let u = null;
    for (const v of pq) if (u === null || key[v] < key[u] || (key[v] === key[u] && v < u)) u = v;
    pq.delete(u);
    st.node[u] = "done"; st.order.push(u);
    if (prim && via[u] >= 0) total += g.edges[via[u]].w;
    snap(prim
      ? (via[u] >= 0 ? `Extract ${L(u)}: the cheapest edge into the tree has weight ${key[u]}. Add it.` : `Extract ${L(u)}: the tree starts here.`)
      : `Extract ${L(u)}, the closest node not yet final (distance ${key[u]}). Its distance is now final.`, { cur: u, ds: ds() });
    for (const p of g.adj[u]) {
      const w = p.to;
      if (st.node[w] === "done") continue;
      const wt = g.edges[p.edge].w;
      const cand = prim ? wt : key[u] + wt;
      const how = prim ? `weight ${wt}` : `${key[u]} + ${wt} = ${cand}`;
      if (cand < key[w]) {
        const old = key[w];
        if (via[w] >= 0) st.tree.delete(via[w]);
        via[w] = p.edge; st.tree.add(p.edge);
        key[w] = cand; st.label[w] = String(cand); st.node[w] = "frontier"; pq.add(w);
        snap(`Edge ${L(u)}–${L(w)}: ${how} is better than ${old === Infinity ? "∞" : old}. Update ${L(w)} to ${cand}.`, { cur: u, edge: p.edge, ds: ds() });
      } else {
        snap(`Edge ${L(u)}–${L(w)}: ${how} is not better than ${key[w]}. No change.`, { cur: u, edge: p.edge, ds: ds() });
      }
    }
  }
  snap(prim
    ? `Done. The coloured edges form a minimum spanning tree of total weight ${total}.`
    : `Done. Each label is the shortest-path distance from ${L(s)}; the coloured edges form a shortest-path tree.`);
  return frames;
}

function kruskal(g) {
  const { st, frames, snap } = recorder(g);
  const n = g.nodes.length;
  const parent = Array.from({ length: n }, (_, i) => i);
  const find = (x) => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
  const order = g.edges.map((e, i) => i).sort((a, b) => g.edges[a].w - g.edges[b].w || a - b);
  const name = (i) => `${L(g.edges[i].a)}${L(g.edges[i].b)}: ${g.edges[i].w}`;
  st.comp = Array.from({ length: n }, (_, i) => i);
  snap("Sort the edges by weight. Every node starts as a component on its own.", { ds: order.map(name) });
  let total = 0;
  for (let k = 0; k < order.length && st.tree.size < n - 1; k++) {
    const i = order[k], e = g.edges[i];
    const ra = find(e.a), rb = find(e.b);
    const rest = order.slice(k + 1).map(name);
    if (ra !== rb) {
      parent[ra] = rb; st.tree.add(i); total += e.w;
      st.node[e.a] = "done"; st.node[e.b] = "done";
      st.comp = st.comp.map((_, v) => find(v));
      snap(`Edge ${L(e.a)}–${L(e.b)} (weight ${e.w}) joins two different components: add it.`, { edge: i, ds: rest });
    } else {
      st.rejected.add(i);
      snap(`Edge ${L(e.a)}–${L(e.b)} (weight ${e.w}) has both ends in one component and would close a cycle: reject it.`, { edge: i, ds: rest });
    }
  }
  snap(`Done. ${n - 1} edges were added; the minimum spanning tree has total weight ${total}.`);
  return frames;
}

export function record(alg, g, s) {
  if (alg === "dfs") return dfs(g, s);
  if (alg === "bfs") return bfs(g, s);
  if (alg === "dijkstra") return pqSearch(g, s, false);
  if (alg === "prim") return pqSearch(g, s, true);
  return kruskal(g);
}

// ---------- drawing ----------
function layout(g, w, h) {
  const pad = Math.max(24, Math.min(w, h) * 0.08);
  const r = Math.max(10, Math.min(17, Math.min(w, h) / (Math.sqrt(g.nodes.length) * 3.6)));
  return { X: (p) => pad + p.x * (w - 2 * pad), Y: (p) => pad + p.y * (h - 2 * pad), r };
}

function draw(ctx, g, fr, theme, w, h, start, alg) {
  const { X, Y, r } = layout(g, w, h);
  const accent = theme.groups[0], hot = theme.groups[1], front = theme.groups[3], bad = theme.bad;
  ctx.fillStyle = theme.bg; ctx.fillRect(0, 0, w, h);
  g.edges.forEach((e, i) => {
    const a = g.nodes[e.a], b = g.nodes[e.b];
    const isCur = fr.edge === i, isTree = fr.tree.has(i), isRej = fr.rejected.has(i);
    ctx.beginPath(); ctx.moveTo(X(a), Y(a)); ctx.lineTo(X(b), Y(b));
    ctx.strokeStyle = isCur ? hot : isTree ? accent : isRej ? bad : theme.edge;
    ctx.lineWidth = isCur ? 4 : isTree ? 3.2 : 1.4;
    ctx.globalAlpha = isRej && !isCur ? 0.6 : 1;
    if (isRej) ctx.setLineDash([4, 3]);
    ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
  });
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  if (VIZ[alg].weighted) {
    ctx.font = `${Math.round(r * 0.75)}px ${theme.font}`;
    g.edges.forEach((e) => {
      const mx = (X(g.nodes[e.a]) + X(g.nodes[e.b])) / 2, my = (Y(g.nodes[e.a]) + Y(g.nodes[e.b])) / 2;
      ctx.fillStyle = theme.bg; ctx.fillRect(mx - r * 0.5, my - r * 0.5, r, r);
      ctx.fillStyle = theme.muted; ctx.fillText(String(e.w), mx, my + 1);
    });
  }
  g.nodes.forEach((p, v) => {
    const s = fr.node[v];
    ctx.beginPath(); ctx.arc(X(p), Y(p), r, 0, Math.PI * 2);
    if (fr.comp && s === "done") {
      ctx.fillStyle = theme.groups[fr.comp[v] % theme.groups.length]; ctx.fill();
    } else if (s === "done") { ctx.fillStyle = accent; ctx.fill(); }
    else if (s === "frontier") { ctx.fillStyle = theme.bg; ctx.fill(); ctx.globalAlpha = 0.22; ctx.fillStyle = front; ctx.fill(); ctx.globalAlpha = 1; }
    else { ctx.fillStyle = theme.bg; ctx.fill(); }
    ctx.lineWidth = fr.cur === v ? 3.2 : 1.6;
    ctx.strokeStyle = fr.cur === v ? hot : s === "done" ? (fr.comp ? theme.groups[fr.comp[v] % theme.groups.length] : accent) : s === "frontier" ? front : theme.muted;
    ctx.stroke();
    ctx.fillStyle = s === "done" ? theme.bg : theme.ink;
    ctx.font = `bold ${Math.round(r * 0.9)}px ${theme.font}`;
    ctx.fillText(L(v), X(p), Y(p) + 1);
    if (fr.label[v]) {
      ctx.font = `${Math.round(r * 0.78)}px ${theme.font}`;
      const tx = X(p) + r * 1.25, ty = Y(p) - r * 1.1;
      const tw = ctx.measureText(fr.label[v]).width + 6;
      ctx.fillStyle = theme.bg; ctx.fillRect(tx - tw / 2, ty - r * 0.5, tw, r);
      ctx.fillStyle = hot; ctx.fillText(fr.label[v], tx, ty + 1);
    }
  });
  if (alg !== "kruskal" && start !== null) {
    const p = g.nodes[start];
    ctx.beginPath(); ctx.arc(X(p), Y(p), r + 5, 0, Math.PI * 2);
    ctx.strokeStyle = theme.ink; ctx.lineWidth = 1.2; ctx.setLineDash([3, 3]); ctx.stroke(); ctx.setLineDash([]);
  }
}

// ---------- widget ----------
const opt = (obj, sel, f = (v) => v) => Object.entries(obj).map(([k, v]) => `<option value="${k}"${k === sel ? " selected" : ""}>${f(v)}</option>`).join("");
const escHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

export function initVisualizer(root, initial = "dfs") {
  const families = Object.fromEntries(Object.entries(FAMILIES).filter(([k]) => k !== "lollipop"));
  root.innerHTML = `
    <div class="sim-layout">
      <div class="sim-stage">
        <div class="figure-frame sim-frame"><canvas role="img" aria-label="Graph algorithm visualization"></canvas></div>
        <div class="sim-transport">
          <button type="button" class="btn btn-quiet" data-act="first" aria-label="Back to the first step">⏮</button>
          <button type="button" class="btn btn-quiet" data-act="prev">◀ Back</button>
          <button type="button" class="btn btn-primary" data-act="play">Play</button>
          <button type="button" class="btn btn-quiet" data-act="next">Next ▶</button>
          <span class="viz-count small muted" aria-live="polite"></span>
          <label class="sim-speed">Speed <input type="range" min="-2" max="2" step="1" value="0" data-k="speed"> <output data-o="speed">1×</output></label>
        </div>
      </div>
      <form class="sim-controls" onsubmit="return false">
        <fieldset><legend>Algorithm</legend>
          <label>Algorithm <select data-k="alg">${opt(VIZ, initial, (v) => v.name)}</select></label>
          <p class="small muted viz-hint">Click a node to start there.</p>
        </fieldset>
        <fieldset><legend>Graph</legend>
          <label>Family <select data-k="family">${opt(families, "random")}</select></label>
          <label>Nodes <input type="range" min="5" max="20" value="10" data-k="n"> <output data-o="n">10</output></label>
          <button type="button" class="btn btn-quiet" data-act="newgraph">New graph</button>
        </fieldset>
      </form>
    </div>
    <div class="viz-panel">
      <p class="viz-note" aria-live="polite"></p>
      <div class="viz-ds"><span class="eyebrow viz-ds-name"></span><ol class="viz-ds-list"></ol></div>
      <p class="small muted viz-order"></p>
    </div>`;

  const canvas = root.querySelector("canvas");
  const ctx = canvas.getContext("2d");
  const ctl = (k) => root.querySelector(`[data-k="${k}"]`);
  const $ = (s) => root.querySelector(s);
  let theme = readTheme(canvas), W = 0, H = 0, seed = 1 + Math.floor(Math.random() * 1e6);
  let g, frames = [], i = 0, start = 0, playing = false, acc = 0, last = 0;

  const alg = () => ctl("alg").value;
  function build() {
    g = makeGraph({ family: ctl("family").value, n: Number(ctl("n").value), weights: VIZ[alg()].weighted ? "random" : "none", seed });
    if (start >= g.nodes.length) start = 0;
    rerun();
  }
  function rerun() { frames = record(alg(), g, start); i = 0; setPlaying(false); render(); }
  function setPlaying(p) { playing = p; $('[data-act="play"]').textContent = p ? "Pause" : i >= frames.length - 1 ? "Replay" : "Play"; }

  function render() {
    if (!g || !W) return;
    const fr = frames[i];
    draw(ctx, g, fr, theme, W, H, start, alg());
    $(".viz-note").textContent = fr.note;
    $(".viz-ds-name").textContent = VIZ[alg()].ds;
    const items = fr.ds.slice(0, 14);
    $(".viz-ds-list").innerHTML = items.length
      ? items.map((d, j) => `<li${j === 0 ? ' class="first"' : ""}>${escHtml(d)}</li>`).join("") + (fr.ds.length > items.length ? `<li class="more">+${fr.ds.length - items.length}</li>` : "")
      : '<li class="empty">empty</li>';
    $(".viz-order").textContent = alg() === "kruskal" ? "" : `${alg() === "dfs" || alg() === "bfs" ? "Discovery" : "Finalisation"} order: ${fr.order.map(L).join(" → ") || "—"}`;
    $(".viz-count").textContent = `Step ${i + 1} / ${frames.length}`;
    $(".viz-hint").hidden = alg() === "kruskal";
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = last ? Math.min(now - last, 64) : 16;
    last = now;
    if (!playing || document.hidden) return;
    acc += dt * 2 ** Number(ctl("speed").value);
    if (acc >= 900) {
      acc = 0;
      if (i < frames.length - 1) { i++; render(); }
      if (i >= frames.length - 1) setPlaying(false);
    }
  }

  root.addEventListener("click", (e) => {
    const act = e.target.closest("[data-act]")?.dataset.act;
    if (!act) return;
    if (act === "play") { if (i >= frames.length - 1) i = 0; acc = 900; setPlaying(!playing); render(); }
    if (act === "next" && i < frames.length - 1) { setPlaying(false); i++; render(); }
    if (act === "prev" && i > 0) { setPlaying(false); i--; render(); }
    if (act === "first") { setPlaying(false); i = 0; render(); }
    if (act === "newgraph") { seed = 1 + Math.floor(Math.random() * 1e6); build(); }
  });
  root.addEventListener("input", (e) => {
    const k = e.target.dataset.k;
    const o = root.querySelector(`[data-o="${k}"]`);
    if (o) o.textContent = k === "speed" ? `${2 ** Number(e.target.value)}×` : e.target.value;
  });
  root.addEventListener("change", (e) => {
    const k = e.target.dataset.k;
    if (k === "alg" || k === "family" || k === "n") build();
  });
  canvas.addEventListener("click", (e) => {
    if (!g || alg() === "kruskal") return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left, y = e.clientY - rect.top;
    const { X, Y, r } = layout(g, W, H);
    let best = -1, bd = Infinity;
    g.nodes.forEach((p, v) => { const d = Math.hypot(X(p) - x, Y(p) - y); if (d < bd) { bd = d; best = v; } });
    if (best >= 0 && bd <= r * 1.8) { start = best; rerun(); }
  });

  new MutationObserver(() => { theme = readTheme(canvas); render(); })
    .observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  document.fonts?.ready.then(() => { theme = readTheme(canvas); render(); });

  build();
  fitCanvas(canvas, ctx, (w, h) => { W = w; H = h; render(); });
  requestAnimationFrame(frame);

  return {
    select(a) { if (VIZ[a] && a !== alg()) { ctl("alg").value = a; build(); } },
  };
}
