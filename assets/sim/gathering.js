// Gathering of oblivious robots in the plane (Look-Compute-Move).
// Robots are points in the unit square. When activated, a robot Looks (takes a
// snapshot of the robots it can see), Computes a target, and Moves towards it.
import { rng } from "./dispersion-engine.js";
import { readTheme, fitCanvas } from "./dispersion-view.js";

const ALGS = { cog: "Centre of gravity", sec: "Centre of smallest enclosing circle" };
const SCHED = { fsync: "FSYNC (all robots, every round)", ssync: "SSYNC (random subset per round)", async: "ASYNC (independent cycles)" };
const MOVES = { rigid: "Rigid (reach the target)", nonrigid: "Non-rigid (may be stopped early)" };
const FAULTS = { none: "None", crash: "Crash faults (stop for good)", byzantine: "Byzantine (move anywhere)" };
const EPS = 0.004;          // "gathered" when the diameter is below this
const DELTA = 0.04;         // non-rigid: a robot always moves at least this far
export const ROUND_MS = 700; // FSYNC/SSYNC: one round at 1x speed

// ---------- geometry ----------
function centroid(ps) {
  const s = ps.reduce((a, p) => ({ x: a.x + p.x, y: a.y + p.y }), { x: 0, y: 0 });
  return { x: s.x / ps.length, y: s.y / ps.length };
}
function circle2(a, b) { return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, r: Math.hypot(a.x - b.x, a.y - b.y) / 2 }; }
function circle3(a, b, c) {
  const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  if (Math.abs(d) < 1e-12) return null;
  const ux = ((a.x ** 2 + a.y ** 2) * (b.y - c.y) + (b.x ** 2 + b.y ** 2) * (c.y - a.y) + (c.x ** 2 + c.y ** 2) * (a.y - b.y)) / d;
  const uy = ((a.x ** 2 + a.y ** 2) * (c.x - b.x) + (b.x ** 2 + b.y ** 2) * (a.x - c.x) + (c.x ** 2 + c.y ** 2) * (b.x - a.x)) / d;
  return { x: ux, y: uy, r: Math.hypot(a.x - ux, a.y - uy) };
}
const inside = (c, p) => c && Math.hypot(p.x - c.x, p.y - c.y) <= c.r + 1e-9;
// Smallest enclosing circle (incremental Welzl; inputs are tiny, order is fine).
export function sec(ps) {
  if (!ps.length) return { x: 0, y: 0, r: 0 };
  let c = { x: ps[0].x, y: ps[0].y, r: 0 };
  for (let i = 1; i < ps.length; i++) {
    if (inside(c, ps[i])) continue;
    c = { x: ps[i].x, y: ps[i].y, r: 0 };
    for (let j = 0; j < i; j++) {
      if (inside(c, ps[j])) continue;
      c = circle2(ps[i], ps[j]);
      for (let k = 0; k < j; k++) {
        if (inside(c, ps[k])) continue;
        c = circle3(ps[i], ps[j], ps[k]) || circle2(ps[i], ps[k]);
      }
    }
  }
  return c;
}
function diameter(ps) {
  let d = 0;
  for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) d = Math.max(d, Math.hypot(ps[i].x - ps[j].x, ps[i].y - ps[j].y));
  return d;
}

// ---------- simulation ----------
// Faulty robots: the first f robots (their positions are random anyway).
// crash: works correctly until a random time, then never moves again.
// byzantine: when activated, jumps towards a random corner or edge midpoint,
// dragging the centre that correct robots compute.
export function makeState(p, seed) {
  const rnd = rng(seed);
  const nf = p.faults && p.faults !== "none" ? Math.min(p.f || 0, Math.floor((p.n - 1) / 2)) : 0;
  const robots = Array.from({ length: p.n }, (_, i) => {
    const x = 0.08 + rnd() * 0.84, y = 0.08 + rnd() * 0.84;
    const fault = i < nf ? p.faults : null;
    return { x, y, fault, crashAt: fault === "crash" ? 0.5 + rnd() * 3 : Infinity, crashed: false, state: "idle", wait: rnd() * 0.8, from: null, to: null, t: 0, dur: 0, trail: [{ x, y }] };
  });
  return { p, rnd, robots, time: 0, rounds: 0, activations: 0, phase: "look", phaseT: 0, history: [diameter(correct(robots))], done: null, lastMove: 0 };
}

