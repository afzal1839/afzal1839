// The puzzle page: draws what the agents can see, takes moves, and compares the finished run.
import { LEVELS, makePuzzle, newRun, move, isDone, openPorts, knownPaths, pathTo } from "./puzzle-engine.js";

const STORE = "dispersionPuzzle";
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const addDays = (day, n) => { const [y, m, d] = day.split("-").map(Number); return iso(new Date(y, m - 1, d + n)); };
const longDate = (day) => { const [y, m, d] = day.split("-").map(Number); return new Date(y, m - 1, d).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }); };
// a near miss must not round down to a perfect 1.00
const times = (cost, best) => `${(cost === best ? 1 : Math.max(1.01, cost / best)).toFixed(2)}×`;
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

// Which puzzle the address asks for: ?day=2026-12-16, ?level=large&seed=42, or today's.
function fromAddress() {
  const q = new URLSearchParams(location.search);
  const today = iso(new Date());
  const seed = Number(q.get("seed"));
  if (Number.isInteger(seed) && seed > 0 && seed < 1e9) return { seed, level: Object.hasOwn(LEVELS, q.get("level")) ? q.get("level") : "medium" };
  const day = q.get("day") || "";
  // a friend's link may be one time zone ahead; anything later than that opens today's puzzle
  const ok = /^20\d\d-\d\d-\d\d$/.test(day) && addDays(day, 0) === day && day <= addDays(today, 1);
  return { day: ok ? day : today, level: "medium" };
}

function readStore() {
  try { const s = JSON.parse(localStorage.getItem(STORE)); return s && typeof s.days === "object" && s.days ? s : { days: {} }; } catch { return { days: {} }; }
}
function writeStore(s) { try { localStorage.setItem(STORE, JSON.stringify(s)); } catch { /* private mode */ } }

