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
function indexPubs(data) { data.publications.forEach((p, i) => { p._i = i; }); }
const sortedPubs = (pubs) => [...pubs].sort((a, b) => (b.year || 0) - (a.year || 0) || TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type) || sortKey(b.date) - sortKey(a.date));

function pubRow(pub, data) {
  const v = venueOf(pub);
  const href = pub.doi ? (pub.doi.startsWith("http") ? pub.doi : `https://doi.org/${pub.doi}`) : (pub.url || pub.arxiv || "");
  const showStatus = pub.status && !pub.doi && pub.type !== "submitted";
  const meta = [
    `<span class="tag">${esc(TYPE_LABEL[pub.type] || pub.type || "Paper")}</span>`,
    v.full && pub.type !== "submitted" ? `<span class="muted">${esc(v.full)}${pub.year ? ` ${esc(pub.year)}` : ""}</span>` : "",
    pub.award ? `<span class="tag tag-award">★ ${esc(pub.award)}</span>` : "",
    showStatus ? `<span class="tag">${esc(pub.status === "Accepted" ? "To appear" : pub.status)}</span>` : "",
    pub.arxiv ? link(pub.arxiv, "arXiv") : "",
    pub.pdf ? link(pub.pdf, "PDF") : "",
    pub.slides ? link(pub.slides, "Slides") : "",
    pub.code ? link(pub.code, "Code") : "",
    pub.abstract ? `<button type="button" class="linkish" data-abstract="${pub._i}" aria-expanded="false">Abstract</button>` : "",
  ].filter(Boolean).join("");
  return `
    <article class="pub-row" id="pub-${pub._i}">
      <div class="pub-head">
        <h3 class="pub-title">${href ? link(href, pub.title) : esc(pub.title)}</h3>
        ${v.short ? `<span class="pub-venue" title="${esc(v.full)}">${esc(v.short)}</span>` : ""}
      </div>
      <div class="pub-authors">${formatAuthors(pub.authors, data.common_authors)}</div>
      <div class="pub-meta">${meta}</div>
      <div class="pub-abstract" hidden></div>
    </article>`;
}

function wireAbstracts(container, data) {
  container?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-abstract]");
    if (!btn) return;
    const row = btn.closest(".pub-row");
    const box = row.querySelector(".pub-abstract");
    const open = box.hidden;
    if (open && !box.textContent) box.textContent = data.publications[Number(btn.dataset.abstract)].abstract;
    box.hidden = !open;
    row.classList.toggle("open", open);
    btn.setAttribute("aria-expanded", String(open));
  });
}

function emptyPublications() {
  return `<div class="empty-state"><strong>Papers in preparation.</strong>
    Results from my Ph.D. work on weighted dispersion will appear here; see my <a href="timeline.html">timeline</a> for recent updates.</div>`;
}

function entry({ title, when, sub, text, url }) {
  return `<div class="entry">
    <div class="entry-head"><span class="entry-title">${url ? link(url, title) : esc(title)}</span><span class="entry-when">${esc(when || "")}</span></div>
    ${sub ? `<div class="entry-sub">${esc(sub)}</div>` : ""}
    ${text ? `<p>${esc(text)}</p>` : ""}
  </div>`;
}

const allTeaching = (data) => [...(data.current_teaching || []), ...(data.teaching || [])];

// ---------- reusable blocks ----------
function mobilityMattersTheorem(mm) {
  return `
    <div class="theorem">
      <div class="theorem-head"><b>${esc(mm.label)}.</b> ${esc(mm.title)}</div>
      <p class="theorem-sub">Maintained by ${link(mm.maintainer.url, mm.maintainer.name)} · ${mm.stats.problems} problems, ${mm.stats.open_questions} open questions</p>
      <p>${esc(mm.description)}</p>
      <div class="actions">
        ${link(mm.url, "Open the atlas", "btn btn-primary")}
        ${link(mm.pdf, "PDF", "btn btn-quiet")}
        ${link(mm.source_url, "Source on GitHub", "btn btn-quiet")}
      </div>
    </div>`;
}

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

function simCard(s, own = true) {
  return `<article class="surface-card surface-card-hover sim-card">
    <span class="eyebrow">${esc(own ? (s.tags || []).join(" · ") : "Group simulator")}</span>
    <h3>${link(s.url, s.name)}</h3>
    <p>${esc(s.description)}</p>
    <div class="links">${own ? link(s.url, "Open simulator →") : `${link(s.url, "Open ↗")}${s.source_url ? link(s.source_url, "Source") : ""}`}</div>
  </article>`;
}

