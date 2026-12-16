// The animation beside the profile on the home page: dispersion as the robots see it.
// The run is the real DFS-based algorithm; only what the team knows is drawn, and
// "Show the whole map" adds the rest of the graph faintly.
import { makeGraph, makeSim, step } from "./sim/dispersion-engine.js";
import { fitCanvas } from "./sim/dispersion-view.js";

const NODES = 15, MS_PER_MOVE = 620, HOLD_MS = 3600;
// The band is navy in light and dark mode, so these colours are the same in both.
const TEAL = "#5eead4", PALE = "#dbe7f5", WHITE = "#ffffff", AMBER = "#f59e0b", DARK = "#0b1a2e";

const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

export function initFigure(root) {
  const canvas = root.querySelector("canvas");
  const status = root.querySelector("[data-fig-status]");
  const mapBtn = root.querySelector("[data-fig-map]");
  const pauseBtn = root.querySelector("[data-fig-pause]");
  const newBtn = root.querySelector("[data-fig-new]");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let sim, team, font = "serif", W = 0, H = 0;
  let whole = false, ghost = 0;             // ghost: how visible the unknown part of the map is, 0 to 1
  let paused = false, visible = true, last = 0, holdUntil = 0;

  const place = (p) => ({ x: 34 + p.x * (W - 68), y: 46 + p.y * (H - 78) });
  const known = (v) => team.visited.has(v);

  function line(a, b, color, width, alpha, dash = []) {
    ctx.globalAlpha = alpha; ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    ctx.setLineDash([]); ctx.globalAlpha = 1;
  }
  function disc(x, y, r, color) { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
  function robot(x, y, r, color, look = 0) {
    disc(x, y, r, color);
    for (const side of [-1, 1]) disc(x + side * r * 0.36 + look * r * 0.16, y - r * 0.08, r * 0.17, DARK);
  }
  function label(s, x, y, size, color) {
    ctx.font = `bold ${Math.round(size)}px ${font}`; ctx.fillStyle = color;
    ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(s, x, y);
  }

  function draw() {
    if (!sim || !W) return;
    const { nodes, edges, adj } = sim.graph, r = Math.max(9, Math.min(13, W / 36)), move = team.move;
    ctx.clearRect(0, 0, W, H);

    // where the team is now
    let here = place(nodes[team.node]), look = 0;
    if (move) {
      const a = place(nodes[move.from]), b = place(nodes[move.to]), t = ease(move.t / move.dur);
      here = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      look = Math.sign(b.x - a.x);
    }
    if (!team.done) {
      const glow = ctx.createRadialGradient(here.x, here.y, 0, here.x, here.y, r * 8);
      glow.addColorStop(0, "rgba(219, 231, 245, .26)"); glow.addColorStop(1, "rgba(219, 231, 245, 0)");
      ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
    }

    // paths: walked, seen from both ends, or still unknown
    edges.forEach((e, i) => {
      const a = place(nodes[e.a]), b = place(nodes[e.b]);
      const walking = move && move.edge === i && move.forward;
      if (walking) line(place(nodes[move.from]), here, TEAL, 2.6, 0.75);
      if (sim.treeEdges.has(i) && !walking) line(a, b, TEAL, 2.6, 0.75);
      else if (known(e.a) && known(e.b)) line(a, b, PALE, 1.3, 0.4);
      else if (ghost > 0.02) line(a, b, PALE, 1.2, 0.32 * ghost);
    });

    // unexplored paths leaving the team's node
    if (!team.done && team.started) {
      const from = move ? move.from : team.node, a = place(nodes[from]);
      const fade = move ? Math.max(0, 1 - 2.5 * move.t / move.dur) : 1;
      if (fade > 0) for (const port of adj[from]) {
        if (known(port.to)) continue;
        const b = place(nodes[port.to]), d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        const at = (s) => ({ x: a.x + (b.x - a.x) / d * s, y: a.y + (b.y - a.y) / d * s });
        const end = Math.min(d, r * 4), q = at(end + r * 0.8);
        line(at(r), at(end), WHITE, 1.8, 0.9 * fade, [5, 4]);
        ctx.globalAlpha = fade; label("?", q.x, q.y, r * 1.3, WHITE); ctx.globalAlpha = 1;
      }
    }

    // nodes, and the robots that stayed
    nodes.forEach((n, v) => {
      const p = place(n), alpha = known(v) ? 1 : 0.5 * ghost;
      if (sim.occupant[v]) { robot(p.x, p.y, r, TEAL); return; }
      if (alpha < 0.02) return;
      ctx.globalAlpha = alpha; disc(p.x, p.y, r * 0.8, DARK);
      ctx.strokeStyle = PALE; ctx.lineWidth = 1.5; ctx.stroke(); ctx.globalAlpha = 1;
    });

    // the robots still walking, with their number
    if (!team.done) {
      robot(here.x, here.y - r * 1.1, r * 1.12, WHITE, look);
      disc(here.x + r * 1.15, here.y - r * 2, r * 0.78, AMBER);
      label(String(team.agents.length), here.x + r * 1.15, here.y - r * 2 + 1, r * 0.95, DARK);
    }
    const text = team.done ? "Every node has a robot" : `${sim.settled} of ${sim.n} nodes have a robot`;
    if (status && status.textContent !== text) status.textContent = text;
  }

  function newMap() {
    const seed = 1 + Math.floor(Math.random() * 1e6);
    sim = makeSim(makeGraph({ n: NODES, seed }), { sources: 1, seed });
    team = sim.movers[0];
    holdUntil = 0;
    // without motion: one still picture, halfway through the run
    if (reduced) while (!team.done && (sim.settled < NODES / 2 || team.move)) step(sim, 0.05);
    draw();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = last ? Math.min(now - last, 64) : 16;
    last = now;
    if (!visible || document.hidden) return;
    const target = whole ? 1 : 0, fading = Math.abs(target - ghost) > 0.005;
    ghost = fading && !reduced ? ghost + (target - ghost) * Math.min(1, dt / 180) : target;
    if (!paused && !reduced) {
      if (!team.done) step(sim, dt / MS_PER_MOVE);
      else if (!holdUntil) holdUntil = now + HOLD_MS;
      else if (now >= holdUntil) { newMap(); return; }
    }
    draw();
  }

  mapBtn?.addEventListener("click", () => {
    whole = !whole;
    mapBtn.textContent = whole ? "Show only what they see" : "Show the whole map";
  });
  pauseBtn?.addEventListener("click", () => {
    paused = !paused;
    pauseBtn.textContent = paused ? "Play" : "Pause";
  });
  newBtn?.addEventListener("click", newMap);
  if (reduced && pauseBtn) pauseBtn.hidden = true;

  const readFont = () => { font = getComputedStyle(canvas).fontFamily; };
  readFont();
  document.fonts?.ready.then(readFont);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; last = 0; }).observe(canvas);

  newMap();
  fitCanvas(canvas, ctx, (w, h) => { W = w; H = h; draw(); });
  requestAnimationFrame(frame);
}