export function initPuzzle(root) {
  root.innerHTML = `
    <div class="sim-layout">
      <div class="sim-stage">
        <p class="pz-status" aria-live="polite"></p>
        <div class="figure-frame pz-frame"></div>
      </div>
      <div class="pz-side">
        <dl class="pz-numbers">
          <div><dt>Still with you</dt><dd data-n="group"></dd></div>
          <div><dt>Distance so far</dt><dd data-n="cost"></dd></div>
        </dl>
        <div class="pz-moves"></div>
        <div class="pz-tools">
          <button type="button" class="btn btn-quiet" data-act="restart">Start over</button>
          <label>New practice puzzle
            <span class="pz-new"><select data-k="level" aria-label="Size">${Object.entries(LEVELS).map(([k, l]) => `<option value="${k}"${k === "medium" ? " selected" : ""}>${l.name}: ${l.k} agents, ${l.n} nodes</option>`).join("")}</select>
            <button type="button" class="btn btn-quiet" data-act="practice">Go</button></span></label>
          <button type="button" class="linkish small" data-act="today" hidden>Back to today's puzzle</button>
        </div>
      </div>
    </div>
    <div class="pz-result" hidden tabindex="-1"></div>`;

  const $ = (s) => root.querySelector(s);
  const frame = $(".pz-frame"), status = $(".pz-status"), moves = $(".pz-moves"), result = $(".pz-result");
  const narrow = matchMedia("(max-width: 640px)"), calm = matchMedia("(prefers-reduced-motion: reduce)");
  let want, puzzle, run, tries, shown, saved;

  // ---------- which puzzle ----------
  function open(next, push) {
    want = next;
    puzzle = makePuzzle(want.day ? Number(want.day.replaceAll("-", "")) : want.seed, want.level);
    tries = (want.day && readStore().days[want.day]?.tries) || 0;
    if (push) history.pushState(null, "", want.day ? (want.day === iso(new Date()) ? location.pathname : `?day=${want.day}`) : `?level=${want.level}&seed=${want.seed}`);
    const title = document.getElementById("puzzle_title");
    if (title) title.textContent = want.day ? `Puzzle for ${longDate(want.day)}` : `Practice puzzle (${LEVELS[want.level].name.toLowerCase()})`;
    $('[data-k="level"]').value = want.level;
    $('[data-act="today"]').hidden = want.day === iso(new Date());
    restart();
  }
  function restart() { run = newRun(puzzle); shown = null; saved = false; result.hidden = true; draw(); say(); }

  // A try counts from its first move, so leaving half-way does not make the next one a first try.
  function countTry() {
    tries++;
    if (!want.day) return;
    const s = readStore();
    s.days[want.day] = { ...s.days[want.day], tries };
    writeStore(s);
  }

  // ---------- moves ----------
  function go(path) {
    if (isDone(run) || !path.length) return;
    if (run.moves === 0) countTry();
    const before = run.settled.length, start = run.at, group = run.group, cost = run.cost, trail = [start];
    for (const v of path) { if (isDone(run)) break; move(run, v); trail.push(v); }
    if (isDone(run)) finish();
    draw(trail);
    say(run.settled.length > before ? { group, paid: run.cost - cost } : { group, paid: run.cost - cost, back: true });
    if (isDone(run)) result.focus({ preventScroll: true });
  }
  // "v:u" crosses the unexplored edge from v to u, after walking to v; "v" only walks to v.
  function goTo(target) {
    const [v, u] = target.split(":").map(Number);
    const path = v === run.at ? [] : pathTo(knownPaths(run), v);
    go(u >= 0 ? [...path, u] : path);
  }

  function say(last) {
    if (isDone(run)) { status.innerHTML = `<b>Dispersed at ${times(run.cost, puzzle.best.cost)} the best distance.</b> The comparison is below.`; return; }
    const here = `Choose an edge: it costs its length × ${run.group}, because ${run.group} agents will walk it.`;
    status.innerHTML = !last ? `Agent 1 has settled at the start. ${here}`
      : last.back ? `Walked back: ${plural(last.group, "agent")}, cost ${last.paid}. Still with you: ${run.group}.`
      : `Agent ${run.settled.length} settled here; that step cost ${last.paid}. Still with you: ${run.group}.`;
  }

  // ---------- drawing ----------
  function layout() {
    // portrait on phones: the graph is turned so its long side runs down the screen
    const tall = narrow.matches, W = tall ? 440 : 880, H = tall ? 600 : 560, r = tall ? 15 : 17, pad = tall ? 38 : 48;
    const xs = puzzle.graph.nodes.map((p) => (tall ? p.y : p.x)), ys = puzzle.graph.nodes.map((p) => (tall ? p.x : p.y));
    const fit = (list, size) => { const lo = Math.min(...list), span = Math.max(...list) - lo || 1; return list.map((t) => pad + ((t - lo) / span) * (size - 2 * pad)); };
    const X = fit(xs, W), Y = fit(ys, H), at = X.map((x, i) => ({ x, y: Y[i] }));
    return { W, H, r, at, stub: tall ? 34 : 46 };
  }
  const pill = (x, y, text, cls) => `<g class="${cls}"><circle cx="${x}" cy="${y}" r="12"/><text x="${x}" y="${y}">${text}</text></g>`;

  // The group's bubble sits in the widest gap between the edges of its node.
  function bubbleAt(L, v) {
    const angles = puzzle.graph.adj[v].map((p) => Math.atan2(L.at[p.to].y - L.at[v].y, L.at[p.to].x - L.at[v].x)).sort((a, b) => a - b);
    let best = -Math.PI / 4, gap = -1;
    angles.forEach((a, i) => { const next = i + 1 < angles.length ? angles[i + 1] : angles[0] + 2 * Math.PI; if (next - a > gap) { gap = next - a; best = (a + next) / 2; } });
    const x = L.at[v].x + Math.cos(best) * L.r * 1.55, y = L.at[v].y + Math.sin(best) * L.r * 1.55;
    return { x: Math.min(L.W - 14, Math.max(14, x)), y: Math.min(L.H - 14, Math.max(14, y)) };
  }

  function draw(trail) {
    const L = layout(), { graph, source } = puzzle, done = isDone(run);
    const view = done && shown ? shown : run;
    const label = new Map(view.settled.map((v, i) => [v, i + 1]));
    const used = new Set(view.walk.slice(1).map((v, i) => graph.adj[v].find((p) => p.to === view.walk[i]).edge));
    let edges = "", pills = "", stubs = "", nodes = "";
    graph.edges.forEach((e, i) => {
      if (!done && !(label.has(e.a) && label.has(e.b))) return;
      const a = L.at[e.a], b = L.at[e.b];
      edges += `<line class="pz-edge${used.has(i) ? " pz-used" : ""}" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"/>`;
      pills += pill((a.x + b.x) / 2, (a.y + b.y) / 2, e.w, `pz-len${used.has(i) ? " pz-len-used" : ""}`);
    });
    if (!done) for (const v of run.settled) for (const p of openPorts(run, v)) {
      const a = L.at[v], b = L.at[p.to], d = Math.hypot(b.x - a.x, b.y - a.y), ux = (b.x - a.x) / d, uy = (b.y - a.y) / d;
      const x = a.x + ux * (L.r + L.stub), y = a.y + uy * (L.r + L.stub);
      stubs += `<g class="pz-stub${v === run.at ? " pz-here" : ""}" data-go="${v}:${p.to}">
        <line x1="${a.x + ux * L.r}" y1="${a.y + uy * L.r}" x2="${x}" y2="${y}"/><circle class="pz-hit" cx="${x}" cy="${y}" r="22"/><circle cx="${x}" cy="${y}" r="13"/><text x="${x}" y="${y}">${graph.edges[p.edge].w}</text></g>`;
    }
    L.at.forEach((p, v) => {
      const id = label.get(v);
      if (!id && !done) return;
      nodes += `<g class="${id ? "pz-agent" : "pz-empty"}"${!done && v !== run.at ? ` data-go="${v}"` : ""}>${v === source ? `<circle class="pz-source" cx="${p.x}" cy="${p.y}" r="${L.r + 5}"/>` : ""}
        <circle cx="${p.x}" cy="${p.y}" r="${L.r}"/>${id ? `<text x="${p.x}" y="${p.y}">${id}</text>` : ""}</g>`;
    });
    const spot = bubbleAt(L, run.at);
    frame.innerHTML = `<svg viewBox="0 0 ${L.W} ${L.H}" role="img" aria-label="${done ? "The whole graph, with the chosen route" : `The explored part of the graph: ${plural(run.settled.length, "node")} so far`}">
      ${edges}${pills}${stubs}${nodes}${done ? "" : `<g class="pz-group" style="transform:translate(${spot.x}px,${spot.y}px)"><circle r="13"/><text>${run.group}</text></g>`}</svg>`;
    const bubble = frame.querySelector(".pz-group");
    if (bubble && trail?.length > 1 && !calm.matches) {
      const stops = trail.map((v, i) => (i === trail.length - 1 ? spot : bubbleAt(L, v)));
      bubble.animate(stops.map((s) => ({ transform: `translate(${s.x}px,${s.y}px)` })), { duration: 260 * (stops.length - 1), easing: "ease-in-out" });
    }
    $('[data-n="group"]').textContent = run.group;
    $('[data-n="cost"]').textContent = run.cost;
    $('[data-act="restart"]').textContent = done ? "Try it again" : "Start over";
    $('[data-act="restart"]').disabled = run.moves === 0;
    drawMoves(L, done);
  }

  function drawMoves(L, done) {
    if (done) { moves.innerHTML = ""; return; }
    const { graph } = puzzle;
    const button = (target, arrow, text, length) => `<li><button type="button" class="pz-move" data-go="${target}">${arrow}<span>${text}</span><b>${length * run.group}</b></button></li>`;
    const here = openPorts(run, run.at).map((p) => {
      const a = L.at[run.at], b = L.at[p.to], deg = Math.round(Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI), w = graph.edges[p.edge].w;
      return button(`${run.at}:${p.to}`, `<svg viewBox="0 0 20 20" aria-hidden="true" style="transform:rotate(${deg}deg)"><path d="M3 10h13M11 5l5 5-5 5"/></svg>`, `Edge of length ${w}`, w);
    }).join("");
    const paths = knownPaths(run);
    const back = run.settled.filter((v) => v !== run.at && openPorts(run, v).length).sort((a, b) => paths.dist[a] - paths.dist[b])
      .map((v) => button(v, `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M16 14V9a3 3 0 0 0-3-3H4M8 2 4 6l4 4"/></svg>`, `To agent ${run.settled.indexOf(v) + 1}, distance ${paths.dist[v]}`, paths.dist[v])).join("");
    moves.innerHTML = `
      <h3>New edges here <span>cost</span></h3>${here ? `<ul>${here}</ul>` : `<p class="small muted">None left at this node. Walk back.</p>`}
      ${back ? `<h3>Walk back <span>cost</span></h3><ul>${back}</ul>` : ""}`;
  }

  // ---------- the comparison ----------
  function streak(days) {
    let day = iso(new Date()), n = 0;
    if (!days[day]?.ratio) day = addDays(day, -1);
    while (days[day]?.ratio) { n++; day = addDays(day, -1); }
    return n;
  }

  function finish() {
    shown = run;
    const ratio = run.cost / puzzle.best.cost;
    let record = "";
    if (want.day && !saved) {
      const s = readStore(), today = want.day === iso(new Date());
      if (today && tries === 1) { s.days[want.day] = { tries, ratio }; writeStore(s); }
      const first = Object.values(s.days).filter((d) => d.ratio);
      const inRow = streak(s.days);
      if (first.length > 1) record = `First tries so far: ${first.length} days, ${(first.reduce((t, d) => t + d.ratio, 0) / first.length).toFixed(2)}× on average${inRow > 1 ? `, ${inRow} days in a row` : ""}. Kept only in this browser.`;
    }
    saved = true;
    const beatDFS = run.cost < puzzle.dfs.cost, beatNear = run.cost < puzzle.nearest.cost;
    const verdict = ratio === 1 ? (tries === 1 ? "And you did it without seeing the map." : "No route does better.")
      : beatDFS && beatNear ? "You beat both local rules."
      : beatDFS ? "You beat depth-first, but not nearest first."
      : beatNear ? "You beat nearest first, but not depth-first."
      : "Both local rules did at least as well this time.";
    const rows = [["You", run, "Your choices, from what you could see"], ["Best route", puzzle.best, "One group, with the full map"], ["Nearest first", puzzle.nearest, "Local rule: take the closest unexplored edge"], ["Depth-first", puzzle.dfs, "Local rule: next edge in order, step back when stuck"]];
    result.innerHTML = `
      <h3>${ratio === 1 ? "You walked the best possible distance." : `You walked ${times(run.cost, puzzle.best.cost)} the best distance.`}</h3>
      <p>${verdict}${tries > 1 ? ` This was try ${tries}, so you already knew part of the graph.` : ""}</p>
      <div class="pz-table"><table>
        <thead><tr><th scope="col">Route</th><th scope="col">Distance</th><th scope="col">÷ best</th><th scope="col"><span class="sr-only">Show on the graph</span></th></tr></thead>
        <tbody>${rows.map(([name, r, note], i) => `<tr><th scope="row">${name}<span>${note}</span></th><td>${r.cost}</td><td>${times(r.cost, puzzle.best.cost)}</td><td><button type="button" class="linkish" data-route="${i}" aria-pressed="${i === 0}" aria-label="Show on the graph: ${name}">${i === 0 ? "Shown" : "Show"}</button></td></tr>`).join("")}</tbody>
      </table></div>
      <p class="small muted">Numbers on the graph give the order in which the agents settled. If the agents had the map and could split up, the total would be ${puzzle.split}.</p>
      ${record ? `<p class="small muted">${record}</p>` : ""}
      <p class="pz-share"><button type="button" class="btn btn-primary" data-act="share">Copy result and link</button> <span class="small" role="status"></span></p>`;
    result.routes = rows.map(([, r]) => r);
    result.hidden = false;
  }

  async function share() {
    const url = `${location.origin}${location.pathname}?${want.day ? `day=${want.day}` : `level=${want.level}&seed=${want.seed}`}`;
    const text = `Dispersion puzzle${want.day ? `, ${longDate(want.day)}` : ""}: I walked ${times(run.cost, puzzle.best.cost)} the best distance${tries === 1 ? " on my first try" : ` (try ${tries})`}. ${url}`;
    const note = result.querySelector("[role=status]");
    try { await navigator.clipboard.writeText(text); note.textContent = "Copied. Paste it anywhere."; } catch { note.textContent = text; }
  }

  // ---------- events ----------
  root.addEventListener("click", (e) => {
    const target = e.target.closest("[data-go]")?.dataset.go;
    if (target) {
      const keyboard = e.detail === 0 && moves.contains(e.target);
      goTo(target);
      if (keyboard && !isDone(run)) moves.querySelector("button")?.focus();
      return;
    }
    const route = e.target.closest("[data-route]");
    if (route) {
      shown = result.routes[Number(route.dataset.route)];
      result.querySelectorAll("[data-route]").forEach((b) => { const on = b === route; b.setAttribute("aria-pressed", String(on)); b.textContent = on ? "Shown" : "Show"; });
      draw();
      if (frame.getBoundingClientRect().top < 0) frame.scrollIntoView({ block: "center" });
      return;
    }
    const act = e.target.closest("[data-act]")?.dataset.act;
    if (act === "restart") restart();
    if (act === "practice") open({ level: $('[data-k="level"]').value, seed: 1 + Math.floor(Math.random() * 999999) }, true);
    if (act === "today") open({ day: iso(new Date()), level: "medium" }, true);
    if (act === "share") share();
  });
  // pointing at a move in the list marks its edge on the graph, and the other way round
  const mark = (e) => {
    const go = e.target.closest?.("[data-go]")?.dataset.go;
    root.querySelectorAll("[data-go]").forEach((el) => el.classList.toggle("pz-mark", el.dataset.go === go));
  };
  root.addEventListener("pointerover", mark);
  root.addEventListener("focusin", mark);
  narrow.addEventListener("change", () => draw());
  window.addEventListener("popstate", () => open(fromAddress()));

  open(fromAddress());
}
