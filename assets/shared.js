// Shared helpers for every page: data loading, dark mode, footer, icons, dates.

export const SELF_NAME = "Afzal Ali";

export async function loadData() {
  const res = await fetch("data.json", { cache: "no-cache" });
  if (!res.ok) throw new Error(`data.json: HTTP ${res.status}`);
  return res.json();
}

// ---------- strings & links ----------
export function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

const OWN_SITE = /^(?:#|\.{0,2}\/|[\w-]+\.html)|^https?:\/\/afzal1839\.github\.io\//i;

export function link(url, label, cls = "") {
  if (!url) return esc(label);
  const external = !OWN_SITE.test(url);
  const attrs = external ? ' target="_blank" rel="noopener noreferrer"' : "";
  return `<a href="${esc(url)}"${cls ? ` class="${cls}"` : ""}${attrs}>${esc(label)}</a>`;
}

// Replace each phrase in `links` with an anchor (longest phrase first, no overlaps).
export function linkify(text, links = {}) {
  let html = esc(text);
  const tokens = [];
  Object.keys(links).sort((a, b) => b.length - a.length).forEach((phrase) => {
    const needle = esc(phrase);
    if (!html.includes(needle)) return;
    const token = `\u0000${tokens.length}\u0000`;
    tokens.push(link(links[phrase], phrase));
    html = html.split(needle).join(token);
  });
  return html.replace(/\u0000(\d+)\u0000/g, (_, i) => tokens[Number(i)]);
}

// ---------- dates ----------
const MONTHS = ["january","february","march","april","may","june","july","august","september","october","november","december"];

// Accepts "2025", "January 2026", "15 January 2026", "Jan 2026", "Oct 10 2026".
export function parseDate(str) {
  if (!str) return null;
  const parts = String(str).trim().replace(/,/g, "").split(/\s+/);
  let day = 1, month = 0, year = NaN, precision = "year";
  for (const p of parts) {
    if (/^\d{4}$/.test(p)) year = Number(p);
    else if (/^\d{1,2}$/.test(p)) { day = Number(p); precision = "day"; }
    else {
      const m = MONTHS.findIndex((name) => name.startsWith(p.toLowerCase().slice(0, 3)));
      if (m >= 0) { month = m; if (precision !== "day") precision = "month"; }
    }
  }
  if (Number.isNaN(year)) return null;
  return { date: new Date(year, month, day), year, month, day, precision };
}

export function shortDate(str) {
  const d = parseDate(str);
  if (!d) return esc(str || "");
  const mon = MONTHS[d.month].slice(0, 3);
  const cap = mon[0].toUpperCase() + mon.slice(1);
  if (d.precision === "day") return `${d.day} ${cap} ${d.year}`;
  if (d.precision === "month") return `${cap} ${d.year}`;
  return String(d.year);
}

export function range(start, end) {
  const a = start ? shortDate(start) : "";
  if (!end) return a ? `${a} – present` : "";
  const b = shortDate(end);
  return a === b ? a : `${a} – ${b}`;
}

export function sortKey(str) {
  const d = parseDate(str);
  return d ? d.date.getTime() : 0;
}

// ---------- authors & venues ----------
export function formatAuthors(authors = [], common = {}) {
  return authors.map((name) => {
    if (name === SELF_NAME) return `<strong>${esc(name)}</strong>`;
    const url = common[name]?.url;
    return url && url !== "#" ? link(url, name) : esc(name);
  }).join(", ");
}

export function venueOf(pub) {
  const v = pub.conference || pub.journal || {};
  return { short: v.short || pub.venue_short || pub.venue || "", full: v.full || pub.venue || "" };
}

export const MM_BASE = "https://debasishpattanayak.com/mobility-matters/";
export const mmLink = (path) => (path ? MM_BASE + path : "");

// ---------- icons ----------
const ICONS = {
  email: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>',
  github: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 .5a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.37-3.88-1.37-.53-1.34-1.29-1.7-1.29-1.7-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.71 1.26 3.37.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.42-2.7 5.39-5.26 5.68.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5Z"/></svg>',
  linkedin: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M4.98 3.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5ZM3 9.75h4V21H3V9.75Zm6.5 0h3.8v1.54h.06c.53-1 1.83-2.06 3.77-2.06 4.03 0 4.77 2.65 4.77 6.1V21h-4v-5.04c0-1.2-.02-2.75-1.68-2.75-1.68 0-1.94 1.31-1.94 2.66V21h-4V9.75Z"/></svg>',
  google_scholar: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2 1 9l11 7 9-5.73V17h2V9L12 2Zm-6.5 11.3V17c0 2.2 2.9 4 6.5 4s6.5-1.8 6.5-4v-3.7L12 17.4l-6.5-4.1Z"/></svg>',
  x: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M18.24 2.25h3.31l-7.23 8.26 8.5 11.24h-6.66l-5.21-6.82-5.97 6.82H1.67l7.73-8.84L1.25 2.25h6.83l4.71 6.23 5.45-6.23Zm-1.16 17.52h1.83L7.08 4.13H5.12l11.96 15.64Z"/></svg>',
  orcid: '<span aria-hidden="true">iD</span>',
  dblp: '<span aria-hidden="true">dblp</span>',
};
const ICON_LABELS = { email: "Email", google_scholar: "Google Scholar", orcid: "ORCID", dblp: "DBLP", github: "GitHub", linkedin: "LinkedIn", x: "X" };
const ICON_ORDER = ["dblp", "google_scholar", "orcid", "github", "linkedin", "x", "email"];

export function socialLinks(links = {}) {
  return ICON_ORDER.filter((k) => links[k]).map((k) => {
    const href = k === "email" ? `mailto:${links[k]}` : links[k];
    const ext = k === "email" ? "" : ' target="_blank" rel="noopener noreferrer"';
    return `<li><a class="social-link" href="${esc(href)}" title="${ICON_LABELS[k]}" aria-label="${ICON_LABELS[k]}"${ext}>${ICONS[k]}</a></li>`;
  }).join("");
}

// ---------- page chrome ----------
export function setupDarkMode() {
  const btn = document.getElementById("darkModeToggle");
  if (!btn) return;
  const sync = () => btn.setAttribute("aria-pressed", String(document.documentElement.classList.contains("dark")));
  sync();
  btn.addEventListener("click", () => {
    const dark = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", dark);
    try { localStorage.setItem("darkMode", String(dark)); } catch { /* private mode */ }
    sync();
  });
}

// On narrow screens the nine pages sit behind a Menu button.
export function setupMenu() {
  const btn = document.querySelector(".nav-menu"), pages = document.getElementById("nav_pages");
  if (!btn || !pages) return;
  const show = (open) => {
    pages.classList.toggle("is-open", open);
    btn.setAttribute("aria-expanded", String(open));
    btn.textContent = open ? "Close" : "Menu";
  };
  btn.addEventListener("click", () => show(!pages.classList.contains("is-open")));
  document.addEventListener("click", (e) => { if (!e.target.closest(".site-nav")) show(false); });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && pages.classList.contains("is-open")) { show(false); btn.focus(); }
  });
}

