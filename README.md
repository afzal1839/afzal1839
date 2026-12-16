# Afzal Ali — academic website

Personal academic website of **Afzal Ali**, Ph.D. scholar in Computer Science and Engineering at IIT Indore.
Live at <https://afzal1839.github.io/afzal1839/> (GitHub Pages, `main` branch, repository root).

The design follows the "first page of a paper" style: Computer Modern type, ruled sections,
theorem-style callouts and a graph-paper band. Beside the profile, an animation shows dispersion
as the robots see it: only the part of the map they have found.

## Updating the content

Almost everything lives in **`data.json`**. Edit it and push; no build step is needed.

| Key | What it controls |
|---|---|
| `last_updated` | Footer "Last updated" date |
| `about_me` | Name, position, bio paragraphs (`short_bio`), phrases auto-linked in the bio (`bio_links`), profile links (`links`: email, google_scholar, orcid, dblp, github, linkedin; empty ones are hidden) |
| `about_me.mobility_matters` | The Mobility Matters callout (home) and panel (Research): description, stats, the four models, links |
| `about_me.intro_bio` | Short third-person bio on the CV page, with a copy button, for people introducing you at a talk |
| `about_me.research_notes` | Research Notes callout on the Research page |
| `news` | Home page news (newest 6 shown). Add `"timeline": false` to keep an item off the timeline |
| `education`, `positions`, `responsibilities` | CV and timeline |
| `research_interests`, `current_research` | Chips on About/Research/CV and the current-research text |
| `start_here` | "New to dispersion? Start here" on the Research page: `[{ "step", "title", "text", "url" }]` |
| `research_themes` | The four research cards on the home page; `selected_papers` lists paper titles, `mm` a Mobility Matters path |
| `problems`, `why_distributed`, `recommended_books` | Research page |
| `publications` | Publications page, home research cards, CV, timeline, site search |
| `talks` | Talks page, home "Recent talks" (hidden while empty), CV, timeline |
| `teaching`, `current_teaching` | Teaching page, home, CV, timeline |
| `simulators` | One list, in the format of the group's site: `name`, `description`, `url`, `source_url`, and `featured_on_homepage` (home cards). Our own labs add `id`, `lab` and `notes` and run in the page; the group's simulators add `by`, `by_url` and an optional `embed_url` and run in a frame from their own site; `embed: false` lists an entry without a frame |
| `outreach` | Home "Outreach" section, hidden while empty: `[{ "title", "role", "description", "url" }]` |
| `blog` | Home "From the blog" section, hidden while `url` is empty: `{ "title", "url", "posts": [{ "title", "url", "date" }] }` |
| `projects`, `skills`, `awards`, `fellowships` | Home and CV |
| `common_authors` | Co-author name → homepage link |

Dates may be written as `"2025"`, `"January 2026"` or `"15 January 2026"`.

To add Google Scholar, ORCID or DBLP, paste the full profile URL into `about_me.links.google_scholar`,
`about_me.links.orcid` or `about_me.links.dblp`. The icon then appears in the header and the link in the footer.

### Adding a publication

```json
{
  "title": "Paper title",
  "authors": ["Afzal Ali", "Debasish Pattanayak"],
  "type": "conference",
  "conference": { "short": "ICDCN", "full": "International Conference on Distributed Computing and Networking" },
  "year": 2027,
  "date": "2 October 2026",
  "status": "Accepted",
  "keywords": ["Dispersion", "Weighted graphs"],
  "doi": "10.1145/xxxxxxx",
  "arxiv": "https://arxiv.org/abs/xxxx.xxxxx",
  "summary": "One plain sentence: what the paper shows.",
  "abstract": "One-paragraph abstract."
}
```

Use `"type": "journal"` with `"journal": { "short": …, "full": … }` for journal papers. Other types:
`workshop`, `submitted` (shown as "Under review"), `preprint`, `poster`, `thesis`. Optional extra
fields: `award`, `pdf`, `slides`, `code`, `url`, `venue_short`; and for BibTeX `pages`, `series`, `publisher`, `published_year`
(when the proceedings appear after the conference year). Your own name is bolded automatically.
A BibTeX entry is built for every paper except those under review; add `"booktitle"` inside `conference` if the
`full` name carries extra text such as the place and dates. The home page shows the newest four papers.
To show a paper on a home research card, add its exact title to that theme's `selected_papers`.

### Adding a talk

