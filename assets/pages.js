import {
  boot, esc, link, linkify, shortDate, range, sortKey, parseDate,
  formatAuthors, venueOf, socialLinks, setupSearch, mmLink,
} from "./shared.js";

const $ = (sel) => document.querySelector(sel);
const set = (sel, html) => { const el = $(sel); if (el) el.innerHTML = html; };
function hideSection(sel) {
  const sec = $(sel)?.closest("section");
  if (!sec) return;
  sec.hidden = true;
  const split = sec.parentElement?.closest(".split");
  if (split && [...split.children].every((c) => c.hidden)) split.hidden = true;
}

const TYPE_LABEL = { journal: "Journal", conference: "Conference", workshop: "Workshop", submitted: "Under review", preprint: "Preprint", poster: "Poster", thesis: "Thesis" };
const TYPE_ORDER = ["journal", "conference", "workshop", "submitted", "preprint", "poster", "thesis"];

// ---------- publications ----------
function indexPubs(data) {
  data.publications.forEach((p, i) => { p._i = i; });
  // a talk about one of the papers names it by its exact title ("paper") and gets a link to it
  (data.talks || []).forEach((t) => {
    const p = t.paper && data.publications.find((x) => x.title === t.paper);
    if (p) t.links = { paper: `publications.html#pub-${p._i}`, ...t.links };
  });
}
const sortedPubs = (pubs) => [...pubs].sort((a, b) => (b.year || 0) - (a.year || 0) || TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type) || sortKey(b.date) - sortKey(a.date));

