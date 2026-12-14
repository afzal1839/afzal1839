// Dispersion Lab: the interactive simulator on simulators.html.
import { FAMILIES, WEIGHTS, ALGORITHMS, makeGraph, makeSim, step, stepEvent, runToEnd, metrics } from "./dispersion-engine.js";
import { drawDispersion, readTheme, fitCanvas } from "./dispersion-view.js";

const opt = (obj, sel) => Object.entries(obj).map(([k, v]) => `<option value="${k}"${k === sel ? " selected" : ""}>${v}</option>`).join("");

export function initDispersionLab(root) {
  root.innerHTML = `
    <div class="sim-layout">
      <div class="sim-stage">
        <div class="figure-frame sim-frame"><canvas role="img" aria-label="Dispersion simulator"></canvas></div>
        <div class="sim-transport">
          <button type="button" class="btn btn-primary" data-act="play">Play</button>
          <button type="button" class="btn btn-quiet" data-act="step">Step</button>
          <button type="button" class="btn btn-quiet" data-act="reset">Reset</button>
          <button type="button" class="btn btn-quiet" data-act="end">Run to end</button>
          <label class="sim-speed">Speed <input type="range" min="-2" max="2" step="1" value="0" data-k="speed"> <output data-o="speed">1×</output></label>
        </div>
      </div>
      <form class="sim-controls" onsubmit="return false">
        <fieldset><legend>Graph</legend>
          <label>Family <select data-k="family">${opt(FAMILIES, "random")}</select></label>
          <label>Nodes <input type="range" min="6" max="40" value="16" data-k="n"> <output data-o="n">16</output></label>
          <label>Edges <select data-k="weights">${opt(WEIGHTS, "none")}</select></label>
          <button type="button" class="btn btn-quiet" data-act="newgraph">New graph</button>
        </fieldset>
        <fieldset><legend>Agents</legend>
          <label>Agents <input type="range" min="1" max="16" value="16" data-k="agents"> <output data-o="agents">16</output></label>
          <label>Sources <input type="range" min="1" max="5" value="1" data-k="sources"> <output data-o="sources">1</output></label>
          <label>Algorithm <select data-k="algorithm">${opt(ALGORITHMS, "dfs")}</select></label>
        </fieldset>
        <fieldset><legend>Show</legend>
          <label class="check"><input type="checkbox" data-k="ports"> Port numbers</label>
          <label class="check"><input type="checkbox" data-k="ids" checked> Agent IDs</label>
        </fieldset>
      </form>
    </div>
    <div class="sim-metrics" aria-live="polite"></div>
    <div class="sim-log">
      <div class="sim-log-head">
        <span class="eyebrow">Run log</span>
        <span><button type="button" class="linkish small" data-act="compare">Compare both algorithms on this graph</button>
        · <button type="button" class="linkish small" data-act="clearlog">Clear</button></span>
      </div>
      <table><thead><tr><th>Algorithm</th><th>Graph</th><th>n</th><th>k</th><th>Sources</th><th>Time</th><th>Moves</th><th>Distance</th><th>Max / agent</th></tr></thead><tbody></tbody></table>
    </div>`;

  const canvas = root.querySelector("canvas");
  const ctx = canvas.getContext("2d");
  const $ = (s) => root.querySelector(s);
  const ctl = (k) => root.querySelector(`[data-k="${k}"]`);
  const out = (k, v) => { const o = root.querySelector(`[data-o="${k}"]`); if (o) o.textContent = v; };
  const playBtn = $('[data-act="play"]');
  const tbody = $(".sim-log tbody");

  let theme = readTheme(canvas), W = 0, H = 0;
  let graphSeed = 1 + Math.floor(Math.random() * 1e6);
  let graph, sim, playing = false, last = 0, logged = false;

  const settings = () => ({
    family: ctl("family").value, n: Number(ctl("n").value), weights: ctl("weights").value,
    agents: Number(ctl("agents").value), sources: Number(ctl("sources").value), algorithm: ctl("algorithm").value,
    ports: ctl("ports").checked, ids: ctl("ids").checked, speed: 2 ** Number(ctl("speed").value),
  });

  function render() {
    if (!sim || !W) return;
    const s = settings();
    drawDispersion(ctx, sim, theme, W, H, { ports: s.ports, ids: s.ids });
    const m = metrics(sim);
    $(".sim-metrics").innerHTML = `
      <div class="stat"><span>Settled</span><b>${m.settled} / ${m.agents}</b></div>
      <div class="stat"><span>${graph.weighted ? "Time (distance units)" : "Time (rounds)"}</span><b>${fmt(m.time)}</b></div>
      <div class="stat"><span>Edge traversals</span><b>${m.moves}</b></div>
      <div class="stat"><span>Total distance</span><b>${m.distance}</b></div>
      <div class="stat"><span>Max distance / agent</span><b>${m.maxDistance}</b></div>`;
    if (m.done && !logged) { logged = true; log(sim); setPlaying(false); }
  }
  const fmt = (x) => (Math.abs(x - Math.round(x)) < 0.05 ? String(Math.round(x)) : x.toFixed(1));

  function log(s) {
    const m = metrics(s), st = settings();
    const row = document.createElement("tr");
    row.innerHTML = `<td>${ALGORITHMS[s.algorithm].split(" (")[0]}</td><td>${FAMILIES[st.family].split(" (")[0]}${s.graph.weighted ? ", " + WEIGHTS[st.weights].toLowerCase() : ""}</td>
      <td>${m.nodes}</td><td>${m.agents}</td><td>${s.sources.length}</td><td>${fmt(m.time)}</td><td>${m.moves}</td><td>${m.distance}</td><td>${m.maxDistance}</td>`;
    tbody.prepend(row);
    while (tbody.children.length > 10) tbody.lastElementChild.remove();
  }

  function newGraph() {
    const s = settings();
    graph = makeGraph({ family: s.family, n: s.n, weights: s.weights, seed: graphSeed });
    const n = graph.nodes.length;
    ctl("agents").max = String(n);
    if (Number(ctl("agents").value) > n || ctl("agents").dataset.touched !== "1") ctl("agents").value = String(n);
    out("agents", ctl("agents").value);
    reset();
  }

  function reset() {
    const s = settings();
    sim = makeSim(graph, { agents: s.agents, sources: s.sources, algorithm: s.algorithm, seed: graphSeed });
    logged = false;
    setPlaying(false);
    render();
  }

  function setPlaying(p) {
    playing = p;
    playBtn.textContent = p ? "Pause" : (sim && sim.finishedAt !== null ? "Replay" : "Play");
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = last ? Math.min(now - last, 64) : 16;
    last = now;
    if (!playing || document.hidden) return;
    const unit = graph.weighted ? 200 : 520;
    step(sim, (dt / unit) * settings().speed);
    render();
  }

  root.addEventListener("input", (e) => {
    const k = e.target.dataset.k;
    if (!k) return;
    if (e.target.type === "range") out(k, k === "speed" ? `${settings().speed}×` : e.target.value);
    if (k === "agents") e.target.dataset.touched = "1";
    if (k === "n") return;                      // rebuild on change, not on every drag step
    if (k === "agents" || k === "sources") reset();
    if (k === "ports" || k === "ids") render();
  });
  root.addEventListener("change", (e) => {
    const k = e.target.dataset.k;
    if (k === "family" || k === "weights" || k === "n") newGraph();
    if (k === "algorithm") reset();
  });
  root.addEventListener("click", (e) => {
    const act = e.target.closest("[data-act]")?.dataset.act;
    if (!act) return;
    if (act === "play") {
      if (sim.finishedAt !== null) reset();
      setPlaying(!playing);
    }
    if (act === "step") { setPlaying(false); stepEvent(sim); render(); }
    if (act === "reset") reset();
    if (act === "end") { setPlaying(false); runToEnd(sim); render(); }
    if (act === "newgraph") { graphSeed = 1 + Math.floor(Math.random() * 1e6); newGraph(); }
    if (act === "clearlog") tbody.innerHTML = "";
    if (act === "compare") {
      const s = settings();
      Object.keys(ALGORITHMS).forEach((alg) => {
        const t = makeSim(graph, { agents: s.agents, sources: s.sources, algorithm: alg, seed: graphSeed });
        runToEnd(t);
        log(t);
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
