"""Build assets/data/mobility-matters.json for the website from a clone of
github.com/drdebmath/mobility-matters (content CC BY 4.0, (c) Debasish Pattanayak).

Usage: python -I mm-extract.py <clone>/data <site>/assets/data/mobility-matters.json
"""
import glob, html, json, os, re, sys

sys.stdout.reconfigure(encoding="utf-8")
src, dst = sys.argv[1], sys.argv[2]
J = lambda p: json.load(open(os.path.join(src, p), encoding="utf-8"))
BASE = "https://debasishpattanayak.com/mobility-matters/"

ix = J("index.json")
refs = J("references.json")


def surname(a):
    parts = a.replace("Jr.", "").strip().split()
    return parts[-1] if parts else a


def short_cite(key):
    r = refs.get(key)
    if not r:
        return None
    au = r.get("authors") or []
    who = surname(au[0]) if len(au) == 1 else f"{surname(au[0])} and {surname(au[1])}" if len(au) == 2 else f"{surname(au[0])} et al."
    return f"{who} {r.get('year', '')}".strip()


def ref_url(key):
    r = refs.get(key) or {}
    if r.get("doi"):
        return "https://doi.org/" + r["doi"]
    if r.get("arxiv"):
        return "https://arxiv.org/abs/" + r["arxiv"]
    return r.get("url") or BASE + "references/#ref-" + key


def full_ref(key):
    r = refs[key]
    au = r.get("authors") or []
    return {"key": key, "authors": au, "title": r.get("title", ""), "venue": r.get("venue", ""), "year": r.get("year"), "url": ref_url(key)}


cited = set()


def rich(text):
    """Escape, keep $math$ for KaTeX, turn **b**, *i* and [RefKey] citations into HTML."""
    if not text:
        return ""
    out = []
    for i, seg in enumerate(re.split(r"(\$[^$]+\$)", text)):
        seg = html.escape(seg, quote=False)
        if i % 2:  # maths: leave for KaTeX
            out.append(seg)
            continue
        seg = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", seg)
        seg = re.sub(r"(?<![\w*])\*(?!\s)(.+?)(?<!\s)\*(?![\w*])", r"<i>\1</i>", seg)

        def cite(m):
            keys = [k.strip() for k in re.split(r"[;,]", m.group(1))]
            if not all(k in refs for k in keys):
                return m.group(0)
            cited.update(keys)
            return "(" + "; ".join(f'<a href="{ref_url(k)}" target="_blank" rel="noopener noreferrer">{html.escape(short_cite(k))}</a>' for k in keys) + ")"

        seg = re.sub(r"\[([A-Za-z][\w\-]*(?:\s*[;,]\s*[A-Za-z][\w\-]*)*)\]", cite, seg)
        seg = seg.replace("\n\n", "<br><br>")
        out.append(seg)
    return "".join(out)


# ---------- problems ----------
problems, folder_of = {}, {}
for f in sorted(glob.glob(os.path.join(src, "problems", "*", "*.json"))):
    p = json.load(open(f, encoding="utf-8"))
    folder_of[p["id"]] = os.path.basename(os.path.dirname(f))
    raw = json.dumps(p, ensure_ascii=False)
    keys = {k for k in re.findall(r"\[([A-Za-z][\w\-]*)\]", raw) if k in refs}
    keys |= {k for k in re.findall(r'"ref":\s*"([^"]+)"', raw) if k in refs}
    variants = p.get("variants", [])
    origin = p.get("origin") or {}
    ok = origin.get("ref")
    problems[p["id"]] = {
        "id": p["id"],
        "name": p["name"],
        "model": p["model"],
        "summary": rich(p.get("summary", "")),
        "year": origin.get("year"),
        "origin": {"cite": short_cite(ok), "url": ref_url(ok), "title": refs[ok]["title"]} if ok in refs else None,
        "derived_from": (p.get("derived_from") or {}).get("problem"),
        "settings": len(variants),
        "open": sum(len(v.get("open") or []) for v in variants),
        "references": len(keys),
        "simulations": len(p.get("simulator") or []),
        "url": f"{BASE}problem/{p['id']}/",
    }
    if ok in refs:
        cited.add(ok)