// BibTeX for a published or accepted paper, built from its data.json entry (none while under review).
const BIB_KIND = { journal: "article", conference: "inproceedings", workshop: "inproceedings", preprint: "misc", thesis: "mastersthesis" };
function bibtex(pub) {
  const kind = BIB_KIND[pub.type];
  if (!kind) return "";
  const tex = (s) => String(s).replace(/([&%$#_])/g, "\\$1").replace(/[–—]/g, "--");
  const surname = (pub.authors?.[0] || "").split(" ").pop();
  const word = (pub.title.match(/[A-Za-z]{4,}/) || ["paper"])[0];
  const v = venueOf(pub);
  const venue = pub.conference?.booktitle || v.full;
  const year = pub.published_year || pub.year; // proceedings can appear after the conference year
  const fields = [
    ["author", (pub.authors || []).map(tex).join(" and ")],
    ["title", `{${tex(pub.title)}}`],
    [{ article: "journal", inproceedings: "booktitle", mastersthesis: "school", misc: "howpublished" }[kind], venue && tex(venue)],
    ["series", pub.series && tex(pub.series)],
    ["pages", pub.pages && tex(pub.pages)],
    ["publisher", pub.publisher && tex(pub.publisher)],
    ["year", year],
    ["doi", pub.doi && pub.doi.replace(/^https?:\/\/doi\.org\//, "")],
    ["url", pub.doi ? "" : pub.arxiv || pub.url],
    ["note", pub.status === "Accepted" && !pub.doi ? "To appear" : ""],
  ].filter(([, val]) => val);
  return `@${kind}{${surname}${year || ""}${word},\n${fields.map(([k, val]) => `  ${k.padEnd(9)} = {${val}}`).join(",\n")}\n}`;
}

async function copyText(btn, text) {
  const label = btn.dataset.label || (btn.dataset.label = btn.textContent);
  try { await navigator.clipboard.writeText(text); btn.textContent = "Copied"; }
  catch { btn.textContent = "Select the text to copy"; }
  setTimeout(() => { btn.textContent = label; }, 2000);
}

function pubRow(pub, data) {
  const v = venueOf(pub);
  const href = pub.doi ? (pub.doi.startsWith("http") ? pub.doi : `https://doi.org/${pub.doi}`) : (pub.url || pub.arxiv || "");
  const showStatus = pub.status && !pub.doi && pub.type !== "submitted";
  const meta = [
    `<span class="tag">${esc(TYPE_LABEL[pub.type] || pub.type || "Paper")}</span>`,
    v.full && pub.type !== "submitted" ? `<span class="muted">${orgText(v.full)}${pub.year && !v.full.includes(pub.year) ? ` ${esc(pub.year)}` : ""}</span>` : "",
    pub.note ? `<span class="muted">${esc(pub.note)}</span>` : "",
    pub.award ? `<span class="tag tag-award">★ ${esc(pub.award)}</span>` : "",
    showStatus ? `<span class="tag">${esc(pub.status === "Accepted" ? "To appear" : pub.status)}</span>` : "",
    pub.doi ? link(href, "DOI") : "",
    pub.arxiv ? link(pub.arxiv, "arXiv") : "",
    pub.pdf ? link(pub.pdf, "PDF") : "",
    pub.slides ? link(pub.slides, "Slides") : "",
    pub.code ? link(pub.code, "Code") : "",
    pub.abstract ? `<button type="button" class="linkish" data-abstract="${pub._i}" aria-expanded="false">Abstract</button>` : "",
    bibtex(pub) ? `<button type="button" class="linkish" data-bibtex="${pub._i}" aria-expanded="false">BibTeX</button>` : "",
  ].filter(Boolean).join("");
  return `
    <article class="pub-row" id="pub-${pub._i}">
      <div class="pub-head">
        <h3 class="pub-title">${href ? link(href, pub.title) : esc(pub.title)}</h3>
        ${v.short ? `<span class="pub-venue" title="${esc(v.full)}">${esc(v.short)}</span>` : ""}
      </div>
      <div class="pub-authors">${formatAuthors(pub.authors, data.common_authors)}</div>
      ${pub.summary ? `<p class="pub-summary">${esc(pub.summary)}</p>` : ""}
      <div class="pub-meta">${meta}</div>
      <div class="pub-abstract" hidden></div>
      <div class="pub-bibtex" hidden></div>
    </article>`;
}

function wireAbstracts(container, data) {
  container?.addEventListener("click", (e) => {
    const copy = e.target.closest("[data-copy-bibtex]");
    if (copy) return void copyText(copy, copy.parentElement.querySelector("code").textContent);
    const btn = e.target.closest("[data-abstract], [data-bibtex]");
    if (!btn) return;
    const row = btn.closest(".pub-row");
    const isBib = "bibtex" in btn.dataset;
    const box = row.querySelector(isBib ? ".pub-bibtex" : ".pub-abstract");
    const open = box.hidden;
    const pub = data.publications[Number(isBib ? btn.dataset.bibtex : btn.dataset.abstract)];
    if (open && !box.textContent) {
      if (isBib) box.innerHTML = `<button type="button" class="btn btn-quiet" data-copy-bibtex>Copy BibTeX</button><pre><code>${esc(bibtex(pub))}</code></pre>`;
      else box.textContent = pub.abstract;
    }
    box.hidden = !open;
    row.classList.toggle("open", [...row.querySelectorAll(".pub-abstract, .pub-bibtex")].some((b) => !b.hidden));
    btn.setAttribute("aria-expanded", String(open));
  });
}

function emptyPublications() {
  return `<div class="empty-state"><strong>Papers in preparation.</strong>
    Results from my Ph.D. work on dispersion of mobile agents will appear here; see my <a href="timeline.html">timeline</a> for recent updates.</div>`;
}

// Official websites of the organisations named on the site (data.org_links).
let ORGS = {};
const orgText = (s) => linkify(s, ORGS);

function entry({ title, when, sub, text, url }) {
  return `<div class="entry">
    <div class="entry-head"><span class="entry-title">${url ? link(url, title) : esc(title)}</span><span class="entry-when">${esc(when || "")}</span></div>
    ${sub ? `<div class="entry-sub">${orgText(sub)}</div>` : ""}
    ${text ? `<p>${orgText(text)}</p>` : ""}
  </div>`;
}

const allTeaching = (data) => [...(data.current_teaching || []), ...(data.teaching || [])];

// ---------- reusable blocks ----------
function talkCard(t) {
  const links = Object.entries(t.links || {}).map(([k, u]) => link(u, k[0].toUpperCase() + k.slice(1))).join(" · ");
  return `<article class="surface-card talk-card">
    <div class="when">${shortDate(t.date)}</div>
    <h3>${esc(t.title)}</h3>
    <div class="muted small">${esc([t.event, t.place].filter(Boolean).join(" · "))}</div>
    ${t.organizer ? `<div class="small">Hosted by ${link(t.organizer.url, t.organizer.name)}</div>` : ""}
    ${links ? `<div class="small" style="margin-top:.4rem">${links}</div>` : ""}
  </article>`;
}

// ---------- home page simulator cards ----------
// Each card opens with a small still figure of what the simulator shows, drawn in the site's colours
// so it follows light and dark mode.
const PV_NODES = [[42, 58], [98, 32], [152, 70], [96, 112], [46, 142], [206, 38], [264, 74], [212, 124], [276, 146], [150, 150]];
const PV_EDGES = [[0, 1], [1, 2], [0, 3], [3, 2], [3, 4], [4, 9], [2, 5], [5, 6], [2, 7], [6, 7], [7, 8], [7, 9], [3, 9]];
function pvGraph(mark) {
  const edges = PV_EDGES.map(([a, b]) => `<line class="pv-edge" x1="${PV_NODES[a][0]}" y1="${PV_NODES[a][1]}" x2="${PV_NODES[b][0]}" y2="${PV_NODES[b][1]}"/>`).join("");
  const nodes = PV_NODES.map(([cx, cy], i) => `<circle class="${mark[i] ? "pv-agent" : "pv-node"}" cx="${cx}" cy="${cy}" r="11"/>${mark[i] && mark[i] !== true ? `<text class="pv-label" x="${cx}" y="${cy + 4}">${mark[i]}</text>` : ""}`).join("");
  return edges + nodes;
}
const SIM_PREVIEW = {
  dispersion: () => pvGraph({ 0: 1, 1: 2, 2: 3, 3: 4, 5: 5 }) +
    `<circle class="pv-ring" cx="42" cy="58" r="16"/><circle class="pv-group" cx="182" cy="97" r="10"/><text class="pv-label" x="182" y="101">3</text>`,
  faults: () => pvGraph({ 0: 1, 1: 2, 2: 3, 3: 4, 6: 6 }) +
    `<circle class="pv-node" cx="206" cy="38" r="11"/><path class="pv-crash" d="M199 31l14 14M213 31l-14 14"/>` +
    `<path class="pv-byz" d="M212 111l13 13-13 13-13-13z"/><circle class="pv-group" cx="100" cy="146" r="10"/><text class="pv-label" x="100" y="150">2</text>`,
  gathering: () => {
    const pts = [[52, 44], [118, 30], [236, 40], [284, 92], [258, 150], [176, 156], [92, 150], [40, 104], [198, 92], [128, 108]];
    const c = [160, 90];
    return `<circle class="pv-sec" cx="160" cy="92" r="76"/>` +
      pts.map(([x, y]) => `<line class="pv-arrow" x1="${x}" y1="${y}" x2="${x + (c[0] - x) * .42}" y2="${y + (c[1] - y) * .42}" marker-end="url(#pv-head)"/><circle class="pv-robot" cx="${x}" cy="${y}" r="7"/>`).join("") +
      `<path class="pv-centre" d="M152 90h16M160 82v16"/>`;
  },
  ccm: () => {
    const pts = Array.from({ length: 11 }, (_, i) => [34 + i * 25.2, 96 + Math.sin(i * .9) * 26]);
    return `<polyline class="pv-chain" points="${pts.map((p) => p.join(",")).join(" ")}"/>` +
      pts.map(([x, y], i) => `<circle class="${i % 4 === 0 ? "pv-agent" : "pv-robot"}" cx="${x}" cy="${y}" r="7"/>` +
        (i % 4 === 0 ? `<line class="pv-arrow" x1="${x}" y1="${y - 14}" x2="${x + 16}" y2="${y - 28}" marker-end="url(#pv-head)"/>` : "")).join("");
  },
};
function simPreview(id) {
  const draw = SIM_PREVIEW[id];
  if (!draw) return "";
  return `<div class="sim-card-fig" aria-hidden="true"><svg viewBox="0 0 320 180" focusable="false">
    <defs><marker id="pv-head" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L8 4L0 8z" class="pv-head"/></marker></defs>
    ${draw()}</svg></div>`.replaceAll("pv-head)", `pv-head-${id})`).replace('id="pv-head"', `id="pv-head-${id}"`);
}

// The puzzle's still: an explored corner of a graph, and edges that lead somewhere unknown.
function puzzlePreview() {
  const nodes = [[70, 112], [132, 62], [160, 134]], lines = [[0, 1], [0, 2]];
  const open = [[1, 108, 22, 6], [1, 190, 40, 3], [2, 222, 108, 2], [2, 214, 164, 7], [0, 30, 66, 9]];
  return `<svg viewBox="0 0 270 190" focusable="false">
    ${lines.map(([a, b]) => `<line class="pz-used" x1="${nodes[a][0]}" y1="${nodes[a][1]}" x2="${nodes[b][0]}" y2="${nodes[b][1]}"/>`).join("")}
    ${open.map(([v, x, y, w]) => `<g class="pz-stub${v === 2 ? " pz-here" : ""}"><line x1="${nodes[v][0]}" y1="${nodes[v][1]}" x2="${x}" y2="${y}"/><circle cx="${x}" cy="${y}" r="11"/><text x="${x}" y="${y}">${w}</text></g>`).join("")}
    ${nodes.map(([x, y], i) => `<g class="pz-agent"><circle cx="${x}" cy="${y}" r="14"/><text x="${x}" y="${y}">${i + 1}</text></g>`).join("")}
    <g class="pz-group"><circle cx="150" cy="158" r="11"/><text x="150" y="158">5</text></g></svg>`;
}

// Home page card: a still of the simulator, its area, name, one line, and the same two actions on every card.
function simCard(s) {
  const run = s.lab ? s.url : `simulators.html#${s.id}`;
  return `<article class="sim-card">
    <a class="sim-card-media" href="${esc(run)}" tabindex="-1" aria-hidden="true">${simPreview(s.id)}</a>
    <div class="sim-card-body">
      ${s.category ? `<span class="eyebrow">${esc(s.category)}</span>` : ""}
      <h3><a href="${esc(run)}">${esc(s.name)}</a></h3>
      <p>${esc(s.summary || s.description)}</p>
      ${s.by ? `<p class="sim-card-by">By ${link(s.by_url, s.by)}</p>` : ""}
      <div class="sim-card-foot">
        <a class="sim-card-run" href="${esc(run)}">Run simulator →</a>
        ${s.source_url ? link(s.source_url, "Source", "meta-link") : ""}
      </div>
    </div>
  </article>`;
}

// Our own labs run in the page; the group's simulators run in a frame from their own site.
const LABS = {
  dispersion: ["./sim/dispersion-lab.js", "initDispersionLab"],
  faults: ["./sim/faults-lab.js", "initFaultsLab"],
  gathering: ["./sim/gathering.js", "initGathering"],
};
async function startLab(id, el) {
  const [path, fn] = LABS[id] || [];
  if (!path || !el) return;
  (await import(path))[fn](el);
}

function simArticle(s) {
  const own = Boolean(s.lab);
  const links = [
    own ? `<a class="meta-link" href="${esc(s.url)}" target="_blank" rel="noopener">Open full screen ↗</a>` : link(s.url, "Open full screen ↗", "meta-link"),
    s.source_url ? link(s.source_url, "Source code", "meta-link") : "",
  ].filter(Boolean).join("");
  const frame = s.embed === false ? ""
    : own ? `<div class="sim-embed sim-embed-own"><div id="lab_${esc(s.id)}"></div></div>`
    : `<div class="sim-embed"><iframe src="${esc(s.embed_url || s.url)}" title="${esc(s.name)} simulator" loading="lazy" allow="fullscreen"></iframe></div>`;
  return `
    <article class="sim-article" id="${esc(s.id)}">
      <div class="sim-article-head"><h3>${esc(s.name)}</h3><p class="sim-article-links">${links}</p></div>
      <p class="sim-article-desc">${esc(s.description)}${s.by ? ` <span class="sim-by">By ${link(s.by_url, s.by)}.</span>` : ""}</p>
      ${frame}
      ${s.notes ? `<details class="sim-notes"><summary>How it works</summary>${s.notes}</details>` : ""}
    </article>`;
}

// ---------- Mobility Matters (catalogue built by tools/mm-extract.py from the atlas, CC BY 4.0) ----------
async function loadMM() {
  const res = await fetch("assets/data/mobility-matters.json", { cache: "no-cache" });
  if (!res.ok) throw new Error(`mobility-matters.json: HTTP ${res.status}`);
  return res.json();
}

// Render $…$ maths with KaTeX once its deferred scripts have loaded.
function typeset(el) {
  if (!el) return;
  const run = () => window.renderMathInElement?.(el, { delimiters: [{ left: "$", right: "$", display: false }], throwOnError: false, errorColor: "inherit" });
  if (window.renderMathInElement) run(); else window.addEventListener("load", run, { once: true });
}

const MM_STATS = [["problems", "Problems"], ["settings", "Settings"], ["open_questions", "Open questions"], ["papers", "Papers"], ["simulations", "Simulations"], ["overviews", "Overviews"], ["families", "Families"], ["models", "Models"]];
const mmStats = (s) => `<div class="mm-stats mm-stats-8">${MM_STATS.map(([k, l]) => `<div class="stat"><span>${l}</span><b>${s[k]}</b></div>`).join("")}</div>`;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const mmVersion = (src) => { const [y, m, d] = src.version.split("-").map(Number); return shortDate(`${d} ${MONTHS[m - 1]} ${y}`); };

function mmCitation(src) {
  return `${esc(src.author)} (${src.year}). <i>${esc(src.title)}: ${esc(src.subtitle)}</i>. Version ${esc(src.version)}. ${link(src.url, src.url)}`;
}
function mmBibtex(src) {
  return `@misc{Pattanayak${src.year}MobilityMatters,
  author       = {${src.author}},
  title        = {{${src.title}}: {${src.subtitle}}},
  year         = {${src.year}},
  version      = {${src.version}},
  howpublished = {\\url{${src.url}}},
  note         = {Living survey; licensed under CC BY 4.0}
}`;
}

// The first row of the home page, as on the group's site: Mobility Matters and my research,
// each a theorem-like block with a title, an italic subtitle, a paragraph and its actions.
function featuredMM(me, mm) {
  const src = mm?.source, s = mm?.stats || me.stats;
  const stats = [[s.problems, "problems"], [s.settings, "settings"], [s.open_questions ?? s.open, "open questions"], [s.papers, "papers"]]
    .map(([n, l]) => `<span><b>${n}</b> ${l}</span>`).join("");
  return `
    <div class="theorem featured-block">
      <h2 class="featured-title">${link(me.url, me.label)}</h2>
      <p class="featured-text"><em>${esc(me.title)}.</em> ${esc(me.description)}</p>
      <p class="featured-stats">${stats}</p>
      <div class="featured-actions">
        ${link(me.url, "Open the survey →", "btn btn-primary")}
        ${link(me.pdf, "Book (PDF)", "btn btn-quiet")}
        <a class="btn btn-quiet" href="mobility-matters.html">All ${s.problems} problems</a>
        ${link(me.source_url, "Contribute on GitHub", "meta-link")}
      </div>
      ${src ? `<p class="featured-cite"><b>Cite:</b> ${mmCitation(src)}. ${link(src.license_url, src.license)}. <a href="mobility-matters.html#cite">BibTeX →</a></p>` : ""}
    </div>`;
}

function featuredResearch(data) {
  const rn = data.about_me.research_notes;
  return `
    <div class="theorem featured-block">
      <h2 class="featured-title"><a href="research.html">Research</a></h2>
      <p class="featured-text"><em>Dispersion of Mobile Agents.</em> ${esc(data.current_research)}</p>
      <div class="featured-actions">
        <a class="btn btn-primary" href="research.html">Read more →</a>
        <a class="btn btn-quiet" href="simulators.html#dispersion">Try the simulator</a>
        ${link(rn.url, "Group research notes", "meta-link")}
      </div>
    </div>`;
}

async function renderMobilityMatters(data) {
  const mm = await loadMM();
  const src = mm.source;
  const byId = Object.fromEntries(mm.problems.map((p) => [p.id, p]));
  const model = Object.fromEntries(mm.models.map((m, i) => [m.id, { ...m, n: i + 1 }]));
  const pchips = (ids) => `<ul class="mm-chips">${ids.map((id) => `<li><a href="#p-${id}">${esc(byId[id].name)}</a></li>`).join("")}</ul>`;

  set("#mm_byline", `Maintained by ${link(src.author_url, `Dr. ${src.author}`)} · version of ${mmVersion(src)} · text and data ${link(src.license_url, src.license)}`);
  set("#mm_version", `Version ${esc(src.version)}`);
  set("#mm_overview", `
    <p class="lede">${mm.abstract}</p>
    <div class="theorem"><div class="theorem-head"><b>How it is organised.</b></div><p>${mm.intro}</p></div>
    ${mmStats(mm.stats)}
    <div class="actions" style="display:flex;flex-wrap:wrap;gap:.5rem;margin-top:1rem">
      ${link(src.url, "Open the atlas ↗", "btn btn-primary")}${link(src.pdf, "Book (PDF)", "btn btn-quiet")}${link(src.repo, "Source on GitHub", "btn btn-quiet")}${link(src.pages.open, "Open questions", "btn btn-quiet")}${link(src.pages.references, "All references", "btn btn-quiet")}
    </div>`);

  set("#mm_models", mm.models.map((m, i) => `
    <article class="surface-card theme-card model-card">
      <span class="eyebrow">Model ${i + 1} · ${m.problems.length} problems</span>
      <h3>${link(m.url, m.name)}</h3>
      <p>${m.summary}</p>
      <details class="mm-axes"><summary>${m.axes.length} assumption axes</summary><ul class="chips">${m.axes.map((a) => `<li class="chip">${esc(a)}</li>`).join("")}</ul></details>
    </article>`).join(""));

  // problems, grouped by family, with search and model filter
  set("#mm_problem_count", `${mm.problems.length} problems in ${mm.families.length} families`);
  let activeModel = "all";
  set("#mm_model_filter", [["all", "All models"], ...mm.models.map((m) => [m.id, m.name])].map(([id, name]) =>
    `<button type="button" class="filter-chip" data-model="${id}" aria-pressed="${id === "all"}">${esc(name)}</button>`).join(""));
  set("#mm_families", mm.families.map((f) => `
    <section class="mm-family" data-family="${f.id}">
      <h3>${esc(f.name)} <span class="muted small">(${f.problems.length})</span></h3>
      <p class="small muted">${f.summary}</p>
      ${f.problems.map((id) => {
        const p = byId[id], m = model[p.model];
        const meta = [
          p.origin ? `posed ${p.year} in ${link(p.origin.url, p.origin.cite)}` : p.year ? `posed ${p.year}` : "",
          `${p.settings} settings`, `${p.open} open questions`, `${p.references} papers`,
          p.simulations ? `${p.simulations} simulation${p.simulations === 1 ? "" : "s"}` : "",
          p.derived_from ? `derived from <a href="#p-${p.derived_from.id}">${esc(p.derived_from.name)}</a>` : "",
        ].filter(Boolean).join(" · ");
        return `<article class="mm-problem" id="p-${p.id}" data-model="${p.model}">
          <div class="mm-problem-head"><h4>${link(p.url, p.name)}</h4><span class="tag model-tag-${m.n}">${esc(m.name)}</span></div>
          <p>${p.summary}</p>
          <p class="mm-problem-meta">${meta}</p>
        </article>`;
      }).join("")}
    </section>`).join(""));
  const plain = new Map([...document.querySelectorAll(".mm-problem")].map((a) => [a, a.textContent.toLowerCase()]));
  function filter() {
    const q = $("#mm_q").value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    let shown = 0;
    plain.forEach((text, a) => {
      const ok = (activeModel === "all" || a.dataset.model === activeModel) && q.every((w) => text.includes(w));
      a.hidden = !ok; if (ok) shown++;
    });
    document.querySelectorAll(".mm-family").forEach((f) => { f.hidden = !f.querySelector(".mm-problem:not([hidden])"); });
    set("#mm_shown", shown === mm.problems.length ? "" : `${shown} of ${mm.problems.length} problems shown`);
  }
  $("#mm_q").addEventListener("input", filter);
  $("#mm_model_filter").addEventListener("click", (e) => {
    const b = e.target.closest("[data-model]");
    if (!b) return;
    activeModel = b.dataset.model;
    document.querySelectorAll("#mm_model_filter button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    filter();
  });

  set("#mm_priorities_intro", mm.priorities_intro);
  $("#mm_open_link").href = src.pages.open;
  set("#mm_priorities", mm.priorities.map((p, i) => `
    <li id="open-${i + 1}">
      <h3>${esc(p.title)}</h3>
      <p>${p.question}</p>
      ${p.why ? `<details><summary>Why it matters</summary><p>${p.why}</p></details>` : ""}
      ${pchips(p.problems)}
    </li>`).join(""));

  set("#mm_overviews", mm.overviews.map((o) => `
    <article class="surface-card theme-card">
      <h3>${link(o.url, o.title)}</h3>
      <p>${o.summary}</p>
      ${pchips(o.problems)}
    </article>`).join(""));

  set("#mm_sims", mm.simulators.map((s) => `
    <article class="surface-card sim-card">
      <h3>${link(s.url, s.name)}</h3>
      <p class="small">${s.about}</p>
      ${s.repo ? `<div class="links">${link(s.repo, "Source")}</div>` : ""}
    </article>`).join(""));
  set("#mm_community", (mm.community || []).length ? `Community: ${mm.community.map((c) => link(c.url, c.name)).join(", ")}.` : "");

  set("#mm_cite", `
    <h3>Cite the atlas</h3>
    <p class="mm-cite-block">${mmCitation(src)}</p>
    <div class="mm-bibtex"><button type="button" class="btn btn-quiet" id="mm_copy">Copy BibTeX</button><pre><code id="mm_bib">${esc(mmBibtex(src))}</code></pre></div>
    <p class="small">The atlas asks: <i>if you use it, cite it as above; for a result, cite the paper the atlas gives for it.</i>
      Its own citation page: ${link(src.pages.cite, src.pages.cite)}.</p>
    <h3>Licence and changes</h3>
    <p class="small">The text and data on this page come from <i>${esc(src.title)}</i>, © ${src.year} ${esc(src.author)}, licensed under
      ${link(src.license_url, "Creative Commons Attribution 4.0 International (CC BY 4.0)")} (${link(src.license_file, "licence file")}).
      <b>Changes made:</b> problem, model, family and overview summaries and the open-problem statements were taken from the atlas data (version ${esc(src.version)}),
      reorganised into one page, their citation keys turned into links, and the counts of settings, open questions, papers and simulations computed from that data.
      The settings, bounds, results and proofs are in the atlas itself; follow the links. The atlas notes: “${esc(src.ai_disclaimer)}”</p>
    <h3>Works cited on this page (${mm.cited.length})</h3>
    <ol class="mm-refs">${mm.cited.map((r) => `
      <li id="ref-${esc(r.key)}">${esc(r.authors.join(", "))}. ${link(r.url, r.title)}. <i>${esc(r.venue || "")}</i>${r.venue ? ", " : ""}${esc(r.year ?? "")}.</li>`).join("")}
    </ol>
    <p class="small muted">The full bibliography of the atlas (${mm.stats.papers} papers) is at ${link(src.pages.references, src.pages.references)}.</p>`);
  $("#mm_copy").addEventListener("click", async (e) => {
    try { await navigator.clipboard.writeText($("#mm_bib").textContent); e.target.textContent = "Copied"; }
    catch { e.target.textContent = "Select and copy the text below"; }
  });

  typeset($("main"));
  const target = location.hash && document.getElementById(location.hash.slice(1));
  if (target) requestAnimationFrame(() => target.scrollIntoView());
}

// ---------- home ----------
async function renderHome(data) {
  const me = data.about_me;
  set("#links", socialLinks(me.links));

  // First row, as on the group's site: two featured projects, each a theorem-like block.
  let mmData = null;
  try { mmData = await loadMM(); } catch (err) { console.warn(err); }
  set("#featured", featuredMM(me.mobility_matters, mmData) + featuredResearch(data));

  set("#about_body", me.short_bio.map((p) => `<p>${linkify(p, { ...ORGS, ...me.bio_links })}</p>`).join(""));

  const news = [...data.news].sort((a, b) => sortKey(b.date) - sortKey(a.date)).slice(0, 6);
  set("#news_list", news.map((n) => `
    <li><span class="news-date">${shortDate(n.date)}</span>
    <span class="news-title">${n.url ? link(n.url, n.title) : orgText(n.title)}</span></li>`).join(""));

  // Papers first, as on most researchers' home pages; the theme cards then list only papers not shown above.
  const recent = sortedPubs(data.publications.filter((p) => p.type !== "thesis")).slice(0, 4);
  const recentBox = $("#recent_pubs");
  if (recentBox) { recentBox.innerHTML = recent.length ? recent.map((p) => pubRow(p, data)).join("") : emptyPublications(); wireAbstracts(recentBox, data); }
  const byTitle = new Map(data.publications.filter((p) => p.type !== "thesis").map((p) => [p.title, p]));
  set("#themes", data.research_themes.map((t) => {
    const papers = (t.selected_papers || []).map((title) => byTitle.get(title)).filter((p) => p && !recent.includes(p));
    const list = papers.length ? `<ul class="theme-papers">${papers.map((p) => {
      const v = venueOf(p);
      return `<li>${link(`publications.html#pub-${p._i}`, p.title)}<br><b>${esc(v.short.toUpperCase())}${p.type === "submitted" ? "" : ` ${esc(p.year)}`}</b></li>`;
    }).join("")}</ul>` : "";
    return `<article class="surface-card theme-card" id="theme-${data.research_themes.indexOf(t) + 1}">
      <span class="eyebrow">${esc(t.status || "")}</span>
      <h3><span class="light-dot" aria-hidden="true"></span>${esc(t.title)}</h3>
      <p>${esc(t.description)}</p>
      ${list}
      ${t.mm ? `<a class="more" href="${mmLink(t.mm)}" target="_blank" rel="noopener noreferrer">In Mobility Matters ↗</a>` : ""}
    </article>`;
  }).join(""));
  setupSearch(data, $("#site_search_input"), $("#site_search_results"));

  set("#awards_list", data.awards.slice(0, 5).map((a) => `<li>${orgText(a)}</li>`).join(""));
  const fellowships = data.fellowships || [];
  if (fellowships.length) set("#fellowships_list", `<ul class="grant-list">${fellowships.map((f) => `
    <li><p class="grant-meta">${orgText(f.agency)} · ${esc(f.year)}</p><p class="entry-title">${esc(f.title)}</p><p class="entry-sub">${esc(f.description)}</p></li>`).join("")}</ul>`);
  else hideSection("#fellowships_list");

  set(".pz-invite-fig", puzzlePreview());
  renderFieldHome(data);
  set("#sims_grid", data.simulators.filter((s) => s.featured_on_homepage !== false).map((s) => simCard(s)).join(""));

  const outreach = data.outreach || [];
  const person = (p) => link(p.url, p.name);
  const credit = (o) => [o.founder ? `Started by ${person(o.founder)}.` : "",
    o.coordinators?.length ? `Coordinated by ${o.coordinators.map(person).join(" and ")}.` : ""].filter(Boolean).join(" ");
  if (outreach.length) set("#outreach_list", outreach.map((o) => `
    <article class="outreach-item">
      <div class="entry-head"><h3 class="entry-title">${link(o.url, o.title)}</h3><span class="entry-when">${esc(o.role || "")}</span></div>
      ${o.description ? `<p>${orgText(o.description)}</p>` : ""}
      ${credit(o) ? `<p class="outreach-credit">${credit(o)}</p>` : ""}
    </article>`).join(""));
  else hideSection("#outreach_list");
  const blog = data.blog || {};
  if (blog.url) $("#blog_link")?.setAttribute("href", blog.url);
  if (blog.url) set("#blog_body", (blog.posts || []).length
    ? `<ul class="ruled-list">${blog.posts.slice(0, 3).map((p) => `<li>${link(p.url, p.title)} <span class="muted small">${shortDate(p.date)}</span></li>`).join("")}</ul>`
    : `<p>Read the latest posts on ${link(blog.url, blog.title || "my blog")}.</p>`);
  else hideSection("#blog_body");

  const talks = [...(data.talks || [])].sort((a, b) => sortKey(b.date) - sortKey(a.date)).slice(0, 3);
  if (talks.length) set("#talks_grid", talks.map(talkCard).join("")); else hideSection("#talks_grid");

  const fig = $("#figure1");
  if (fig) (await import("./figure.js")).initFigure(fig);
}

// ---------- research ----------
function renderResearch(data) {
  const me = data.about_me, mm = me.mobility_matters, rn = me.research_notes;
  set("#current_body", `<p class="lede">${esc(data.current_research)}</p>
    <div class="actions" style="display:flex;gap:.5rem;flex-wrap:wrap;margin-top:.8rem">
      ${link("simulators.html#dispersion", "Dispersion simulator", "btn btn-primary")}
      ${link(mmLink("problem/dispersion/"), "Dispersion in Mobility Matters", "btn btn-quiet")}
    </div>`);
  set("#start_steps", (data.start_here || []).map((s) => `
    <li><span class="eyebrow">${esc(s.step)}</span><h3>${link(s.url, s.title)}</h3><p>${esc(s.text)}</p></li>`).join(""));
  if (!(data.start_here || []).length) hideSection("#start_steps");
  set("#areas", `<ul class="chips">${data.research_interests.map((r) => `<li class="chip">${esc(r)}</li>`).join("")}</ul>`);
  set("#problems_grid", data.problems.map((p) => `
    <article class="surface-card problem-card">
      <h3>${esc(p.name)}</h3><p>${esc(p.text)}</p>
      ${p.mm ? link(mmLink(p.mm), "Known results and open questions ↗", "small") : ""}
    </article>`).join(""));

  const s = mm.stats;
  set("#mm_body", `
    <p class="lede">${esc(mm.description)}</p>
    <div class="mm-stats">
      <div class="stat"><span>Problems</span><b>${s.problems}</b></div>
      <div class="stat"><span>Settings</span><b>${s.settings}</b></div>
      <div class="stat"><span>Open questions</span><b>${s.open_questions}</b></div>
      <div class="stat"><span>Papers</span><b>${s.papers}</b></div>
      <div class="stat"><span>Simulations</span><b>${s.simulations}</b></div>
    </div>
    <p class="small muted">Figures as of ${shortDate(s.as_of)}; the atlas is updated continuously.</p>
    <div class="card-grid card-grid-4">${mm.models.map((m, i) => `
      <article class="surface-card theme-card model-card"><span class="eyebrow">Model ${i + 1} · ${m.problems} problems</span><h3>${esc(m.name)}</h3><p>${esc(m.text)}</p></article>`).join("")}
    </div>
    <div class="actions" style="display:flex;gap:.5rem;flex-wrap:wrap;margin-top:1rem">
      <a class="btn btn-primary" href="mobility-matters.html">All problems, open questions and references</a>
      ${link(mm.url, "Open the atlas ↗", "btn btn-quiet")}
      ${link(mm.pdf, "PDF", "btn btn-quiet")}
      ${link(mm.source_url, "Source on GitHub", "btn btn-quiet")}
    </div>
    <p class="small" style="margin-top:.8rem">${mm.links.map((l) => link(l.url, l.label)).join(" · ")}</p>`);

  set("#notes_body", `<div class="theorem">
      <div class="theorem-head"><b>${esc(rn.label)}.</b> ${esc(rn.title)}</div>
      <p>${esc(rn.description)}</p>
      <div class="actions">${link(rn.url, "Read the notes", "btn btn-primary")}${link(rn.source_url, "Source", "btn btn-quiet")}</div>
    </div>`);
  set("#why_grid", data.why_distributed.map((w) => `<article class="surface-card theme-card"><h3>${esc(w.title)}</h3><p>${esc(w.text)}</p></article>`).join(""));
  set("#books_grid", data.recommended_books.map((b) => `
    <article class="surface-card book-card"><h3>${esc(b.title)}</h3><div class="by">${esc(b.authors)} · ${esc(b.publisher)}</div><p>${esc(b.description)}</p>${link(b.link, `${b.link_label} ↗`, "small")}</article>`).join(""));

  const privacy = data.publications.filter((p) => (p.keywords || []).some((k) => /privacy/i.test(k)));
  const box = $("#earlier_pubs");
  if (box) { box.innerHTML = privacy.map((p) => pubRow(p, data)).join(""); wireAbstracts(box, data); }
}

// ---------- publications page ----------
function renderPublications(data) {
  const pubs = sortedPubs(data.publications);
  const box = $("#publications_list");
  setupSearch(data, $("#site_search_input"), $("#site_search_results"));
  if (!pubs.length) { box.innerHTML = emptyPublications(); $("#group_block")?.setAttribute("hidden", ""); $("#keyword_block")?.setAttribute("hidden", ""); return; }
  const keywords = [...new Set(pubs.flatMap((p) => p.keywords || []))].sort();
  const active = new Set(keywords);
  let groupBy = "year";
  set("#keyword_filter", keywords.map((k) => `<button type="button" class="filter-chip" aria-pressed="true" data-k="${esc(k)}">${esc(k)}</button>`).join(""));

  function draw() {
    const shown = pubs.filter((p) => !(p.keywords || []).length || p.keywords.some((k) => active.has(k)));
    const groups = new Map();
    shown.forEach((p) => {
      const key = groupBy === "year" ? String(p.year || "Undated") : (p.type || "other");
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(p);
    });
    const keys = [...groups.keys()].sort(groupBy === "year" ? (a, b) => Number(b) - Number(a) : (a, b) => TYPE_ORDER.indexOf(a) - TYPE_ORDER.indexOf(b));
    box.innerHTML = keys.map((k) => {
      const list = groups.get(k);
      return `<section class="pub-group">
        <div class="pub-group-label"><h2>${esc(groupBy === "year" ? k : (TYPE_LABEL[k] || k))}</h2><p>${list.length} item${list.length === 1 ? "" : "s"}</p></div>
        <div>${list.map((p) => pubRow(p, data)).join("")}</div>
      </section>`;
    }).join("") || `<div class="empty-state">No papers match the selected topics.</div>`;
  }
  wireAbstracts(box, data);
  $("#group_toggle")?.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-group]");
    if (!b) return;
    groupBy = b.dataset.group;
    document.querySelectorAll("#group_toggle button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    draw();
  });
  const setAll = (on) => { keywords.forEach((k) => (on ? active.add(k) : active.delete(k))); document.querySelectorAll("#keyword_filter button").forEach((b) => b.setAttribute("aria-pressed", String(on))); draw(); };
  $("#keyword_filter")?.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-k]");
    if (!b) return;
    const on = b.getAttribute("aria-pressed") !== "true";
    b.setAttribute("aria-pressed", String(on));
    on ? active.add(b.dataset.k) : active.delete(b.dataset.k);
    draw();
  });
  $("#kw_all")?.addEventListener("click", () => setAll(true));
  $("#kw_none")?.addEventListener("click", () => setAll(false));
  draw();
  const target = location.hash ? document.getElementById(location.hash.slice(1)) : null;
  if (target?.classList.contains("pub-row")) { target.classList.add("open"); target.querySelector("[data-abstract]")?.click(); }
}

// ---------- talks ----------
function renderTalks(data) {
  const talks = [...(data.talks || [])].sort((a, b) => sortKey(b.date) - sortKey(a.date));
  set("#talks_list", talks.length ? `<div class="card-grid card-grid-3">${talks.map(talkCard).join("")}</div>` :
    `<div class="empty-state"><strong>No talks yet.</strong> Seminar and conference talks will be listed here, with slides and videos where available.</div>`);
}

// ---------- simulators ----------
function wireFullscreen() {
  const can = document.fullscreenEnabled;
  document.querySelectorAll("[data-fullscreen]").forEach((btn) => {
    if (!can) { btn.hidden = true; return; }
    const section = btn.closest(".sim-section");
    btn.addEventListener("click", () => {
      if (document.fullscreenElement === section) document.exitFullscreen();
      else section.requestFullscreen().catch(() => {});
    });
  });
  document.addEventListener("fullscreenchange", () => {
    document.querySelectorAll("[data-fullscreen]").forEach((btn) => {
      btn.textContent = document.fullscreenElement === btn.closest(".sim-section") ? "Exit full screen ⤡" : "Full screen ⤢";
    });
  });
}

async function renderSimulators(data) {
  set("#simulators_grid", data.simulators.map(simArticle).join(""));
  await Promise.all(data.simulators.filter((s) => s.lab).map((s) => startLab(s.lab, $(`#lab_${s.id}`))));
  // the labs change height as they build; land on the simulator the link pointed to
  const target = location.hash && document.getElementById(location.hash.slice(1));
  if (target) requestAnimationFrame(() => target.scrollIntoView());
}

// One of our labs on a page of its own (simulator.html?run=<id>), the "open full screen" view.
async function renderSimulator(data) {
  const id = new URLSearchParams(location.search).get("run");
  const s = data.simulators.find((x) => x.lab && x.id === id) || data.simulators.find((x) => x.lab);
  document.title = `${s.name} · Afzal Ali`;
  set("#run_title", esc(s.name));
  set("#run_desc", esc(s.description));
  set("#run_links", [
    `<a class="meta-link" href="simulators.html#${esc(s.id)}">All simulators</a>`,
    s.source_url ? link(s.source_url, "Source code", "meta-link") : "",
  ].join(""));
  set("#run_notes", s.notes ? `<details class="sim-notes"><summary>How it works</summary>${s.notes}</details>` : "");
  await startLab(s.lab, $("#run_lab"));
}

// ---------- algorithm visualizations ----------
// Graph algorithms share one player; the online and agent demos each have their own section.
const VIZ_PLAYERS = {
  kserver: ["./sim/online-algos.js", "initKServer", "#kserver_root"],
  skirental: ["./sim/online-algos.js", "initSkiRental", "#skirental_root"],
  grid: ["./sim/grid-agents.js", "initGridAgents", "#grid_root"],
};
async function renderVisualizations() {
  wireFullscreen();
  const { initVisualizer, VIZ } = await import("./sim/graph-algos.js");
  const started = new Set();
  let graph = null;
  const pick = (a) => document.querySelectorAll("[data-viz]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.viz === a)));

  async function show(a, scroll) {
    const which = VIZ_PLAYERS[a] ? a : "graph";
    document.querySelectorAll(".viz-player").forEach((s) => { s.hidden = s.dataset.player !== which; });
    if (which === "graph") {
      if (!graph) graph = initVisualizer($("#viz_player"), VIZ[a] ? a : "dfs");
      else if (VIZ[a]) graph.select(a);
    } else if (!started.has(a)) {
      started.add(a);
      const [path, fn, root] = VIZ_PLAYERS[a];
      (await import(path))[fn]($(root));
    }
    pick(a);
    const section = document.querySelector(`.viz-player[data-player="${which}"]`);
    if (scroll) section.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const fromHash = location.hash.slice(1);
  const first = VIZ[fromHash] || VIZ_PLAYERS[fromHash] ? fromHash : "dfs";
  await show(first, Boolean(VIZ[fromHash] || VIZ_PLAYERS[fromHash]));
  document.querySelector(".viz-cats")?.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-viz]");
    if (!b) return;
    history.replaceState(null, "", `#${b.dataset.viz}`);
    show(b.dataset.viz, true);
  });
  $("#viz_player select[data-k=alg]")?.addEventListener("change", (e) => pick(e.target.value));
}

