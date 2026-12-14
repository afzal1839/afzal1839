// Online algorithms, step by step: the k-server problem on a line and the ski rental problem.
// Each algorithm is run in full on the current input; the widget then replays it one step at a time.
import { fitCanvas } from "./dispersion-view.js";

const escHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const fmt = (x) => (Number.isInteger(x) ? String(x) : x.toFixed(2));
const ratio = (a, opt) => (opt > 0 ? (a / opt).toFixed(2) : "—");

function palette(el) {
  const cs = getComputedStyle(el);
  const v = (n) => cs.getPropertyValue(n).trim();
  return {
    bg: v("--fig-bg") || "#fff", ink: v("--fig-ink") || "#111", muted: v("--fig-muted") || "#999", edge: v("--fig-edge") || "#ccc",
    red: v("--c6"), blue: v("--c2"), amber: v("--c5"), green: v("--c7"), accent: v("--c1"), font: cs.fontFamily,
  };
}

// A loop that calls tick() every `ms` (scaled by speed) while playing.
function player(getSpeed, tick) {
  let playing = false, acc = 0, last = 0;
  const loop = (now) => {
    requestAnimationFrame(loop);
    const dt = last ? Math.min(now - last, 64) : 16;
    last = now;
    if (!playing || document.hidden) return;
    acc += dt * 2 ** getSpeed();
    if (acc >= 700) { acc = 0; if (!tick()) api.set(false); }
  };
  const api = { get playing() { return playing; }, set(p) { playing = p; acc = 700; api.onchange?.(p); } };
  requestAnimationFrame(loop);
  return api;
}

function chart(ctx, w, h, th, series, cursor, { xMax, yMax, xLabel, yTicks }) {
  const L = 34, R = 10, T = 10, B = 24;
  const X = (x) => L + (x / Math.max(1, xMax)) * (w - L - R);
  const Y = (y) => T + (1 - y / Math.max(1e-9, yMax)) * (h - T - B);
  ctx.fillStyle = th.bg; ctx.fillRect(0, 0, w, h);
  ctx.font = `11px ${th.font}`; ctx.fillStyle = th.muted; ctx.strokeStyle = th.edge; ctx.lineWidth = 1;
  ctx.textAlign = "right"; ctx.textBaseline = "middle";
  (yTicks || [0, yMax]).forEach((y) => {
    ctx.beginPath(); ctx.moveTo(L, Y(y)); ctx.lineTo(w - R, Y(y)); ctx.stroke();
    ctx.fillText(typeof y === "string" ? y : fmt(y), L - 5, Y(typeof y === "string" ? yMax : y));
  });
  ctx.textAlign = "center"; ctx.textBaseline = "top";
  ctx.fillText(xLabel, (L + w - R) / 2, h - B + 8);
  if (cursor !== null) {
    ctx.setLineDash([4, 4]); ctx.strokeStyle = th.muted;
    ctx.beginPath(); ctx.moveTo(X(cursor), T); ctx.lineTo(X(cursor), h - B); ctx.stroke(); ctx.setLineDash([]);
  }
  series.forEach(({ ys, color, dash, x0 = 0 }) => {
    ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.setLineDash(dash || []);
    ctx.beginPath();
    ys.forEach((y, i) => { const px = X(x0 + i), py = Y(Math.min(y, yMax)); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); });
    ctx.stroke(); ctx.setLineDash([]);
  });
}

// ===================================================================== k-server on the line 0..20
const LINE = 20;
export const startConfig = (k) => Array.from({ length: k }, (_, i) => Math.round((i * LINE) / (k - 1)));

// Greedy: the nearest server moves to the request.
export function runGreedy(start, reqs) {
  let s = start.slice(), c = 0;
  const pos = [s], cost = [0];
  for (const r of reqs) {
    let b = 0;
    s.forEach((x, i) => { if (Math.abs(x - r) < Math.abs(s[b] - r)) b = i; });
    c += Math.abs(s[b] - r);
    s = s.slice(); s[b] = r;
    pos.push(s); cost.push(c);
  }
  return { pos, cost };
}