const correct = (robots) => robots.filter((r) => !r.fault);
const SPOTS = [[0.04, 0.04], [0.96, 0.04], [0.04, 0.96], [0.96, 0.96], [0.5, 0.04], [0.5, 0.96], [0.04, 0.5], [0.96, 0.5]];

function computeTarget(st, r, snapshot) {
  if (r.fault === "byzantine") { const [x, y] = SPOTS[Math.floor(st.rnd() * SPOTS.length)]; return { x, y }; }
  const seen = snapshot.filter((q) => q.self || st.p.visibility >= 1.5 || Math.hypot(q.x - r.x, q.y - r.y) <= st.p.visibility);
  const t = st.p.alg === "sec" ? sec(seen) : centroid(seen);
  let to = { x: t.x, y: t.y };
  if (st.p.move === "nonrigid") {
    const d = Math.hypot(to.x - r.x, to.y - r.y);
    if (d > DELTA) {
      const f = DELTA / d + (1 - DELTA / d) * st.rnd();   // adversary stops it somewhere after DELTA
      to = { x: r.x + (to.x - r.x) * f, y: r.y + (to.y - r.y) * f };
    }
  }
  return to;
}

function snapshotFor(st, r) { return st.robots.map((q) => ({ x: q.x, y: q.y, self: q === r })); }

function startMove(r, to, dur) { r.state = "move"; r.from = { x: r.x, y: r.y }; r.to = to; r.t = 0; r.dur = dur; }

function advanceRobot(r, dt) {
  r.t = Math.min(r.dur, r.t + dt);
  const f = r.dur ? r.t / r.dur : 1;
  r.x = r.from.x + (r.to.x - r.from.x) * f;
  r.y = r.from.y + (r.to.y - r.from.y) * f;
  const last = r.trail[r.trail.length - 1];
  if (Math.hypot(last.x - r.x, last.y - r.y) > 0.006) { r.trail.push({ x: r.x, y: r.y }); if (r.trail.length > 60) r.trail.shift(); }
  return r.t >= r.dur;
}

// dt in seconds of simulated time (1 round = 1 second in FSYNC/SSYNC)
export function stepState(st, dt) {
  if (st.done) return;
  st.time += dt;
  for (const r of st.robots) if (!r.crashed && st.time >= r.crashAt) { r.crashed = true; r.state = "idle"; r.to = null; }
  const before = st.robots.map((r) => [r.x, r.y]);
  if (st.p.sched === "async") {
    for (const r of st.robots) {
      if (r.crashed) continue;
      if (r.state === "idle") {
        r.wait -= dt;
        if (r.wait <= 0) {                                  // Look + Compute now, Move afterwards
          const to = computeTarget(st, r, snapshotFor(st, r));
          st.activations++;
          const d = Math.hypot(to.x - r.x, to.y - r.y);
          startMove(r, to, Math.max(0.25, d / 0.35) * (0.6 + st.rnd() * 0.8));
        }
      } else if (advanceRobot(r, dt)) {
        r.state = "idle"; r.wait = 0.1 + st.rnd() * 0.9;
      }
    }
  } else {
    if (st.phase === "look") {
      const snap = st.robots.map((q) => ({ x: q.x, y: q.y }));
      const alive = st.robots.filter((r) => !r.crashed);
      let active = alive.filter(() => st.p.sched === "fsync" || st.rnd() < 0.5);
      if (!active.length) active = [alive[Math.floor(st.rnd() * alive.length)]];
      for (const r of active) {
        const s = snap.map((q, i) => ({ ...q, self: st.robots[i] === r }));
        startMove(r, computeTarget(st, r, s), 0.8);
        st.activations++;
      }
      st.phase = "move"; st.phaseT = 0; st.rounds++;
    } else {
      st.phaseT += dt;
      for (const r of st.robots) if (r.state === "move" && !r.crashed && advanceRobot(r, dt)) r.state = "idle";
      if (st.phaseT >= 1) { st.phase = "look"; for (const r of st.robots) r.state = "idle"; }
    }
  }
  const moved = st.robots.reduce((m, r, i) => (r.fault ? m : Math.max(m, Math.hypot(r.x - before[i][0], r.y - before[i][1]))), 0);
  if (moved > 1e-6) st.lastMove = st.time;
  const D = diameter(correct(st.robots));
  if (st.history.length < 2000 && (st.history.length === 0 || Math.floor(st.time * 4) > st.history.length - 1)) st.history.push(D);
  if (D < 1e-9) st.done = "gathered";
  else if (D < EPS) st.done = "converged";
  else if (st.time - st.lastMove > 3) st.done = "stalled";
  else if (st.time > (st.p.faults === "byzantine" ? 120 : 400)) st.done = "timeout";
}