// ---------- teaching ----------
function renderTeaching(data) {
  const block = (title, list) => list.length ? `
    <section class="ruled-group"><h2>${title}</h2>
      <div>${list.map((t) => entry({ title: t.course, when: t.duration, sub: `${t.role || "Instructor"} · ${t.institution}`, text: t.description, url: t.url })).join("")}</div>
    </section>` : "";
  set("#teaching_content", block("Current", data.current_teaching || []) + block("Past", data.teaching || []) || `<div class="empty-state">No courses listed yet.</div>`);
}

// ---------- timeline ----------
const KINDS = [["news", "News"], ["publication", "Publication"], ["talk", "Talk"], ["teaching", "Teaching"], ["position", "Position"], ["education", "Education"]];

function timelineEvents(data) {
  const ev = [];
  data.news.filter((n) => n.timeline !== false).forEach((n) => ev.push({ kind: "news", date: n.date, title: n.title, url: n.url }));
  data.publications.forEach((p) => {
    const v = venueOf(p);
    ev.push({ kind: "publication", date: p.date || String(p.year), title: p.title, sub: [TYPE_LABEL[p.type], v.short, p.status].filter(Boolean).join(" · "), url: `publications.html#pub-${p._i}` });
  });
  (data.talks || []).forEach((t) => ev.push({ kind: "talk", date: t.date, title: t.title, sub: [t.event, t.place].filter(Boolean).join(" · ") }));
  const byTerm = new Map();
  allTeaching(data).forEach((t) => {
    const k = `${t.duration}|${t.institution}`;
    if (!byTerm.has(k)) byTerm.set(k, { kind: "teaching", date: t.duration.split(/\s*[-–]\s*/).pop(), courses: [], sub: `${t.institution} · ${t.duration}` });
    byTerm.get(k).courses.push(t.course);
  });
  byTerm.forEach((t) => ev.push({ ...t, title: `Taught ${t.courses.join(", ")}` }));
  data.positions.filter((p) => p.timeline !== false).forEach((p) => ev.push({ kind: "position", date: p.start, title: p.title, sub: `${p.institution} · ${range(p.start, p.end)}` }));
  data.education.forEach((e) => ev.push({ kind: "education", date: e.end || e.start, title: `${e.degree}, ${e.field}`, sub: `${e.institution} · ${range(e.start, e.end)}${e.note ? ` · ${e.note}` : ""}` }));
  return ev.filter((e) => parseDate(e.date)).sort((a, b) => sortKey(b.date) - sortKey(a.date));
}

