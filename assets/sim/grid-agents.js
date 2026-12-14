// Agents on a grid, in synchronous rounds: dispersion with one-hop visibility.
// Round: (1) on every node that has no settled agent, the smallest-ID agent there settles;
// (2) every other agent moves to a neighbour, chosen at random among the neighbours that have
// no settled agent, or among all neighbours if every neighbour is taken.
import { fitCanvas } from "./dispersion-view.js";

export function makeGrid({ size = 10, agents = 10, placement = "random", rng = Math.random }) {
  const n = size * size;
  const at = Array.from({ length: agents }, () => 0);
  if (placement === "random") for (let i = 0; i < agents; i++) at[i] = Math.floor(rng() * n);
  else at.fill(Math.floor(size / 2) * size + Math.floor(size / 2));
  return { size, n, at, settled: new Array(agents).fill(false), owner: new Array(n).fill(-1), round: 0, moves: 0, prev: at.slice(), rng };
}

const neighbours = (g, v) => {
  const x = v % g.size, y = Math.floor(v / g.size), out = [];
  if (x > 0) out.push(v - 1);
  if (x < g.size - 1) out.push(v + 1);
  if (y > 0) out.push(v - g.size);
  if (y < g.size - 1) out.push(v + g.size);
  return out;
};

export const done = (g) => g.settled.every(Boolean);

export function stepGrid(g) {
  if (done(g)) return false;
  g.prev = g.at.slice();
  // settle: agents are visited in ID order, so the smallest ID on a free node wins
  g.at.forEach((v, i) => {
    if (!g.settled[i] && g.owner[v] < 0) { g.settled[i] = true; g.owner[v] = i; }
  });
  // move: every agent that is still unsettled looks one hop and moves
  g.at.forEach((v, i) => {
    if (g.settled[i]) return;
    const nb = neighbours(g, v), free = nb.filter((u) => g.owner[u] < 0);
    const pick = free.length ? free : nb;
    g.at[i] = pick[Math.floor(g.rng() * pick.length)];
    g.moves++;
  });
  g.round++;
  return true;
}

export function initGridAgents(root) {
  root.innerHTML = `
    <div class="online-controls">
      <label>Number of agents <input type="range" min="1" max="60" value="10" data-k="agents"> <output data-o="agents">10</output></label>
      <label class="radio"><input type="radio" name="grid_place" value="random" checked> Random distribution</label>
      <label class="radio"><input type="radio" name="grid_place" value="single"> Single node</label>
      <span class="online-sep"></span>
      <button type="button" class="btn btn-quiet" data-act="reset">Reset</button>
      <button type="button" class="btn btn-quiet" data-act="step">Step</button>
      <button type="button" class="btn btn-primary" data-act="play">▶ Play</button>
      <span class="online-count small muted" aria-live="polite"></span>
    </div>
    <div class="figure-frame online-frame online-frame-square"><canvas role="img" aria-label="Agents on a 10 by 10 grid"></canvas></div>
    <p class="small muted">A filled node holds a settled agent; a number counts the agents on a node that are still moving.</p>`;

  const cv = root.querySelector("canvas"), ctx = cv.getContext("2d");
  const ctl = (k) => root.querySelector(`[data-k="${k}"]`);
  let g, W = 0, H = 0, playing = false, acc = 0, last = 0;
  const theme = () => {
    const cs = getComputedStyle(root), v = (n) => cs.getPropertyValue(n).trim();
    return { bg: v("--fig-bg"), ink: v("--fig-ink"), muted: v("--fig-muted"), edge: v("--fig-edge"), set: v("--c1"), move: v("--c3"), font: cs.fontFamily };
  };
  let th = theme();

  function reset() {
    const placement = root.querySelector('input[name="grid_place"]:checked').value;
    g = makeGrid({ agents: Number(ctl("agents").value), placement });
    setPlaying(false); draw();
  }
  function setPlaying(p) { playing = p; root.querySelector('[data-act="play"]').textContent = p ? "Pause" : "▶ Play"; }

  function draw() {
    if (!W || !g) return;
    const s = g.size, side = Math.min(W, H) - 24, cell = side / s, ox = (W - side) / 2, oy = (H - side) / 2;
    const P = (v) => [ox + (v % s + 0.5) * cell, oy + (Math.floor(v / s) + 0.5) * cell];
    const r = cell * 0.32;
    ctx.fillStyle = th.bg; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = th.edge; ctx.lineWidth = 1;
    const line = (a, b) => { const [x0, y0] = P(a), [x1, y1] = P(b); ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); };
    for (let i = 0; i < s; i++) { line(i * s, i * s + s - 1); line(i, (s - 1) * s + i); }
    const moving = new Array(g.n).fill(0);
    g.at.forEach((v, i) => { if (!g.settled[i]) moving[v]++; });
    for (let v = 0; v < g.n; v++) {
      const [x, y] = P(v);
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = g.owner[v] >= 0 ? th.set : th.bg; ctx.fill();
      ctx.strokeStyle = moving[v] ? th.move : g.owner[v] >= 0 ? th.set : th.ink; ctx.lineWidth = moving[v] ? 2.5 : 1.2; ctx.stroke();
      const label = moving[v] ? String(moving[v]) : "";
      if (label) {
        ctx.fillStyle = g.owner[v] >= 0 ? "#fff" : th.move; ctx.font = `bold ${Math.max(10, r * 0.95)}px ${th.font}`;
        ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(label, x, y + 0.5);
      }
    }
    const settled = g.settled.filter(Boolean).length;
    root.querySelector(".online-count").textContent =
      `Round ${g.round} · settled ${settled} / ${g.at.length} · moves ${g.moves}${done(g) ? " · dispersed" : ""}`;
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = last ? Math.min(now - last, 64) : 16;
    last = now;
    if (!playing || document.hidden) return;
    acc += dt;
    if (acc >= 450) { acc = 0; if (!stepGrid(g)) setPlaying(false); draw(); if (done(g)) setPlaying(false); }
  }

  root.addEventListener("click", (e) => {
    const act = e.target.closest("[data-act]")?.dataset.act;
    if (act === "reset") reset();
    if (act === "step") { setPlaying(false); stepGrid(g); draw(); }
    if (act === "play") { if (done(g)) reset(); setPlaying(!playing); }
  });
  root.addEventListener("input", (e) => {
    if (e.target.dataset.k === "agents") { root.querySelector('[data-o="agents"]').textContent = e.target.value; reset(); }
  });
  root.addEventListener("change", (e) => { if (e.target.name === "grid_place") reset(); });

  new MutationObserver(() => { th = theme(); draw(); }).observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  reset();
  fitCanvas(cv, ctx, (w, h) => { W = w; H = h; draw(); });
  requestAnimationFrame(frame);
}