```json
{ "title": "Talk title", "event": "Workshop name", "place": "IIT Indore", "date": "10 October 2026",
  "paper": "Exact title of the paper, if the talk is about one", "links": { "slides": "https://…", "video": "https://…" } }
```

## Files

- `index.html`, `research.html`, `publications.html`, `talks.html`, `simulators.html`,
  `teaching.html`, `timeline.html`, `cv.html`: page skeletons (same nav bar in each)
- `404.html`: shown by GitHub Pages for any missing address (its links resolve from `/afzal1839/`). `sitemap.xml` lists the pages for search engines.
- `simulator.html?run=dispersion|faults|gathering`: one of our labs full screen ("Open full screen ↗")
- `field.html`: "What's new in the field", recent arXiv papers on our topics. It updates itself, see below
- `puzzle.html`: "You are the agents", a daily puzzle about weighted dispersion. No upkeep: the date picks the graph, so everyone gets the same one. `?day=2026-12-16` opens a given day and `?level=small|medium|large&seed=42` a practice puzzle. First-try results are kept only in the visitor's browser
- `visualizations.html`: the six categories of the group's visualizations page: traversal, shortest paths, spanning trees, online algorithms, distributed agents, tools and slides
- `mobility-matters.html`: a guide to the Mobility Matters atlas (all models, 64 problems, open problems, overviews, simulators, citation and references). Its data is `assets/data/mobility-matters.json`; the home page's Mobility Matters block takes its citation from the same file.

- `data.json`: all content
- `assets/site.css`: styles (colours are CSS variables at the top; dark mode via `html.dark`)
- `assets/shared.js`: data loading, dark mode, footer, icons, date helpers, site search
- `assets/pages.js`: renders each page from `data.json`
- `assets/figure.js`: the home page animation, "what the robots see" (runs the real dispersion engine)
- `assets/sim/dispersion-engine.js`: graph generators and the dispersion algorithms (DFS-based, nearest empty node)
- `assets/sim/dispersion-view.js`: canvas drawing for the Dispersion Lab
- `assets/sim/dispersion-lab.js`: the Dispersion Lab on the Simulators page
- `assets/sim/faults-engine.js`, `assets/sim/faults-lab.js`: Fault-Tolerant Dispersion (crash and Byzantine agents)
- `assets/sim/gathering.js`: the Gathering in the Plane simulator (with crashed and Byzantine robots)
- `assets/sim/puzzle-engine.js`, `assets/sim/puzzle.js`: the daily puzzle: the two local rules, the exact best route (dynamic programming over settled sets), and the page itself
- `assets/sim/graph-algos.js`: DFS, BFS, Dijkstra, Prim and Kruskal for the visualizations page
- `assets/sim/online-algos.js`: the k-server problem (Greedy, Double Coverage, exact offline optimum) and the ski rental problem
- `assets/sim/grid-agents.js`: agents dispersing on a grid, round by round
- `afzal-ali.jpg`, `favicon.svg`

### What's new in the field

`.github/workflows/field-news.yml` runs `tools/field-news.py` on GitHub every Monday. It searches arXiv, writes
`assets/data/field-news.json` and publishes it, so run `git pull` before you edit the site.

- **Hide a paper:** add its arXiv number to `field_news.hide` in `data.json`, for example `["2611.16652"]`.
- **Change the topics:** edit the rules at the top of `tools/field-news.py`; `python tools/field-news.py --show-dropped` shows what is kept and what is left out.
- **Update now:** on GitHub, open Actions, "Update field news", Run workflow.
- If arXiv cannot be reached, the old list stays and GitHub emails you that the run failed.
- GitHub switches off schedules in public repositories after 60 days without activity; the weekly update should count as activity, and the same Actions page turns it on again.

### Refreshing the Mobility Matters data

The atlas content is (c) Debasish Pattanayak under CC BY 4.0. To pick up a new version:

```
git clone --depth 1 https://github.com/drdebmath/mobility-matters ../mm-repo
python -I tools/mm-extract.py ../mm-repo/data assets/data/mobility-matters.json
```

The script prints the totals (problems, settings, open questions, papers) so you can check them against the atlas home page. The citation and licence notes on the page update from the same data.


## Local preview

The pages load `data.json` with `fetch`, so open them through a local web server instead of
double-clicking the file:

```
python -m http.server 8000
```

then visit <http://localhost:8000/>.