# names for "derived from"
for p in problems.values():
    d = p["derived_from"]
    p["derived_from"] = {"id": d, "name": problems[d]["name"]} if d in problems else None

# ---------- models, families, overviews ----------
models = []
for mid in ix["models"]:
    m = J(f"models/{mid}.json")
    models.append({
        "id": mid, "name": m["name"], "summary": rich(m.get("summary", "")),
        "axes": [a["name"] for a in m.get("axes", [])],
        "problems": [pid for pid in ix["problems"] if problems.get(pid, {}).get("model") == mid],
        "url": f"{BASE}model/{mid}/",
    })

families = [{"id": fa["id"], "name": fa["name"], "summary": rich(fa.get("summary", "")), "problems": [p for p in fa["problems"] if p in problems]} for fa in ix["families"]]

overviews = []
for oid in ix.get("overviews", []):
    o = J(f"overviews/{oid}.json")
    overviews.append({"id": oid, "title": o["title"], "summary": rich(o.get("summary", "")),
                      "problems": [p for p in o.get("problems", []) if p in problems], "url": f"{BASE}overview/{oid}/"})

priorities = [{"title": it["title"], "question": rich(it["question"]), "why": rich(it.get("why", "")),
               "problems": [p for p in it.get("problems", []) if p in problems]} for it in ix["priorities"]["items"]]

sims = [{"name": s["name"], "url": s["url"], "repo": s.get("repo"), "about": rich(s.get("about", ""))} for s in ix.get("simulators", {}).values()]

stats = {
    "problems": len(problems),
    "settings": sum(p["settings"] for p in problems.values()),
    "open_questions": sum(p["open"] for p in problems.values()),
    "papers": len(refs),
    "simulations": sum(p["simulations"] for p in problems.values()),
    "overviews": len(overviews),
    "families": len(families),
    "models": len(models),
}

c = ix["citation"]
out = {
    "source": {
        "title": ix["title"], "subtitle": ix["subtitle"], "tagline": ix.get("tagline", ""),
        "author": ix["owner"], "author_url": ix["owner_url"], "version": c["version"], "year": c["year"],
        "url": c["url"], "pdf": BASE + c["pdf"], "repo": ix["repo"],
        "license": "CC BY 4.0", "license_url": "https://creativecommons.org/licenses/by/4.0/",
        "license_file": ix["license_url"], "changelog": ix["changelog_url"],
        "ai_disclaimer": ix.get("ai_disclaimer", ""),
        "pages": {"open": BASE + "open/", "references": BASE + "references/", "cite": BASE + "cite/", "notation": BASE + "notation/", "changelog": BASE + "changelog/"},
    },
    "abstract": rich(ix["abstract"]),
    "intro": rich(ix["intro"]),
    "priorities_intro": rich(ix["priorities"].get("intro", "")),
    "stats": stats,
    "models": models,
    "families": families,
    "problems": [problems[pid] for pid in ix["problems"] if pid in problems],
    "priorities": priorities,
    "overviews": overviews,
    "simulators": sims,
    "community": ix.get("community", []),
    "cited": [full_ref(k) for k in sorted(cited, key=lambda k: (refs[k].get("year") or 0, k))],
}
os.makedirs(os.path.dirname(dst), exist_ok=True)
with open(dst, "w", encoding="utf-8", newline="\n") as fh:
    json.dump(out, fh, ensure_ascii=False, indent=1)

missing = [pid for pid in ix["problems"] if pid not in problems]
print("stats", stats, "| version", c["version"], "| missing problems", missing)
print("problems without origin", [p["id"] for p in problems.values() if not p["origin"]])
print("families cover", sum(len(f["problems"]) for f in families), "| models cover", sum(len(m["problems"]) for m in models))
print("cited refs", len(cited), "| size", os.path.getsize(dst) // 1024, "KB")
print("sample question:", priorities[0]["question"][:400])
