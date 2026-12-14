// Figure 1 on the home page: a looping animation with eight sub-figures.
import { makeGraph, makeSim, step, runToEnd } from "./sim/dispersion-engine.js";
import { drawDispersion, readTheme, fitCanvas } from "./sim/dispersion-view.js";
import { makeFaultSim, stepFaults, runFaultsToEnd } from "./sim/faults-engine.js";
import { drawFaults } from "./sim/faults-lab.js";
import { makeState, stepState, drawGathering, ROUND_MS } from "./sim/gathering.js";

// Each kind of sub-figure: how to build, advance, finish and draw it.
const DRIVERS = {
  dispersion: {
    make: (m, seed) => makeSim(makeGraph({ ...m.graph, seed }), { ...m.sim, seed }),
    step: (s, ms, m) => step(s, ms / m.msPerUnit),
    done: (s) => s.finishedAt !== null,
    end: runToEnd,
    draw: drawDispersion,
  },
  faults: {
    make: (m, seed) => makeFaultSim(makeGraph({ ...m.graph, weights: "none", seed }), { ...m.sim, seed }),
    step: (s, ms, m) => stepFaults(s, ms / m.msPerUnit),
    done: (s) => !!s.status,
    end: runFaultsToEnd,
    draw: drawFaults,
  },
  gathering: {
    make: (m, seed) => makeState({ ...m.params }, seed),
    step: (s, ms) => { for (let i = 0; i < 4; i++) stepState(s, ms / ROUND_MS / 4); },
    done: (s) => !!s.done,
    end: (s) => { let g = 0; while (!s.done && g++ < 20000) stepState(s, 0.05); },
    draw: drawGathering,
  },
};

const GATHER = { n: 12, visibility: 1.5, alg: "cog", sched: "ssync", move: "rigid", faults: "none", f: 0 };

export const MODES = [
  {
    kind: "dispersion", tab: "(a) Rooted dispersion", title: "Rooted dispersion.",
    text: "All agents start at one node (ringed) and move together along a depth-first traversal. At every empty node the agent with the smallest ID settles, until each node holds exactly one agent.",
    graph: { family: "random", n: 15, weights: "none" }, sim: { sources: 1, algorithm: "dfs" }, msPerUnit: 520,
  },
  {
    kind: "dispersion", tab: "(b) Weighted dispersion", title: "Weighted dispersion.",
    text: "The same traversal on a graph whose edges have lengths. Agents move at unit speed, so long edges take longer, and the cost that matters is the total distance travelled by all agents.",
    graph: { family: "random", n: 15, weights: "euclidean" }, sim: { sources: 1, algorithm: "dfs" }, msPerUnit: 190,
  },
  {
    kind: "dispersion", tab: "(c) Multi-source", title: "Multi-source dispersion.",
    text: "Agents start in three groups at different nodes. Each group runs its own traversal and settles agents only on nodes that are still empty.",
    graph: { family: "random", n: 15, weights: "none" }, sim: { sources: 3, algorithm: "dfs" }, msPerUnit: 520,
  },
  {
    kind: "dispersion", tab: "(d) Global baseline", title: "Nearest empty node.",
    text: "For comparison, a global baseline: each agent knows the whole weighted graph and walks a shortest path to the nearest unclaimed node. Local algorithms are measured against costs like this.",
    graph: { family: "random", n: 15, weights: "euclidean" }, sim: { sources: 1, algorithm: "greedy" }, msPerUnit: 190,
  },
  {
    kind: "faults", tab: "(e) Crash faults", title: "Dispersion with crash faults.",
    text: "Two agents crash (✕) at random moments and stop for good. Every travelling agent carries the traversal state itself, so the survivors still disperse.",
    graph: { family: "random", n: 15 }, sim: { faults: "crash", f: 2, algorithm: "verifying" }, msPerUnit: 560,
  },
  {
    kind: "faults", tab: "(f) Byzantine agents", title: "Dispersion with Byzantine agents.",
    text: "Two Byzantine agents (◆) run ahead and squat on empty nodes, pretending to be settled. Honest agents trust only agents they settled themselves, so they settle next to the squatters and still disperse.",
    graph: { family: "random", n: 15 }, sim: { faults: "byzantine", f: 2, algorithm: "verifying" }, msPerUnit: 560,
  },
  {
    kind: "gathering", tab: "(g) Gathering", title: "Gathering at the centre of gravity.",
    text: "Robots in the plane repeat Look–Compute–Move. Each activated robot moves to the centre of gravity (+) of the robots it sees, and the swarm converges to one point.",
    params: GATHER,
  },
  {
    kind: "gathering", tab: "(h) Gathering with crashes", title: "Gathering with crashed robots.",
    text: "The same rule when two robots crash (✕) and stop for good. The correct robots still converge, to a point dictated by where the crashed robots stopped.",
    params: { ...GATHER, faults: "crash", f: 2 },
  },
];