// Double Coverage: the two servers either side of the request move towards it at equal speed
// until one arrives; if every server is on one side, only the nearest one moves.
export function runDoubleCoverage(start, reqs) {
  let s = start.slice(), c = 0;
  const pos = [s], cost = [0];
  for (const r of reqs) {
    s = s.slice();
    if (!s.includes(r)) {
      let l = -1, rt = -1;
      s.forEach((x, i) => {
        if (x < r && (l < 0 || x > s[l])) l = i;
        if (x > r && (rt < 0 || x < s[rt])) rt = i;
      });
      if (l < 0) { c += s[rt] - r; s[rt] = r; }
      else if (rt < 0) { c += r - s[l]; s[l] = r; }
      else { const d = Math.min(r - s[l], s[rt] - r); c += 2 * d; s[l] += d; s[rt] -= d; }
    }
    pos.push(s); cost.push(c);
  }
  return { pos, cost };
}

// Offline optimum for every prefix, by dynamic programming over server configurations.
// Some optimal schedule is lazy (only the server that serves a request moves), so from each
// configuration there are at most k successors.
export function runOptimum(start, reqs) {
  const key = (a) => a.join(",");
  let layer = new Map([[key([...start].sort((a, b) => a - b)), { cost: 0, conf: [...start].sort((a, b) => a - b), prev: null }]]);
  const layers = [layer];
  for (const r of reqs) {
    const next = new Map();
    const offer = (conf, cost, prev) => {
      const k = key(conf), cur = next.get(k);
      if (!cur || cost < cur.cost) next.set(k, { cost, conf, prev });
    };
    for (const st of layer.values()) {
      if (st.conf.includes(r)) { offer(st.conf, st.cost, st); continue; }
      new Set(st.conf).forEach((p) => {
        const conf = st.conf.slice();
        conf[conf.indexOf(p)] = r;
        conf.sort((a, b) => a - b);
        offer(conf, st.cost + Math.abs(p - r), st);
      });
    }
    layer = next; layers.push(layer);
  }
  const best = layers.map((ly) => [...ly.values()].reduce((a, b) => (b.cost < a.cost ? b : a)));
  return { pos: best.map((b) => b.conf), cost: best.map((b) => b.cost), states: Math.max(...layers.map((l) => l.size)) };
}

export function adversarial(k, n = 16) {
  const s = startConfig(k);
  const a = Math.floor((s[0] + s[1]) / 2) - 1;
  return Array.from({ length: n }, (_, i) => (i % 2 ? a + 2 : a));
}
const randomReqs = (n = 16) => Array.from({ length: n }, () => Math.floor(Math.random() * (LINE + 1)));