function renderTimeline(data) {
  const events = timelineEvents(data);
  const present = new Set(events.map((e) => e.kind));
  const active = new Set(present);
  set("#timeline_legend", KINDS.filter(([k]) => present.has(k)).map(([k, label]) =>
    `<button type="button" class="legend-filter kind-${k}" aria-pressed="true" data-kind="${k}"><span class="dot" style="color:var(--kind)"></span>${label}</button>`).join(""));
  function draw() {
    const years = new Map();
    events.filter((e) => active.has(e.kind)).forEach((e) => {
      const y = parseDate(e.date).year;
      if (!years.has(y)) years.set(y, []);
      years.get(y).push(e);
    });
    set("#timeline_content", [...years.entries()].map(([y, list]) => `
      <section class="tl-year"><h2>${y}</h2>
        <ol class="tl-list">${list.map((e) => `
          <li class="tl-item kind-${e.kind}">
            <div class="tl-when">${shortDate(e.date)}<span class="tag tl-kind">${esc(KINDS.find(([k]) => k === e.kind)[1])}</span></div>
            <div class="tl-title">${e.url ? link(e.url, e.title) : orgText(e.title)}</div>
            ${e.sub ? `<div class="tl-sub">${orgText(e.sub)}</div>` : ""}
          </li>`).join("")}
        </ol>
      </section>`).join("") || `<div class="empty-state">Nothing to show for the selected filters.</div>`);
  }
  $("#timeline_legend")?.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-kind]");
    if (!b) return;
    const on = b.getAttribute("aria-pressed") !== "true";
    b.setAttribute("aria-pressed", String(on));
    on ? active.add(b.dataset.kind) : active.delete(b.dataset.kind);
    draw();
  });
  draw();
}

