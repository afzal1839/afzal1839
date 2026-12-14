// Fault-Tolerant Dispersion lab (simulators.html#faults) and its canvas drawing.
import { FAMILIES, makeGraph } from "./dispersion-engine.js";
import { FAULTS, FT_ALGS, maxFaults, makeFaultSim, stepFaults, stepRound, runFaultsToEnd, faultMetrics } from "./faults-engine.js";
import { readTheme, fitCanvas } from "./dispersion-view.js";

const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

function cross(ctx, x, y, s, color, width = 2) {
  ctx.strokeStyle = color; ctx.lineWidth = width;
  ctx.beginPath(); ctx.moveTo(x - s, y - s); ctx.lineTo(x + s, y + s); ctx.moveTo(x + s, y - s); ctx.lineTo(x - s, y + s); ctx.stroke();
}

export function drawFaults(ctx, sim, theme, w, h, opts = {}) {
  const { nodes, edges } = sim.graph;
  const top = 18;
  const pad = Math.max(16, Math.min(w, h) * 0.06);
  const X = (p) => pad + p.x * (w - 2 * pad);
  const Y = (p) => pad + top + p.y * (h - 2 * pad - top);
  const r = Math.max(6.5, Math.min(13, Math.min(w, h) / (Math.sqrt(nodes.length) * 4.2)));
  const good = theme.groups[0], bad = theme.bad || theme.groups[4];
  const frac = sim.status ? 0 : ease(Math.max(0, Math.min(1, sim.t - (sim.round - 1))));
  const at = (mv, node) => {
    if (!mv) return { x: X(nodes[node]), y: Y(nodes[node]) };
    const a = nodes[mv.from], b = nodes[mv.to];
    return { x: X(a) + (X(b) - X(a)) * frac, y: Y(a) + (Y(b) - Y(a)) * frac };
  };

  ctx.fillStyle = theme.bg; ctx.fillRect(0, 0, w, h);
  edges.forEach((e, i) => {
    const tree = sim.treeEdges.has(i);
    ctx.beginPath(); ctx.moveTo(X(nodes[e.a]), Y(nodes[e.a])); ctx.lineTo(X(nodes[e.b]), Y(nodes[e.b]));
    ctx.strokeStyle = tree ? good : theme.edge; ctx.globalAlpha = tree ? 0.55 : 1; ctx.lineWidth = tree ? 2.6 : 1.4; ctx.stroke();
    ctx.globalAlpha = 1;
  });

  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.font = `bold ${Math.round(r * 0.95)}px ${theme.font}`;
  nodes.forEach((p, v) => {
    const s = sim.settler[v];
    const dead = s !== null && sim.agents[s - 1].status === "crashed";
    ctx.beginPath(); ctx.arc(X(p), Y(p), r, 0, Math.PI * 2);
    if (s !== null) {
      ctx.fillStyle = dead ? theme.muted : good; ctx.fill();
      ctx.lineWidth = 1.5; ctx.strokeStyle = dead ? theme.muted : good; ctx.stroke();
      if (dead) cross(ctx, X(p), Y(p), r * 0.45, theme.bg);
      else if (opts.ids !== false) { ctx.fillStyle = theme.bg; ctx.fillText(String(s), X(p), Y(p) + 1); }
    } else {
      ctx.fillStyle = theme.bg; ctx.fill();
      const blocked = sim.blocked.has(v);
      ctx.lineWidth = blocked ? 2 : 1.5; ctx.strokeStyle = blocked ? bad : theme.muted;
      if (blocked) ctx.setLineDash([3, 2]);
      ctx.stroke(); ctx.setLineDash([]);
    }
  });
  const rp = nodes[sim.root];
  ctx.beginPath(); ctx.arc(X(rp), Y(rp), r + 4.5, 0, Math.PI * 2);
  ctx.strokeStyle = theme.ink; ctx.lineWidth = 1.3; ctx.setLineDash([3, 3]); ctx.stroke(); ctx.setLineDash([]);

  // agents that crashed while travelling
  sim.bodies.forEach((b) => { const p = nodes[b.node]; cross(ctx, X(p) - r * 1.15, Y(p) + r * 1.15, r * 0.35, theme.muted, 1.8); });

  // Byzantine agents: diamonds
  const D = r * 0.85;
  sim.byz.forEach((b) => {
    const { x, y } = at(b.move, b.node);
    const cx = x + r * 1.0, cy = y + r * 1.0;
    ctx.beginPath(); ctx.moveTo(cx, cy - D); ctx.lineTo(cx + D, cy); ctx.lineTo(cx, cy + D); ctx.lineTo(cx - D, cy); ctx.closePath();
    ctx.fillStyle = bad; ctx.fill(); ctx.strokeStyle = theme.bg; ctx.lineWidth = 1; ctx.stroke();
  });

  // the travelling group
  const G = sim.group;
  if (G.members.length) {
    const { x, y } = at(G.move, G.node);
    const R = r * 0.95, off = R * 0.9;
    ctx.beginPath(); ctx.arc(x + off, y - off, R, 0, Math.PI * 2);
    ctx.fillStyle = G.lost ? bad : theme.ink; ctx.fill();
    ctx.fillStyle = theme.bg; ctx.font = `bold ${Math.round(R * 0.95)}px ${theme.font}`;
    ctx.fillText(G.lost ? "?" : String(G.members.length), x + off, y - off + 1);
  }

  ctx.textAlign = "left"; ctx.textBaseline = "top";
  ctx.font = `${Math.round(Math.max(11, Math.min(14, r * 1.05)))}px ${theme.font}`;
  ctx.fillStyle = sim.status === "failed" ? bad : theme.ink;
  const m = faultMetrics(sim);
  const head = sim.status === "dispersed" ? "dispersed" : sim.status === "failed" ? "failed" : `round ${m.rounds} · settled ${m.settled} / ${m.live} non-faulty`;
  const tail = sim.faults === "crash" ? ` · crashed ${m.crashed}` : ` · Byzantine ${sim.f}`;
  ctx.fillText(head + tail, 10, 8);
}