// ---------- drawing ----------
export function drawGathering(ctx, st, theme, w, h) { draw(ctx, st, theme, w, h); }

function draw(ctx, st, theme, w, h) {
  ctx.fillStyle = theme.bg; ctx.fillRect(0, 0, w, h);
  const S = Math.min(w, h) - 36, ox = (w - S) / 2, oy = (h - S) / 2 + 8;
  const X = (x) => ox + x * S, Y = (y) => oy + y * S;
  ctx.strokeStyle = theme.edge; ctx.lineWidth = 1; ctx.strokeRect(ox, oy, S, S);

  const all = st.robots;
  const c = sec(all), g = centroid(all);
  ctx.setLineDash([4, 4]); ctx.strokeStyle = theme.muted;
  ctx.beginPath(); ctx.arc(X(c.x), Y(c.y), c.r * S, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);

  if (st.p.visibility < 1.5) {
    ctx.globalAlpha = 0.07; ctx.fillStyle = theme.groups[0];
    for (const r of all) { ctx.beginPath(); ctx.arc(X(r.x), Y(r.y), st.p.visibility * S, 0, Math.PI * 2); ctx.fill(); }
    ctx.globalAlpha = 1;
  }
  ctx.globalAlpha = 0.35; ctx.strokeStyle = theme.groups[0]; ctx.lineWidth = 1;
  for (const r of all) { if (r.trail.length < 2) continue; ctx.beginPath(); r.trail.forEach((p, i) => (i ? ctx.lineTo(X(p.x), Y(p.y)) : ctx.moveTo(X(p.x), Y(p.y)))); ctx.stroke(); }
  ctx.globalAlpha = 1;

  for (const r of all) if (r.state === "move" && r.to) {
    ctx.setLineDash([2, 3]); ctx.strokeStyle = theme.groups[1];
    ctx.beginPath(); ctx.moveTo(X(r.x), Y(r.y)); ctx.lineTo(X(r.to.x), Y(r.to.y)); ctx.stroke(); ctx.setLineDash([]);
  }
  const rad = Math.max(3.5, Math.min(7, S / 70));
  const bad = theme.bad || theme.groups[4];
  for (const r of all) {
    const x = X(r.x), y = Y(r.y);
    if (r.crashed) {
      ctx.strokeStyle = theme.muted; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.moveTo(x - rad, y - rad); ctx.lineTo(x + rad, y + rad); ctx.moveTo(x + rad, y - rad); ctx.lineTo(x - rad, y + rad); ctx.stroke();
      continue;
    }
    if (r.fault === "byzantine") {
      const d = rad * 1.35;
      ctx.beginPath(); ctx.moveTo(x, y - d); ctx.lineTo(x + d, y); ctx.lineTo(x, y + d); ctx.lineTo(x - d, y); ctx.closePath();
      ctx.fillStyle = bad; ctx.fill(); ctx.strokeStyle = theme.bg; ctx.lineWidth = 1; ctx.stroke();
      continue;
    }
    ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fillStyle = r.state === "move" ? theme.groups[1] : theme.groups[0]; ctx.fill();
    ctx.strokeStyle = theme.bg; ctx.lineWidth = 1; ctx.stroke();
  }
  ctx.strokeStyle = theme.ink; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(X(g.x) - 5, Y(g.y)); ctx.lineTo(X(g.x) + 5, Y(g.y)); ctx.moveTo(X(g.x), Y(g.y) - 5); ctx.lineTo(X(g.x), Y(g.y) + 5); ctx.stroke();

  // diameter sparkline (log scale)
  const hist = st.history, sw = Math.min(160, w * 0.28), sh = 40, sx = w - sw - 10, sy = h - sh - 10;
  ctx.fillStyle = theme.bg; ctx.globalAlpha = 0.85; ctx.fillRect(sx - 4, sy - 16, sw + 8, sh + 20); ctx.globalAlpha = 1;
  ctx.fillStyle = theme.muted; ctx.font = `11px ${theme.font}`; ctx.textAlign = "left"; ctx.textBaseline = "top";
  ctx.fillText("diameter (log)", sx, sy - 14);
  if (hist.length > 1) {
    const lo = Math.log10(EPS), hi = Math.log10(Math.max(hist[0], EPS * 10));
    ctx.strokeStyle = theme.groups[0]; ctx.lineWidth = 1.5; ctx.beginPath();
    hist.forEach((d, i) => {
      const px = sx + (i / Math.max(1, hist.length - 1)) * sw;
      const py = sy + sh - ((Math.log10(Math.max(d, EPS)) - lo) / (hi - lo)) * sh;
      i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
    });
    ctx.stroke();
  }

  ctx.fillStyle = theme.ink; ctx.font = `13px ${theme.font}`; ctx.textAlign = "left"; ctx.textBaseline = "top";
  const label = st.done === "gathered" ? "gathered at one point" : st.done === "converged" ? `converged (diameter < ${EPS})` : st.done === "stalled" ? "stopped: robots cannot see each other" : st.done === "timeout" ? "time limit" : (st.p.sched === "async" ? `t = ${st.time.toFixed(1)}` : `round ${st.rounds}`);
  const faulty = all.some((r) => r.fault);
  ctx.fillText(`${label} · ${faulty ? "diameter of correct robots" : "diameter"} ${diameter(correct(all)).toFixed(3)}`, 10, 8);
}

