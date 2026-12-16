"""Collect recent arXiv papers on distributed computing by mobile agents and robots.

    python tools/field-news.py [--show-dropped]

Writes assets/data/field-news.json, which field.html and the home page read. GitHub runs this
every week (.github/workflows/field-news.yml). It needs only the Python standard library.

Papers are chosen by the keyword rules below, not by a person or a language model. To follow
another topic, add it to TOPICS, and to QUERIES if the current searches would not find it.
If arXiv cannot be reached, the script stops and the previous list stays in place.
"""
import datetime as dt
import json
import re
import sys
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "assets" / "data" / "field-news.json"
MONTHS_BACK = 12
MAX_RESULTS = 100
NS = {"a": "http://www.w3.org/2005/Atom", "x": "http://arxiv.org/schemas/atom"}

THEORY = "(cat:cs.DC OR cat:cs.DS OR cat:cs.DM OR cat:cs.CG)"
QUERIES = [
    f'abs:dispersion AND (abs:agents OR abs:robots) AND {THEORY}',
    f'(abs:"oblivious robots" OR abs:"luminous robots" OR abs:"look-compute-move" OR abs:"mobile robots" OR abs:"robot swarm" OR abs:"swarm of robots") AND {THEORY}',
    f'(abs:"mobile agents" OR abs:"mobile agent" OR abs:"graph exploration" OR abs:"tree exploration" OR abs:"black hole search" OR abs:rendezvous) AND {THEORY}',
    f'(abs:"programmable matter" OR abs:amoebot) AND {THEORY}',
]

# A paper must be about entities that move and compute ...
CORE = re.compile(
    r"mobile agents?\b|mobile robots?\b|oblivious robots?|luminous robots?|myopic robots?|look-compute-move|\boblot\b"
    r"|anonymous robots?|robot gathering|robot swarms?|swarms? of (?:\w+ )?robots|(?:graph|tree|online|perpetual|temporal) exploration"
    r"|exploration of (?:[\w-]+ ){0,3}(?:graph|tree|network|ring|grid|cycle|maze)s?|exploration on [\w -]*graphs|black hole search|programmable matter|amoebot"
    r"|rendezvous (?:of|under|in|on|for|with|problem)|(?:search|rendezvous|evacuation)\b[^.]*\b(?:agents|robots)\b", re.I)
# ... and not about the other things called "agents" and "robots".
OTHER = re.compile(
    r"language model|\bllms?\b|agentic|reinforcement learning|neural|deep learning|diffusion model|edge computing|\biot\b|\b[56]g\b"
    r"|hashing|matrix multiplication|mobile agent systems|smartphone|\bmpc\b|model predictive|motion planning|quantum advantage|point cloud|\bapis?\b|data ?lake|work.stealing|runtime verification", re.I)
# The theory categories; a paper whose main category is robotics or AI needs one of the STRONG terms.
MAIN = {"cs.DC", "cs.DS", "cs.DM", "cs.CG", "cs.CC", "math.CO"}
STRONG = re.compile(r"oblivious robots?|luminous robots?|look-compute-move|\boblot\b|programmable matter|amoebot|anonymous graphs?", re.I)

# First match wins, looking at the title first and then at the abstract.
TOPICS = [
    ("dispersion", "Dispersion", r"\bdispers(?:ion|e|ing)\b"),
    ("faults", "Faults and black holes", r"black.holes?|gr[ae]y.holes?|byzantine|\bcrash|\bfault|defected|lethal|\bdie\b"),
    ("exploration", "Exploration", r"\bexplor(?:ation|ing|e)\b|\bevacuation\b|\bpatrolling\b|tree search"),
    ("gathering", "Gathering and rendezvous", r"\bgather(?:ing)?\b|\brendezvous\b"),
    ("matter", "Programmable matter", r"programmable matter|amoebot|self-organi[sz]ing particle"),
    ("patterns", "Robot swarms and patterns", r"pattern formation|circle formation|formation|mutual visibility|coverage|robots?\b"),
    ("agents", "Mobile agents on graphs", r"mobile agents?\b"),
]


def fetch(query):
    url = "https://export.arxiv.org/api/query?" + urllib.parse.urlencode(
        {"search_query": query, "sortBy": "submittedDate", "sortOrder": "descending", "max_results": MAX_RESULTS})
    for attempt in range(5):
        if attempt:
            time.sleep(20 * attempt)
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "field-news/1.0"})
            with urllib.request.urlopen(req, timeout=60) as res:
                entries = ET.fromstring(res.read()).findall("a:entry", NS)
            if entries:                      # arXiv sometimes answers with an empty page; try again
                return entries
            print("empty answer, trying again")
        except (OSError, ET.ParseError) as err:
            print("arXiv did not answer:", err)
    sys.exit("arXiv could not be read; keeping the previous list.")


def clean(text):
    return " ".join((text or "").split())