export function setupGoToTop() {
  const btn = document.getElementById("goToTop");
  if (!btn) return;
  const onScroll = () => btn.classList.toggle("show", window.scrollY > window.innerHeight * 0.8);
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();
  btn.addEventListener("click", () => window.scrollTo({ top: 0 }));
}

function relativeTime(str) {
  const d = parseDate(str);
  if (!d) return "";
  const days = Math.round((d.date - new Date()) / 86400000);
  const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  if (Math.abs(days) < 31) return rtf.format(days, "day");
  if (Math.abs(days) < 365) return rtf.format(Math.round(days / 30), "month");
  return rtf.format(Math.round(days / 365), "year");
}

// Three columns, as on the group's site: who I am · contact · links, then the last update.
export function renderFooter(data) {
  const el = document.getElementById("site_footer");
  if (!el) return;
  const me = data.about_me;
  const L = me.links || {};
  const contact = [
    L.email ? `<li><a href="mailto:${esc(L.email)}">${esc(L.email)}</a></li>` : "",
    `<li>${esc(me.department.name)}, ${esc(me.institution.short)}.</li>`,
    `<li><a href="cv.html">Curriculum Vitae</a> · <a href="research.html">Research</a></li>`,
  ].join("");
  const ext = [
    L.google_scholar ? link(L.google_scholar, "Google Scholar") : "",
    L.orcid ? link(L.orcid, "ORCID") : "",
    L.dblp ? link(L.dblp, "DBLP") : "",
    L.github ? link(L.github, "GitHub") : "",
    L.linkedin ? link(L.linkedin, "LinkedIn") : "",
    L.x ? link(L.x, "X") : "",
    `<a href="publications.html">Publications</a>`,
    `<a href="teaching.html">Teaching</a>`,
    `<a href="talks.html">Talks</a>`,
    `<a href="timeline.html">Timeline</a>`,
    `<a href="simulators.html">Simulators</a>`,
    `<a href="visualizations.html">Visualizations</a>`,
    `<a href="puzzle.html">Daily puzzle</a>`,
    `<a href="field.html">New in the field</a>`,
    `<a href="mobility-matters.html" title="A Living Survey of Open Problems on Autonomous Agents, Robots and Particles">Mobility Matters</a>`,
    me.research_notes?.url ? `<a href="${esc(me.research_notes.url)}" target="_blank" rel="noopener noreferrer" title="${esc(me.research_notes.title)}">Research Notes</a>` : "",
    me.supervisor ? `<a href="${esc(me.supervisor.url)}" target="_blank" rel="noopener noreferrer">Supervisor</a>` : "",
  ].filter(Boolean).map((a) => `<li>${a}</li>`).join("");
  const rel = relativeTime(data.last_updated);
  el.innerHTML = `
    <div class="page-shell">
      <div class="footer-grid">
        <div>
          <h2 class="footer-name">${esc(me.name)}</h2>
          <p>${esc(me.position)}, ${esc(me.department.name)}</p>
          <p>${esc(me.institution.name)}</p>
        </div>
        <div><h3>Contact</h3><ul>${contact}</ul></div>
        <div><h3>Links</h3><ul class="footer-links">${ext}</ul></div>
      </div>
      <p class="footer-base">© ${new Date().getFullYear()} ${esc(me.name)}. Academic homepage. Last updated
        <time title="${esc(rel || "")}">${esc(shortDate(data.last_updated))}</time>.</p>
    </div>`;
}