// ---------- widget ----------
const opt = (obj, sel) => Object.entries(obj).map(([k, v]) => `<option value="${k}"${k === sel ? " selected" : ""}>${v}</option>`).join("");

export function initGathering(root) {
  root.innerHTML = `
    <div class="sim-layout">
      <div class="sim-stage">
        <div class="figure-frame sim-frame"><canvas role="img" aria-label="Gathering simulator"></canvas></div>
        <div class="sim-transport">
          <button type="button" class="btn btn-primary" data-act="play">Play</button>
          <button type="button" class="btn btn-quiet" data-act="reset">Reset</button>
          <button type="button" class="btn btn-quiet" data-act="new">New configuration</button>
          <label class="sim-speed">Speed <input type="range" min="-2" max="2" step="1" value="0" data-k="speed"> <output data-o="speed">1×</output></label>
        </div>
      </div>
      <form class="sim-controls" onsubmit="return false">
        <fieldset><legend>Robots</legend>
          <label>Robots <input type="range" min="3" max="40" value="14" data-k="n"> <output data-o="n">14</output></label>
          <label>Visibility <input type="range" min="0.1" max="1.5" step="0.05" value="1.5" data-k="visibility"> <output data-o="visibility">∞</output></label>
        </fieldset>
        <fieldset><legend>Model</legend>
          <label>Algorithm <select data-k="alg">${opt(ALGS, "cog")}</select></label>
          <label>Scheduler <select data-k="sched">${opt(SCHED, "ssync")}</select></label>
          <label>Movement <select data-k="move">${opt(MOVES, "rigid")}</select></label>
        </fieldset>
        <fieldset><legend>Faults</legend>
          <label>Type <select data-k="faults">${opt(FAULTS, "none")}</select></label>
          <label>Faulty robots <input type="range" min="1" max="6" value="2" data-k="f"> <output data-o="f">2</output></label>
        </fieldset>
      </form>
    </div>
    <div class="sim-metrics" aria-live="polite"></div>`;

  const canvas = root.querySelector("canvas");
  const ctx = canvas.getContext("2d");
  const ctl = (k) => root.querySelector(`[data-k="${k}"]`);
  const playBtn = root.querySelector('[data-act="play"]');
  let theme = readTheme(canvas), W = 0, H = 0, seed = 1 + Math.floor(Math.random() * 1e6);
  let st, playing = false, last = 0;

  const params = () => ({
    n: Number(ctl("n").value), visibility: Number(ctl("visibility").value),
    alg: ctl("alg").value, sched: ctl("sched").value, move: ctl("move").value, speed: 2 ** Number(ctl("speed").value),
    faults: ctl("faults").value, f: Number(ctl("f").value),
  });
  function render() {
    if (!st || !W) return;
    draw(ctx, st, theme, W, H);
    root.querySelector(".sim-metrics").innerHTML = `
      <div class="stat"><span>${st.p.sched === "async" ? "Time" : "Rounds"}</span><b>${st.p.sched === "async" ? st.time.toFixed(1) : st.rounds}</b></div>
      <div class="stat"><span>Activations</span><b>${st.activations}</b></div>
      <div class="stat"><span>${st.robots.some((r) => r.fault) ? "Diameter (correct robots)" : "Diameter"}</span><b>${diameter(correct(st.robots)).toFixed(4)}</b></div>
      <div class="stat"><span>Status</span><b>${st.done ? st.done : playing ? "running" : "paused"}</b></div>`;
    if (st.done && playing) setPlaying(false);
  }
  function setPlaying(p) { playing = p; playBtn.textContent = p ? "Pause" : st?.done ? "Replay" : "Play"; }
  function reset() { st = makeState(params(), seed); setPlaying(false); render(); }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = last ? Math.min(now - last, 64) : 16;
    last = now;
    if (!playing || document.hidden) return;
    const sdt = (dt / ROUND_MS) * params().speed;
    for (let i = 0; i < 4; i++) stepState(st, sdt / 4);
    render();
  }

  root.addEventListener("input", (e) => {
    const k = e.target.dataset.k;
    if (!k) return;
    const o = root.querySelector(`[data-o="${k}"]`);
    if (o) o.textContent = k === "speed" ? `${params().speed}×` : k === "visibility" ? (Number(e.target.value) >= 1.5 ? "∞" : e.target.value) : e.target.value;
    if (k === "visibility" || k === "alg" || k === "sched" || k === "move") { if (st) st.p = { ...params() }; render(); }
  });
  root.addEventListener("change", (e) => { if (["n", "faults", "f"].includes(e.target.dataset.k)) reset(); });
  root.addEventListener("click", (e) => {
    const act = e.target.closest("[data-act]")?.dataset.act;
    if (act === "play") { if (st.done) reset(); setPlaying(!playing); }
    if (act === "reset") reset();
    if (act === "new") { seed = 1 + Math.floor(Math.random() * 1e6); reset(); }
  });
  new MutationObserver(() => { theme = readTheme(canvas); render(); })
    .observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

  reset();
  fitCanvas(canvas, ctx, (w, h) => { W = w; H = h; render(); });
  requestAnimationFrame(frame);
}