KNOWN = {"Omega", "Theta", "Delta", "Gamma", "Sigma", "Pi", "Phi", "Psi", "Lambda", "Xi", "Upsilon", "Pr",
         "Big", "Bigl", "Bigr", "Bigg", "Biggl", "Biggr", "Vert", "Leftarrow", "Rightarrow", "Leftrightarrow"}


def detex(text):
    """Plain text, with maths left between dollar signs for the page to typeset."""
    text = re.sub(r"\\\(|\\\)|\\\[|\\\]", "$", text).replace("$$", "$")
    parts = re.split(r"(?<!\\)(\$[^$]*\$)", text)
    for i, part in enumerate(parts):
        if i % 2:                            # maths: an author's own macro (\Side) becomes its name
            parts[i] = re.sub(r"\\([A-Z][A-Za-z]*)", lambda m: m[0] if m[1] in KNOWN else rf"\mathrm{{{m[1]}}}", part).replace(r"\textsc", r"\text")
            continue
        part = re.sub(r"[~\s]*\\(?:cite[a-z]*|ref|footnote|label)\*?(?:\[[^\]]*\])*\{[^{}]*\}", "", part)
        part = re.sub(r"\{\s*\\(?:it|em|bf|sc|sf|tt|rm)\b\s*([^{}]*)\}", r"\1", part)
        part = re.sub(r"\\[A-Za-z]+\s*\{([^{}]*)\}", r"\1", part)     # \emph{x}, \textsc{x}
        part = re.sub(r"\\([%&_#{}$ ])", r"\1", part)
        part = re.sub(r"\\([A-Za-z]+)", r"\1", part).replace("~", " ").replace("``", '"').replace("''", '"')
        parts[i] = part
    return clean("".join(parts))


def topic_of(title, abstract):
    for text in (title, abstract):
        for key, _, pattern in TOPICS:
            if re.search(pattern, text, re.I):
                return key
    return None


def read(entry):
    match = re.search(r"/abs/(.+?)(?:v\d+)?$", entry.findtext("a:id", "", NS))
    if not match or not re.fullmatch(r"\d{4}\.\d{4,5}", match[1]):
        return None
    return {
        "id": match[1],
        "title": detex(clean(entry.findtext("a:title", "", NS))),
        "authors": [clean(a.findtext("a:name", "", NS)) for a in entry.findall("a:author", NS)],
        "date": entry.findtext("a:published", "", NS)[:10],
        "main": entry.find("x:primary_category", NS).get("term"),
        "abstract": detex(clean(entry.findtext("a:summary", "", NS))),
    }


def wanted(p):
    text = f'{p["title"]} {p["abstract"]}'
    if OTHER.search(text) or not (p["main"] in MAIN or STRONG.search(text)):
        return False
    # a passing mention in the abstract is not enough when the title names none of the topics
    core = len(CORE.findall(text))
    if core and (topic_of(p["title"], "") or core > 1):
        return True
    # dispersion papers do not always use one of the CORE phrases
    return bool((re.search(r"\bdispersion\b", text, re.I) and re.search(r"\b(?:agents|robots)\b", text, re.I) and re.search(r"\b(?:graph|grid|node|ring|tree)s?\b", text, re.I)))


def main():
    today = dt.datetime.now(dt.timezone(dt.timedelta(hours=5, minutes=30))).date()   # the date in India
    since = (today - dt.timedelta(days=round(MONTHS_BACK * 30.44))).isoformat()
    found, dropped = {}, {}
    for i, query in enumerate(QUERIES):
        if i:
            time.sleep(4)                    # arXiv asks for at most one request every three seconds
        for entry in fetch(query):
            p = read(entry)
            if not p or p["date"] < since or p["id"] in found:
                continue
            topic = topic_of(p["title"], p["abstract"]) if wanted(p) else None
            if topic:
                found[p["id"]] = {**p, "topic": topic}
            else:
                dropped[p["id"]] = p
    papers = sorted(found.values(), key=lambda p: (p["date"], p["id"]), reverse=True)
    if len(papers) < 5:
        sys.exit(f"Only {len(papers)} papers found, which looks wrong; keeping the previous list.")
    used = {p["topic"] for p in papers}
    data = {
        "checked": today.isoformat(),
        "months": MONTHS_BACK,
        "source": "arXiv",
        "topics": [{"key": k, "name": n} for k, n, _ in TOPICS if k in used],
        "papers": [{k: p[k] for k in ("id", "title", "authors", "date", "topic", "abstract")} for p in papers],
    }
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
    print(f"{len(papers)} papers since {since}; {len(dropped)} others dropped.")
    for p in papers:
        print(f'  {p["date"]}  {p["topic"]:12s} {p["title"][:110]}')
    if "--show-dropped" in sys.argv:
        print("Dropped:")
        for p in sorted(dropped.values(), key=lambda p: p["date"], reverse=True):
            print(f'  {p["date"]}  {p["main"]:8s} {p["title"][:110]}')


if __name__ == "__main__":
    main()