// ---------- home ----------
async function renderHome(data) {
  const me = data.about_me;
  set("#links", socialLinks(me.links));

  set("#featured", mobilityMattersTheorem(me.mobility_matters) + `
    <div class="theorem">
      <div class="theorem-head"><b>Current research.</b> Weighted Dispersion</div>
      <p class="theorem-sub">Spreading mobile agents over a weighted graph</p>
      <p>${esc(data.current_research.split(". ").slice(0, 2).join(". "))}.</p>
      <div class="actions">
        ${link("research.html#current", "Research", "btn btn-primary")}
        ${link("simulators.html#dispersion", "Try the simulator", "btn btn-quiet")}
      </div>
    </div>`);

  set("#about_body", me.short_bio.map((p) => `<p>${linkify(p, me.bio_links)}</p>`).join("") +
    `<ul class="chips" aria-label="Research interests">${data.research_interests.map((r) => `<li class="chip">${esc(r)}</li>`).join("")}</ul>`);

  const news = [...data.news].sort((a, b) => sortKey(b.date) - sortKey(a.date)).slice(0, 6);
  set("#news_list", news.map((n) => `
    <li><span class="news-date">${shortDate(n.date)}</span>
    <span class="news-title">${n.url ? link(n.url, n.title) : esc(n.title)}</span></li>`).join(""));

  const byTitle = new Map(data.publications.filter((p) => p.type !== "thesis").map((p) => [p.title, p]));
  set("#themes", data.research_themes.map((t) => {
    const papers = (t.selected_papers || []).map((title) => byTitle.get(title)).filter(Boolean);
    const list = papers.length ? `<ul class="theme-papers">${papers.map((p) => {
      const v = venueOf(p);
      return `<li>${link(`publications.html#pub-${p._i}`, p.title)}<br><b>${esc(v.short.toUpperCase())}${p.type === "submitted" ? "" : ` ${esc(p.year)}`}</b></li>`;
    }).join("")}</ul>` : `<ul class="theme-papers"><li class="muted">Papers in preparation.</li></ul>`;
    return `<article class="surface-card theme-card">
      <span class="eyebrow">${esc(t.status || "")}</span>
      <h3>${esc(t.title)}</h3>
      <p>${esc(t.description)}</p>
      ${list}
      ${t.mm ? `<a class="more" href="${mmLink(t.mm)}" target="_blank" rel="noopener noreferrer">In Mobility Matters ↗</a>` : ""}
    </article>`;
  }).join(""));
  setupSearch(data, $("#site_search_input"), $("#site_search_results"));

  set("#awards_list", data.awards.slice(0, 4).map((a) => `<li>${esc(a)}</li>`).join(""));
  set("#fellowships", (data.fellowships || []).map((f) => `
    <div class="fellow"><div class="agency">${esc(f.agency)} · ${esc(f.year)}</div><div class="entry-title">${esc(f.title)}</div><div class="entry-sub">${esc(f.description)}</div></div>`).join(""));

  set("#sims_grid", data.simulators.slice(0, 4).map((s) => simCard(s)).join(""));

  const outreach = data.outreach || [];
  if (outreach.length) set("#outreach_list", outreach.map((o) => `
    <div class="entry"><div class="entry-head"><span class="entry-title">${o.url ? link(o.url, o.title) : esc(o.title)}</span><span class="entry-when">${esc(o.role || "")}</span></div>
    ${o.description ? `<p>${esc(o.description)}</p>` : ""}</div>`).join(""));
  else hideSection("#outreach_list");
  const blog = data.blog || {};
  if (blog.url) set("#blog_body", (blog.posts || []).length
    ? `<ul class="ruled-list">${blog.posts.slice(0, 3).map((p) => `<li>${link(p.url, p.title)} <span class="muted small">${shortDate(p.date)}</span></li>`).join("")}</ul>`
    : `<p>Read the latest posts on ${link(blog.url, blog.title || "my blog")}.</p>`);
  else hideSection("#blog_body");

  const talks = [...(data.talks || [])].sort((a, b) => sortKey(b.date) - sortKey(a.date)).slice(0, 3);
  if (talks.length) set("#talks_grid", talks.map(talkCard).join("")); else hideSection("#talks_grid");

  set("#projects_grid", data.projects.map((p) => `
    <article class="surface-card project-card">
      <span class="eyebrow">${esc(p.type)}</span>
      <h3>${p.url ? link(p.url, p.title) : esc(p.title)}</h3>
      <p>${esc(p.description)}</p>
      <ul class="chips">${p.tags.map((t) => `<li class="tag">${esc(t)}</li>`).join("")}</ul>
    </article>`).join(""));

  set("#teaching_list", allTeaching(data).slice(0, 4).map((t) => entry({ title: t.course, when: t.duration, sub: `${t.role || "Instructor"} · ${t.institution}`, url: t.url })).join(""));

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
      ${link(mm.url, "Open the atlas", "btn btn-primary")}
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
  set("#group_sims", data.group_simulators.map((s) => simCard(s, false)).join(""));
  wireFullscreen();
  const lab = $("#dispersion_lab"), flt = $("#faults_lab"), gat = $("#gathering_sim");
  const [d, f, g] = await Promise.all([
    lab && import("./sim/dispersion-lab.js"), flt && import("./sim/faults-lab.js"), gat && import("./sim/gathering.js"),
  ]);
  d?.initDispersionLab(lab);
  f?.initFaultsLab(flt);
  g?.initGathering(gat);
  // the labs change height as they build; land on the section the link pointed to
  const target = location.hash && document.getElementById(location.hash.slice(1));
  if (target) requestAnimationFrame(() => target.scrollIntoView());
}