// ---------- CV ----------
function renderCV(data) {
  const me = data.about_me;
  set("#links", socialLinks(me.links));
  $("#print_cv")?.addEventListener("click", () => window.print());
  const current = data.education.find((e) => !e.end);
  set("#cv_profile", me.short_bio.map((p) => `<p>${linkify(p, { ...ORGS, ...me.bio_links })}</p>`).join("") + `
    <div class="stat-grid">
      <div class="stat"><span>Position</span><b>${esc(me.position)}</b></div>
      <div class="stat"><span>Institution</span><b>${esc(me.institution.short)}</b></div>
      <div class="stat"><span>Advisor</span><b>${link(me.supervisor.url, me.supervisor.name)}</b></div>
      <div class="stat"><span>Since</span><b>${current ? shortDate(current.start) : "—"}</b></div>
    </div>`);
  if (me.intro_bio) {
    set("#cv_intro_bio", `<p>${esc(me.intro_bio)}</p><button type="button" class="btn btn-quiet" id="copy_bio">Copy this bio</button>`);
    $("#copy_bio").addEventListener("click", (e) => copyText(e.currentTarget, me.intro_bio));
  } else hideSection("#cv_intro_bio");
  set("#cv_interests", `<ul class="chips">${data.research_interests.map((r) => `<li class="chip">${esc(r)}</li>`).join("")}</ul>`);
  set("#cv_education", data.education.map((e) => entry({ title: `${e.degree}, ${e.field}`, when: range(e.start, e.end), sub: e.institution, text: [e.note, e.coursework ? `Coursework: ${e.coursework.join(", ")}` : ""].filter(Boolean).join(" · ") })).join(""));
  set("#cv_experience", data.positions.map((p) => entry({ title: p.title, when: range(p.start, p.end), sub: p.institution, text: p.description })).join(""));
  set("#cv_teaching", allTeaching(data).map((t) => entry({ title: t.course, when: t.duration, sub: `${t.role || "Instructor"} · ${t.institution}`, url: t.url })).join(""));
  const pubs = sortedPubs(data.publications);
  const pubBox = $("#cv_publications");
  if (pubBox) { pubBox.innerHTML = pubs.length ? pubs.map((p) => pubRow(p, data)).join("") : emptyPublications(); wireAbstracts(pubBox, data); }
  if ((data.talks || []).length) set("#cv_talks", data.talks.map((t) => entry({ title: t.title, when: shortDate(t.date), sub: [t.event, t.place].filter(Boolean).join(" · ") })).join(""));
  else hideSection("#cv_talks");
  set("#cv_awards", `<ul class="award-list">${data.awards.map((a) => `<li>${orgText(a)}</li>`).join("")}</ul>` +
    (data.fellowships || []).map((f) => `<div class="fellow"><div class="agency">${orgText(f.agency)} · ${esc(f.year)}</div><div class="entry-title">${esc(f.title)}</div></div>`).join(""));
  if ((data.outreach || []).length) set("#cv_outreach", data.outreach.map((o) => entry({ title: o.title, when: o.role, text: o.description, url: o.url })).join(""));
  else hideSection("#cv_outreach");
  set("#cv_responsibilities", (data.responsibilities || []).map((r) => entry({ title: r.role, when: r.duration, sub: r.org })).join(""));
  set("#cv_projects", data.projects.map((p) => entry({ title: p.title, when: p.type, text: p.description, url: p.url })).join(""));
  set("#cv_skills", `<dl class="skills-table">${Object.entries(data.skills).map(([k, list]) => `<dt>${esc(k)}</dt><dd>${list.map(esc).join(", ")}</dd>`).join("")}</dl>`);
}