const HOLD_MS = 3500;

export function initFigure(root) {
  const canvas = root.querySelector("canvas");
  const caption = root.querySelector("[data-fig-caption]");
  const tabs = root.querySelector("[data-fig-tabs]");
  const pauseBtn = root.querySelector("[data-fig-pause]");
  const newBtn = root.querySelector("[data-fig-new]");
  const openLink = root.querySelector("[data-fig-open]");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // The runs change on their own until the visitor picks one; they wait while the pointer is on the figure.
  let mode = 0, sim, theme = readTheme(canvas), auto = true, paused = false, visible = true, hovering = false;
  let last = 0, holdUntil = 0, W = 0, H = 0;
  const driver = () => DRIVERS[MODES[mode].kind];

  const render = () => { if (sim && W) driver().draw(ctx, sim, theme, W, H); };

  function start(i) {
    mode = i;
    const m = MODES[mode];
    sim = driver().make(m, 1 + Math.floor(Math.random() * 1e6));
    holdUntil = 0;
    caption.innerHTML = `<b>Figure 1:</b> <i>${m.title}</i> ${m.text}`;
    if (openLink) openLink.href = `simulators.html#${m.kind}`;
    tabs.querySelectorAll("button").forEach((b, j) => b.setAttribute("aria-selected", String(j === mode)));
    if (reduced) driver().end(sim);
    render();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = last ? Math.min(now - last, 64) : 16;
    last = now;
    if (paused || !visible || document.hidden || reduced) return;
    if (driver().done(sim)) {
      if (!holdUntil) holdUntil = now + HOLD_MS;
      if (hovering) holdUntil = Math.max(holdUntil, now + 600);
      else if (now >= holdUntil) start(auto ? (mode + 1) % MODES.length : mode);
      return;
    }
    driver().step(sim, dt, MODES[mode]);
    render();
  }

  tabs.innerHTML = MODES.map((m, i) =>
    `<li><button type="button" class="fig-tab" role="tab" aria-selected="${i === 0}" data-i="${i}">${m.tab}</button></li>`).join("");
  tabs.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-i]");
    if (!b) return;
    auto = false;   // the visitor picked a sub-figure: stop rotating
    start(Number(b.dataset.i));
  });
  pauseBtn?.addEventListener("click", () => {
    paused = !paused;
    pauseBtn.textContent = paused ? "Play" : "Pause";
    pauseBtn.setAttribute("aria-pressed", String(paused));
  });
  newBtn?.addEventListener("click", () => start(mode));
  root.addEventListener("pointerenter", () => { hovering = true; });
  root.addEventListener("pointerleave", () => { hovering = false; });
  if (reduced && pauseBtn) pauseBtn.hidden = true;

  new MutationObserver(() => { theme = readTheme(canvas); render(); })
    .observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; last = 0; }).observe(canvas);
  document.fonts?.ready.then(() => { theme = readTheme(canvas); render(); });

  start(0);
  fitCanvas(canvas, ctx, (w, h) => { W = w; H = h; render(); });
  requestAnimationFrame(frame);
}