// ---------- algorithm visualizations ----------
async function renderVisualizations() {
  wireFullscreen();
  const { initVisualizer, VIZ } = await import("./sim/graph-algos.js");
  const pick = (a) => document.querySelectorAll("[data-viz]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.viz === a)));
  const first = VIZ[location.hash.slice(1)] ? location.hash.slice(1) : "dfs";
  const player = initVisualizer($("#viz_player"), first);
  pick(first);
  document.querySelector(".viz-cats")?.addEventListener("click", (e) => {
    const b = e.target.closest("[data-viz]");
    if (!b) return;
    player.select(b.dataset.viz);
    pick(b.dataset.viz);
    history.replaceState(null, "", `#${b.dataset.viz}`);
    $("#player").scrollIntoView({ behavior: "smooth", block: "start" });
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
            <div class="tl-title">${e.url ? link(e.url, e.title) : esc(e.title)}</div>
            ${e.sub ? `<div class="tl-sub">${esc(e.sub)}</div>` : ""}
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
  set("#cv_profile", me.short_bio.map((p) => `<p>${linkify(p, me.bio_links)}</p>`).join("") + `
    <div class="stat-grid">
      <div class="stat"><span>Position</span><b>${esc(me.position)}</b></div>
      <div class="stat"><span>Institution</span><b>${esc(me.institution.short)}</b></div>
      <div class="stat"><span>Advisor</span><b>${link(me.supervisor.url, me.supervisor.name)}</b></div>
      <div class="stat"><span>Since</span><b>${current ? shortDate(current.start) : "—"}</b></div>
    </div>`);
  set("#cv_interests", `<ul class="chips">${data.research_interests.map((r) => `<li class="chip">${esc(r)}</li>`).join("")}</ul>`);
  set("#cv_education", data.education.map((e) => entry({ title: `${e.degree}, ${e.field}`, when: range(e.start, e.end), sub: e.institution, text: [e.note, e.coursework ? `Coursework: ${e.coursework.join(", ")}` : ""].filter(Boolean).join(" · ") })).join(""));
  set("#cv_experience", data.positions.map((p) => entry({ title: p.title, when: range(p.start, p.end), sub: p.institution, text: p.description })).join(""));
  set("#cv_teaching", allTeaching(data).map((t) => entry({ title: t.course, when: t.duration, sub: `${t.role || "Instructor"} · ${t.institution}` })).join(""));
  const pubs = sortedPubs(data.publications);
  const pubBox = $("#cv_publications");
  if (pubBox) { pubBox.innerHTML = pubs.length ? pubs.map((p) => pubRow(p, data)).join("") : emptyPublications(); wireAbstracts(pubBox, data); }
  if ((data.talks || []).length) set("#cv_talks", data.talks.map((t) => entry({ title: t.title, when: shortDate(t.date), sub: [t.event, t.place].filter(Boolean).join(" · ") })).join(""));
  else hideSection("#cv_talks");
  set("#cv_awards", `<ul class="award-list">${data.awards.map((a) => `<li>${esc(a)}</li>`).join("")}</ul>` +
    (data.fellowships || []).map((f) => `<div class="fellow"><div class="agency">${esc(f.agency)} · ${esc(f.year)}</div><div class="entry-title">${esc(f.title)}</div></div>`).join(""));
  set("#cv_responsibilities", (data.responsibilities || []).map((r) => entry({ title: r.role, when: r.duration, sub: r.org })).join(""));
  set("#cv_projects", data.projects.map((p) => entry({ title: p.title, when: p.type, text: p.description, url: p.url })).join(""));
  set("#cv_skills", `<dl class="skills-table">${Object.entries(data.skills).map(([k, list]) => `<dt>${esc(k)}</dt><dd>${list.map(esc).join(", ")}</dd>`).join("")}</dl>`);
}

// ---------- dispatch ----------
const PAGES = {
  home: renderHome, research: renderResearch, publications: renderPublications, talks: renderTalks,
  simulators: renderSimulators, visualizations: renderVisualizations, teaching: renderTeaching, timeline: renderTimeline, cv: renderCV,
};
boot(async (data) => { indexPubs(data); await (PAGES[document.body.dataset.page] || renderHome)(data); });