// ---------- what's new in the field (list built every week by tools/field-news.py from arXiv) ----------
// To hide a paper, add its arXiv number to field_news.hide in data.json.
async function loadField(data) {
  const res = await fetch("assets/data/field-news.json", { cache: "no-cache" });
  if (!res.ok) throw new Error(`field-news.json: HTTP ${res.status}`);
  const field = await res.json();
  const hide = new Set(data.field_news?.hide || []);
  const name = Object.fromEntries(field.topics.map((t) => [t.key, t.name]));
  field.papers = field.papers.filter((p) => !hide.has(p.id)).map((p) => {
    const [y, m, d] = p.date.split("-").map(Number);
    return { ...p, topicName: name[p.topic], day: new Date(y, m - 1, d), url: `https://arxiv.org/abs/${p.id}` };
  });
  return field;
}
// Maths as plain text, for the home page.
const plainMath = (s) => s.replace(/\$([^$]*)\$/g, (_, m) => m.replace(/\\[a-zA-Z]+|[{}\\]/g, ""));
const fullDate = (d) => d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
const dayMonth = (d) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });

async function renderField(data) {
  const field = await loadField(data);
  const recent = field.papers.filter((p) => Date.now() - p.day < 31 * 864e5).length;
  const [y, m, d] = field.checked.split("-").map(Number);
  set("#field_count", `${field.papers.length} papers in the last ${field.months} months`);
  const topics = [{ key: "", name: "All" }, ...field.topics].map((t) => ({ ...t, n: field.papers.filter((p) => !t.key || p.topic === t.key).length })).filter((t) => t.n);
  set("#field_topics", topics.map((t) => `<button type="button" class="field-topic" data-topic="${esc(t.key)}" aria-pressed="${!t.key}">${esc(t.name)} <span>${t.n}</span></button>`).join(""));
  const draw = (topic) => {
    const groups = new Map();
    field.papers.filter((p) => !topic || p.topic === topic).forEach((p) => {
      const key = p.day.toLocaleDateString("en-GB", { month: "long", year: "numeric" });
      groups.set(key, [...(groups.get(key) || []), p]);
    });
    set("#field_list", [...groups].map(([month, papers]) => `
      <section class="pub-group">
        <div class="pub-group-label"><h3>${esc(month)}</h3></div>
        <div>${papers.map((p) => `
          <article class="pub-row">
            <h4 class="pub-title">${link(p.url, p.title)}</h4>
            <div class="pub-authors">${esc(p.authors.join(", "))}</div>
            <div class="pub-meta"><span class="tag">${esc(p.topicName)}</span><span class="muted">${dayMonth(p.day)}</span>
              <button type="button" class="linkish" data-field-abstract aria-expanded="false">Abstract</button></div>
            <div class="pub-abstract" hidden>${esc(p.abstract)}</div>
          </article>`).join("")}</div>
      </section>`).join(""));
    typeset($("#field_list"));
  };
  $("#field_topics").insertAdjacentHTML("beforebegin", `<p class="field-checked">${recent ? `${recent} new in the last month. ` : ""}Last checked on ${fullDate(new Date(y, m - 1, d))}.</p>`);
  $("#field_topics").addEventListener("click", (e) => {
    const b = e.target.closest("[data-topic]");
    if (!b) return;
    document.querySelectorAll("[data-topic]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    draw(b.dataset.topic);
  });
  $("#field_list").addEventListener("click", (e) => {
    const b = e.target.closest("[data-field-abstract]");
    if (!b) return;
    const row = b.closest(".pub-row"), box = row.querySelector(".pub-abstract");
    box.hidden = !box.hidden;
    row.classList.toggle("open", !box.hidden);
    b.setAttribute("aria-expanded", String(!box.hidden));
  });
  draw("");
}

// Home page: the five newest papers. The section stays hidden if the list cannot be read.
async function renderFieldHome(data) {
  try {
    const { papers } = await loadField(data);
    if (!papers.length) return hideSection("#field_home");
    set("#field_home", papers.slice(0, 5).map((p) => `<li><span class="field-when">${dayMonth(p.day)}</span><span><a href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">${esc(plainMath(p.title))}</a> <span class="field-topic-name">${esc(p.topicName)}</span></span></li>`).join(""));
  } catch { hideSection("#field_home"); }
}

// ---------- puzzle ----------
async function renderPuzzle() {
  (await import("./sim/puzzle.js")).initPuzzle($("#puzzle_lab"));
}

// ---------- dispatch ----------
const PAGES = {
  home: renderHome, research: renderResearch, "mobility-matters": renderMobilityMatters, publications: renderPublications, talks: renderTalks,
  simulators: renderSimulators, simulator: renderSimulator, puzzle: renderPuzzle, field: renderField, visualizations: renderVisualizations, teaching: renderTeaching, timeline: renderTimeline, cv: renderCV,
  notfound: () => {},
};
boot(async (data) => { ORGS = data.org_links || {}; indexPubs(data); await (PAGES[document.body.dataset.page] || renderHome)(data); });