const opt = (obj, sel) => Object.entries(obj).map(([k, v]) => `<option value="${k}"${k === sel ? " selected" : ""}>${v}</option>`).join("");

export function initFaultsLab(root) {
  root.innerHTML = `
    <div class="sim-layout">
      <div class="sim-stage">
        <div class="figure-frame sim-frame"><canvas role="img" aria-label="Fault-tolerant dispersion simulator"></canvas></div>
        <div class="sim-transport">
          <button type="button" class="btn btn-primary" data-act="play">Play</button>
          <button type="button" class="btn btn-quiet" data-act="step">Step round</button>
          <button type="button" class="btn btn-quiet" data-act="reset">Reset</button>
          <button type="button" class="btn btn-quiet" data-act="end">Run to end</button>
          <label class="sim-speed">Speed <input type="range" min="-2" max="2" step="1" value="0" data-k="speed"> <output data-o="speed">1×</output></label>
        </div>
        <p class="sim-legend small muted">
          <span class="key key-good"></span> settled agent ·
          <span class="key key-dead">✕</span> crashed agent ·
          <span class="key key-byz"></span> Byzantine agent ·
          <span class="key key-blocked"></span> node skipped because something was there ·
          black disc: travelling group (count)
        </p>
      </div>
      <form class="sim-controls" onsubmit="return false">
        <fieldset><legend>Graph</legend>
          <label>Family <select data-k="family">${opt(FAMILIES, "random")}</select></label>
          <label>Nodes <input type="range" min="8" max="30" value="16" data-k="n"> <output data-o="n">16</output></label>
          <button type="button" class="btn btn-quiet" data-act="newgraph">New graph</button>
        </fieldset>
        <fieldset><legend>Faults</legend>
          <label>Type <select data-k="faults">${opt(FAULTS, "crash")}</select></label>
          <label>Faulty agents <input type="range" min="1" max="5" value="2" data-k="f"> <output data-o="f">2</output></label>
          <label>Algorithm <select data-k="algorithm">${opt(FT_ALGS, "trusting")}</select></label>
        </fieldset>
      </form>
    </div>
    <div class="sim-outcome" aria-live="polite"></div>
    <div class="sim-metrics sim-metrics-4"></div>
    <div class="sim-log">
      <div class="sim-log-head">
        <span class="eyebrow">Experiments</span>
        <span><button type="button" class="linkish small" data-act="trials">Success rate over 100 random graphs</button>
        · <button type="button" class="linkish small" data-act="compare">Compare both algorithms on this graph</button>
        · <button type="button" class="linkish small" data-act="clearlog">Clear</button></span>
      </div>
      <table><thead><tr><th>Algorithm</th><th>Faults</th><th>Graph</th><th>n</th><th>f</th><th>Runs</th><th>Dispersed</th><th>Rounds (avg)</th></tr></thead><tbody></tbody></table>
    </div>`;

  const canvas = root.querySelector("canvas");
  const ctx = canvas.getContext("2d");
  const $ = (s) => root.querySelector(s);
  const ctl = (k) => root.querySelector(`[data-k="${k}"]`);
  const out = (k, v) => { const o = root.querySelector(`[data-o="${k}"]`); if (o) o.textContent = v; };
  const playBtn = $('[data-act="play"]');
  const tbody = $(".sim-log tbody");

  let theme = readTheme(canvas), W = 0, H = 0;
  let seed = 1 + Math.floor(Math.random() * 1e6);
  let graph, sim, playing = false, last = 0, logged = false;

  const settings = () => ({
    family: ctl("family").value, n: Number(ctl("n").value), faults: ctl("faults").value,
    f: Number(ctl("f").value), algorithm: ctl("algorithm").value, speed: 2 ** Number(ctl("speed").value),
  });
  const short = (alg) => FT_ALGS[alg].split(" (")[0];

  function render() {
    if (!sim || !W) return;
    drawFaults(ctx, sim, theme, W, H);
    const m = faultMetrics(sim);
    $(".sim-metrics").innerHTML = `
      <div class="stat"><span>Rounds</span><b>${m.rounds}</b></div>
      <div class="stat"><span>Faulty agents</span><b>${sim.f} of ${sim.n}</b></div>
      <div class="stat"><span>Settled non-faulty</span><b>${m.settled} / ${m.live}</b></div>
      <div class="stat"><span>${sim.faults === "crash" ? "Crashed so far" : "Nodes skipped"}</span><b>${sim.faults === "crash" ? m.crashed : m.blocked}</b></div>`;
    $(".sim-outcome").innerHTML = m.status
      ? `<p class="${m.status === "failed" ? "outcome-bad" : "outcome-good"}"><b>${m.status === "failed" ? "Failed" : "Dispersed"}:</b> ${m.reason}.</p>`
      : "";
    if (m.status && !logged) { logged = true; logRow(short(sim.algorithm), 1, m.status === "dispersed" ? 1 : 0, m.rounds); setPlaying(false); }
  }

  function logRow(alg, runs, ok, rounds) {
    const s = settings();
    const row = document.createElement("tr");
    row.innerHTML = `<td>${alg}</td><td>${FAULTS[s.faults]}</td><td>${FAMILIES[s.family].split(" (")[0]}</td><td>${graph.nodes.length}</td><td>${s.f}</td>
      <td>${runs}</td><td>${runs === 1 ? (ok ? "yes" : "no") : `${Math.round((100 * ok) / runs)}%`}</td><td>${Math.round(rounds)}</td>`;
    tbody.prepend(row);
    while (tbody.children.length > 12) tbody.lastElementChild.remove();
  }

  function newGraph() {
    const s = settings();
    graph = makeGraph({ family: s.family, n: s.n, weights: "none", seed });
    ctl("f").max = String(maxFaults(graph.nodes.length));
    if (Number(ctl("f").value) > maxFaults(graph.nodes.length)) ctl("f").value = ctl("f").max;
    out("f", ctl("f").value);
    reset();
  }
  function reset() {
    const s = settings();
    sim = makeFaultSim(graph, { faults: s.faults, f: s.f, algorithm: s.algorithm, seed });
    logged = false; setPlaying(false); render();
  }
  function setPlaying(p) { playing = p; playBtn.textContent = p ? "Pause" : sim?.status ? "Replay" : "Play"; }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = last ? Math.min(now - last, 64) : 16;
    last = now;
    if (!playing || document.hidden) return;
    stepFaults(sim, (dt / 560) * settings().speed);
    render();
  }

  root.addEventListener("input", (e) => {
    const k = e.target.dataset.k;
    if (!k) return;
    if (e.target.type === "range") out(k, k === "speed" ? `${settings().speed}×` : e.target.value);
    if (k === "f") reset();
  });
  root.addEventListener("change", (e) => {
    const k = e.target.dataset.k;
    if (k === "family" || k === "n") newGraph();
    if (k === "faults" || k === "algorithm") reset();
  });
  root.addEventListener("click", (e) => {
    const act = e.target.closest("[data-act]")?.dataset.act;
    if (!act) return;
    const s = settings();
    if (act === "play") { if (sim.status) reset(); setPlaying(!playing); }
    if (act === "step") { setPlaying(false); stepRound(sim); render(); }
    if (act === "reset") reset();
    if (act === "end") { setPlaying(false); runFaultsToEnd(sim); render(); }
    if (act === "newgraph") { seed = 1 + Math.floor(Math.random() * 1e6); newGraph(); }
    if (act === "clearlog") tbody.innerHTML = "";
    if (act === "compare") {
      Object.keys(FT_ALGS).forEach((alg) => {
        const t = makeFaultSim(graph, { faults: s.faults, f: s.f, algorithm: alg, seed });
        runFaultsToEnd(t);
        const m = faultMetrics(t);
        logRow(short(alg), 1, m.status === "dispersed" ? 1 : 0, m.rounds);
      });
    }
    if (act === "trials") {
      const RUNS = 100, base = 1 + Math.floor(Math.random() * 1e6);
      Object.keys(FT_ALGS).forEach((alg) => {
        let ok = 0, rounds = 0;
        for (let i = 0; i < RUNS; i++) {
          const g = makeGraph({ family: s.family, n: s.n, weights: "none", seed: base + i });
          const t = makeFaultSim(g, { faults: s.faults, f: s.f, algorithm: alg, seed: base + i });
          runFaultsToEnd(t);
          const m = faultMetrics(t);
          if (m.status === "dispersed") ok++;
          rounds += m.rounds;
        }
        logRow(short(alg), RUNS, ok, rounds / RUNS);
      });
    }
  });

  new MutationObserver(() => { theme = readTheme(canvas); render(); })
    .observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  document.fonts?.ready.then(() => { theme = readTheme(canvas); render(); });

  newGraph();
  fitCanvas(canvas, ctx, (w, h) => { W = w; H = h; render(); });
  requestAnimationFrame(frame);
}