export function initKServer(root) {
  root.innerHTML = `
    <div class="online-controls">
      <label>k <select data-k="k"><option>2</option><option>3</option><option>4</option></select></label>
      <button type="button" class="btn btn-quiet" data-act="random">Random</button>
      <button type="button" class="btn btn-quiet" data-act="adversarial">Adversarial</button>
      <button type="button" class="btn btn-quiet" data-act="clear">Clear</button>
      <span class="online-sep"></span>
      <button type="button" class="btn btn-primary" data-act="play">▶ Play</button>
      <button type="button" class="btn btn-quiet" data-act="step">Step ›</button>
      <button type="button" class="btn btn-quiet" data-act="reset" aria-label="Back to the start">↻</button>
      <label class="sim-speed">speed <input type="range" min="-2" max="2" step="1" value="0" data-k="speed"></label>
      <span class="online-count small muted" aria-live="polite"></span>
    </div>
    <div class="figure-frame online-frame online-frame-tall"><canvas role="img" aria-label="Servers of each algorithm on the line 0 to 20"></canvas></div>
    <ol class="online-chips" aria-label="Requests"></ol>
    <p class="small muted">Click anywhere on the plot to append a request · click a request to jump to that step</p>
    <div class="online-cards"></div>
    <p class="eyebrow" style="margin-top:1rem">Cumulative cost vs. step</p>
    <div class="figure-frame online-frame online-frame-chart"><canvas role="img" aria-label="Cumulative cost of each algorithm"></canvas></div>
    <p class="online-legend small"><span class="lg-red">— Greedy</span><span class="lg-blue">— Double Coverage</span><span class="lg-green">— Offline optimum</span></p>`;

  const [cv, cv2] = root.querySelectorAll("canvas");
  const ctx = cv.getContext("2d"), ctx2 = cv2.getContext("2d");
  const ctl = (k) => root.querySelector(`[data-k="${k}"]`);
  let th = palette(root), W = 0, H = 0, W2 = 0, H2 = 0;
  let k = 2, reqs = adversarial(2), t = 0, runs;
  const ALGS = [
    { name: "Greedy", rule: "move the nearest server", color: () => th.red, run: "greedy" },
    { name: "Double Coverage", rule: "both neighbours close in", color: () => th.blue, run: "dc" },
    { name: "Offline optimum", rule: "best possible so far", color: () => th.green, run: "opt" },
  ];

  function recompute() {
    const s = startConfig(k);
    runs = { greedy: runGreedy(s, reqs), dc: runDoubleCoverage(s, reqs), opt: runOptimum(s, reqs) };
    t = Math.min(t, reqs.length);
  }

  const lay = () => { const L = 26, R = 26; return { X: (x) => L + (x / LINE) * (W - L - R), L, R }; };
  function draw() {
    if (!W) return;
    const { X } = lay();
    ctx.fillStyle = th.bg; ctx.fillRect(0, 0, W, H);
    const lane = (H - 34) / 3;
    const r = t > 0 ? reqs[t - 1] : null;
    if (r !== null) {
      ctx.strokeStyle = th.muted; ctx.setLineDash([3, 4]);
      ctx.beginPath(); ctx.moveTo(X(r), 6); ctx.lineTo(X(r), H - 26); ctx.stroke(); ctx.setLineDash([]);
    }
    ALGS.forEach((a, j) => {
      const y = 22 + j * lane + lane * 0.55, col = a.color();
      ctx.fillStyle = col; ctx.font = `bold 13px ${th.font}`; ctx.textAlign = "left"; ctx.textBaseline = "bottom";
      ctx.fillText(a.name, X(0), y - 14);
      ctx.strokeStyle = th.edge; ctx.lineWidth = 6; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(X(0), y); ctx.lineTo(X(LINE), y); ctx.stroke(); ctx.lineCap = "butt";
      const now = runs[a.run].pos[t], before = runs[a.run].pos[Math.max(0, t - 1)];
      if (t > 0 && a.run !== "opt") before.forEach((p, i) => {
        if (p === now[i]) return;
        ctx.strokeStyle = col; ctx.globalAlpha = 0.35; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(X(p), y); ctx.lineTo(X(now[i]), y); ctx.stroke(); ctx.globalAlpha = 1;
      });
      if (r !== null) { ctx.fillStyle = th.ink; ctx.beginPath(); ctx.moveTo(X(r), y - 9); ctx.lineTo(X(r) - 5, y - 16); ctx.lineTo(X(r) + 5, y - 16); ctx.fill(); }
      const order = a.run === "opt" ? now.map((p, i) => [p, i]) : now.map((p, i) => [p, i]);
      order.forEach(([p, i]) => {
        const dup = now.slice(0, i).filter((q) => q === p).length;
        const cx = X(p), cy = y - dup * 7;
        ctx.fillStyle = col; ctx.beginPath(); ctx.arc(cx, cy, 9, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#fff"; ctx.font = `bold 11px ${th.font}`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText(String(i + 1), cx, cy + 0.5);
      });
    });
    ctx.fillStyle = th.muted; ctx.font = `11px ${th.font}`; ctx.textAlign = "center"; ctx.textBaseline = "top";
    for (let x = 0; x <= LINE; x += 5) ctx.fillText(String(x), X(x), H - 18);
  }

  function drawChart() {
    if (!W2) return;
    const yMax = Math.max(4, ...ALGS.map((a) => runs[a.run].cost[reqs.length]));
    chart(ctx2, W2, H2, th, ALGS.map((a) => ({ ys: runs[a.run].cost, color: a.color() })), t,
      { xMax: Math.max(1, reqs.length), yMax, xLabel: `step ${t} of ${reqs.length}`, yTicks: [0, Math.round(yMax / 2), yMax] });
  }

  function render() {
    draw(); drawChart();
    root.querySelector(".online-count").textContent = `${t} / ${reqs.length}`;
    root.querySelector(".online-chips").innerHTML = reqs.map((r, i) =>
      `<li><button type="button" class="online-chip${i === t - 1 ? " on" : i < t ? " done" : ""}" data-jump="${i + 1}">${r}</button></li>`).join("");
    const opt = runs.opt.cost[t];
    root.querySelector(".online-cards").innerHTML = ALGS.map((a) => {
      const c = runs[a.run].cost[t];
      return `<div class="online-card online-card-${a.run}"><b>${a.name}</b><span class="small muted">${a.rule}</span>
        <span class="online-cost">${fmt(c)}</span><span class="small">${a.run === "opt" ? "optimum" : `ratio ${ratio(c, opt)}`}</span></div>`;
    }).join("");
  }

  const play = player(() => Number(ctl("speed").value), () => { if (t >= reqs.length) return false; t++; render(); return t < reqs.length; });
  play.onchange = (p) => { root.querySelector('[data-act="play"]').textContent = p ? "Pause" : "▶ Play"; };

  root.addEventListener("click", (e) => {
    const jump = e.target.closest("[data-jump]");
    if (jump) { play.set(false); t = Number(jump.dataset.jump); render(); return; }
    const act = e.target.closest("[data-act]")?.dataset.act;
    if (!act) return;
    if (act === "random") { reqs = randomReqs(); t = 0; recompute(); play.set(false); render(); }
    if (act === "adversarial") { reqs = adversarial(k); t = 0; recompute(); play.set(false); render(); }
    if (act === "clear") { reqs = []; t = 0; recompute(); play.set(false); render(); }
    if (act === "play") { if (t >= reqs.length) t = 0; play.set(!play.playing); render(); }
    if (act === "step" && t < reqs.length) { play.set(false); t++; render(); }
    if (act === "reset") { play.set(false); t = 0; render(); }
  });
  root.addEventListener("change", (e) => {
    if (e.target.dataset.k === "k") { k = Number(e.target.value); reqs = adversarial(k); t = 0; recompute(); play.set(false); render(); }
  });
  cv.addEventListener("click", (e) => {
    const rect = cv.getBoundingClientRect();
    const { X } = lay();
    const x = Math.round(((e.clientX - rect.left - X(0)) / (X(LINE) - X(0))) * LINE);
    if (x < 0 || x > LINE || reqs.length >= 60) return;
    reqs = [...reqs, x]; recompute(); t = reqs.length; play.set(false); render();
  });

  new MutationObserver(() => { th = palette(root); render(); }).observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  recompute();
  fitCanvas(cv, ctx, (w, h) => { W = w; H = h; draw(); });
  fitCanvas(cv2, ctx2, (w, h) => { W2 = w; H2 = h; drawChart(); });
  render();
}

// ===================================================================== ski rental
// "Buy on day j": rent on days 1..j-1, buy on day j. j = 1 buys at once; j = Infinity never buys.
export const costBuyOn = (j, B, d) => (d < j ? d : j - 1 + B);
export const costOpt = (B, d) => Math.min(d, B);
export function worstRatio(j, B) {
  // the adversary ends the season on the day you buy
  return (j - 1 + B) / Math.min(j, B);
}

export function initSkiRental(root) {
  root.innerHTML = `
    <div class="online-controls">
      <label>buy price B <input type="range" min="2" max="20" value="10" data-k="B"> <output data-o="B">10</output></label>
      <span class="online-sep"></span>
      <button type="button" class="btn btn-primary" data-act="play">▶ Play</button>
      <button type="button" class="btn btn-quiet" data-act="step">Next day ›</button>
      <button type="button" class="btn btn-quiet" data-act="reset" aria-label="Back to day 0">↻</button>
      <label class="sim-speed">speed <input type="range" min="-2" max="2" step="1" value="0" data-k="speed"></label>
      <span class="online-count small muted" aria-live="polite"></span>
    </div>
    <div class="figure-frame online-frame online-frame-tall"><canvas role="img" aria-label="What each strategy pays on each day"></canvas></div>
    <p class="small muted">Click a day to jump to it · ■ rented (+1) · ◆ bought (+B) · □ already owned (+0)</p>
    <div class="online-cards online-cards-4"></div>
    <p class="eyebrow ski-cost-title" style="margin-top:1rem"></p>
    <div class="figure-frame online-frame online-frame-chart"><canvas role="img" aria-label="Cumulative cost of each strategy"></canvas></div>
    <p class="online-legend small"><span class="lg-red">— Buy on day 1</span><span class="lg-blue">— Break-even</span><span class="lg-amber">— Rent forever</span><span class="lg-green">— OPT (hindsight)</span></p>
    <p class="eyebrow" style="margin-top:1rem">Worst-case ratio for “rent, then buy on day j”</p>
    <div class="figure-frame online-frame online-frame-chart"><canvas role="img" aria-label="Worst-case competitive ratio of buying on day j"></canvas></div>
    <p class="small muted ski-ratio-note"></p>`;

  const [cv, cv2, cv3] = root.querySelectorAll("canvas");
  const ctx = cv.getContext("2d"), ctx2 = cv2.getContext("2d"), ctx3 = cv3.getContext("2d");
  const ctl = (k) => root.querySelector(`[data-k="${k}"]`);
  let th = palette(root), size = { a: [0, 0], b: [0, 0], c: [0, 0] };
  let B = 10, d = 0;
  const D = () => Math.max(20, 2 * B);
  const S = [
    { id: "buy1", name: "Buy on day 1", rule: "own immediately", color: () => th.red, cost: (x) => costBuyOn(1, B, x), buyDay: () => 1 },
    { id: "even", name: "Break-even", rule: "rent, then buy on day B", color: () => th.blue, cost: (x) => costBuyOn(B, B, x), buyDay: () => B },
    { id: "rent", name: "Rent forever", rule: "never buy", color: () => th.amber, cost: (x) => x, buyDay: () => Infinity },
    { id: "opt", name: "OPT (hindsight)", rule: "best plan for a season ending today", color: () => th.green, cost: (x) => costOpt(B, x), buyDay: () => (d > B ? 1 : Infinity) },
  ];

  function lanes() {
    const [w, h] = size.a;
    if (!w) return;
    const L = 16, R = 16, n = D(), cell = (w - L - R) / n, lane = (h - 30) / 4;
    ctx.fillStyle = th.bg; ctx.fillRect(0, 0, w, h);
    S.forEach((s, j) => {
      const y = 8 + j * lane, col = s.color(), buy = s.buyDay();
      ctx.fillStyle = col; ctx.font = `bold 13px ${th.font}`; ctx.textAlign = "left"; ctx.textBaseline = "top";
      ctx.fillText(s.name, L, y);
      for (let day = 1; day <= n; day++) {
        const cx = L + (day - 0.5) * cell, cy = y + lane * 0.62, r = Math.max(3, Math.min(8, cell * 0.32));
        const past = day <= d;
        ctx.globalAlpha = past ? 1 : 0.18;
        ctx.fillStyle = col; ctx.strokeStyle = col; ctx.lineWidth = 1.5;
        if (day < buy) ctx.fillRect(cx - r, cy - r, 2 * r, 2 * r);
        else if (day === buy) { ctx.beginPath(); ctx.moveTo(cx, cy - r * 1.35); ctx.lineTo(cx + r * 1.35, cy); ctx.lineTo(cx, cy + r * 1.35); ctx.lineTo(cx - r * 1.35, cy); ctx.closePath(); ctx.fill(); }
        else ctx.strokeRect(cx - r + 0.75, cy - r + 0.75, 2 * r - 1.5, 2 * r - 1.5);
        ctx.globalAlpha = 1;
      }
    });
    const X = (day) => L + day * cell;
    ctx.strokeStyle = th.muted; ctx.setLineDash([3, 4]);
    ctx.beginPath(); ctx.moveTo(X(d), 4); ctx.lineTo(X(d), h - 22); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(X(B), 4); ctx.lineTo(X(B), h - 22); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = th.muted; ctx.font = `11px ${th.font}`; ctx.textAlign = "center"; ctx.textBaseline = "top";
    [1, 5, 10, 15, 20, 25, 30, 35, 40].filter((x) => x <= n).forEach((x) => ctx.fillText(String(x), L + (x - 0.5) * cell, h - 18));
  }

  function costs() {
    const [w, h] = size.b;
    if (!w) return;
    const n = D(), ys = (s) => Array.from({ length: n + 1 }, (_, x) => s.cost(x));
    const yMax = n;
    chart(ctx2, w, h, th, S.map((s) => ({ ys: s.id === "opt" ? Array.from({ length: n + 1 }, (_, x) => costOpt(B, x)) : ys(s), color: s.color(), dash: s.id === "opt" ? [5, 4] : null })),
      d, { xMax: n, yMax, xLabel: `day ${d}`, yTicks: [0, B, yMax] });
  }

  function ratios() {
    const [w, h] = size.c;
    if (!w) return;
    const n = D();
    const ys = Array.from({ length: n }, (_, i) => worstRatio(i + 1, B));
    chart(ctx3, w, h, th, [{ ys, color: th.blue, x0: 1 }], B, { xMax: n, yMax: 4, xLabel: "buy on day j →", yTicks: [1, 2, 3, 4] });
  }

  function render() {
    lanes(); costs(); ratios();
    root.querySelector(".online-count").textContent = `day ${d}`;
    root.querySelector(".ski-cost-title").textContent = `Cumulative cost if the season ends on day ${d}`;
    const opt = costOpt(B, d);
    root.querySelector(".online-cards").innerHTML = S.map((s) => {
      const c = s.cost(d);
      return `<div class="online-card online-card-${s.id}"><b>${s.name}</b><span class="small muted">${s.rule}</span>
        <span class="online-cost">${c}</span><span class="small">${s.id === "opt" ? "optimum" : `ratio ${ratio(c, opt)}`}</span></div>`;
    }).join("");
    root.querySelector(".ski-ratio-note").textContent =
      `Lowest at j = B = ${B}: ratio (2B − 1)/B = ${worstRatio(B, B).toFixed(2)}. Buying on day 1 gives B = ${B}; never buying has no bound.`;
  }

  const play = player(() => Number(ctl("speed").value), () => { if (d >= D()) return false; d++; render(); return d < D(); });
  play.onchange = (p) => { root.querySelector('[data-act="play"]').textContent = p ? "Pause" : "▶ Play"; };

  root.addEventListener("click", (e) => {
    const act = e.target.closest("[data-act]")?.dataset.act;
    if (act === "play") { if (d >= D()) d = 0; play.set(!play.playing); render(); }
    if (act === "step" && d < D()) { play.set(false); d++; render(); }
    if (act === "reset") { play.set(false); d = 0; render(); }
  });
  root.addEventListener("input", (e) => {
    if (e.target.dataset.k === "B") { B = Number(e.target.value); root.querySelector('[data-o="B"]').textContent = B; d = Math.min(d, D()); render(); }
  });
  cv.addEventListener("click", (e) => {
    const rect = cv.getBoundingClientRect();
    const cell = (size.a[0] - 32) / D();
    const day = Math.ceil((e.clientX - rect.left - 16) / cell);
    if (day >= 1 && day <= D()) { play.set(false); d = day; render(); }
  });

  new MutationObserver(() => { th = palette(root); render(); }).observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  fitCanvas(cv, ctx, (w, h) => { size.a = [w, h]; lanes(); });
  fitCanvas(cv2, ctx2, (w, h) => { size.b = [w, h]; costs(); });
  fitCanvas(cv3, ctx3, (w, h) => { size.c = [w, h]; ratios(); });
  render();
}