// ---------- site search ----------
export function buildSearchIndex(data) {
  const items = [];
  const add = (type, title, sub, url) => items.push({ type, title, sub: sub || "", url, hay: `${title} ${sub || ""}`.toLowerCase() });
  data.publications.forEach((p, i) => add("Paper", p.title, `${(p.authors || []).join(", ")} ${venueOf(p).full} ${p.year || ""} ${(p.keywords || []).join(" ")}`, `publications.html#pub-${i}`));
  (data.research_themes || []).forEach((t) => add("Theme", t.title, t.description, "index.html#research"));
  (data.problems || []).forEach((p) => add("Problem", p.name, p.text, "research.html#problems"));
  (data.simulators || []).forEach((s) => add("Simulator", s.name, s.description, s.url));
  (data.talks || []).forEach((t) => add("Talk", t.title, `${t.event || ""} ${t.place || ""}`, "talks.html"));
  [...(data.current_teaching || []), ...(data.teaching || [])].forEach((t) => add("Teaching", t.course, `${t.institution} ${t.duration}`, "teaching.html"));
  data.news.forEach((n) => add("News", n.title, n.date, "timeline.html"));
  (data.outreach || []).forEach((o) => add("Outreach", o.title, `${o.role || ""} ${o.description || ""}`, "index.html#outreach"));
  add("Puzzle", "You are the agents: a daily dispersion puzzle", "game weighted dispersion play", "puzzle.html");
  add("Papers", "What's new in the field", "recent new papers arXiv latest advances", "field.html");
  add("Survey", "Mobility Matters", data.about_me.mobility_matters?.description, "mobility-matters.html");
  return items;
}

export function setupSearch(data, input, list) {
  if (!input || !list) return;
  const index = buildSearchIndex(data);
  const close = () => { list.hidden = true; input.setAttribute("aria-expanded", "false"); };
  input.addEventListener("input", () => {
    const q = input.value.trim().toLowerCase();
    if (q.length < 2) return close();
    const words = q.split(/\s+/);
    const hits = index.filter((it) => words.every((w) => it.hay.includes(w))).slice(0, 10);
    list.innerHTML = hits.length
      ? hits.map((h) => `<li><a href="${esc(h.url)}"><span class="tag">${esc(h.type)}</span>${esc(h.title)}</a></li>`).join("")
      : `<li class="search-empty">No matches for “${esc(input.value)}”.</li>`;
    list.hidden = false;
    input.setAttribute("aria-expanded", "true");
  });
  input.addEventListener("keydown", (e) => { if (e.key === "Escape") { input.value = ""; close(); } });
  document.addEventListener("click", (e) => { if (!list.contains(e.target) && e.target !== input) close(); });
}

export function renderError(target, err) {
  if (!target) return;
  target.innerHTML = `<div class="empty-state"><strong>Could not load the site data.</strong> ${esc(err.message)}.
    If you opened this file directly from disk, serve the folder instead (for example <code>python -m http.server</code>).</div>`;
}

// Run the common page setup, then the page-specific renderer.
export async function boot(render) {
  setupDarkMode();
  setupMenu();
  setupGoToTop();
  try {
    const data = await loadData();
    renderFooter(data);
    await render(data);
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  } catch (err) {
    console.error(err);
    renderError(document.querySelector("main"), err);
  }
}
