"""Write the same navigation bar into every page, marking the current one."""
import re, sys
from pathlib import Path

root = Path(sys.argv[1])
ITEMS = [("index.html", "Home"), ("research.html", "Research"), ("mobility-matters.html", "Mobility Matters"), ("publications.html", "Publications"),
         ("talks.html", "Talks"), ("simulators.html", "Simulators"), ("teaching.html", "Teaching"),
         ("timeline.html", "Timeline"), ("cv.html", "CV")]

EXTRA = {"visualizations.html": "simulators.html", "puzzle.html": "simulators.html", "field.html": "research.html",
         "404.html": ""}   # pages outside the nav, and which item they belong to

def nav(current):
    current = EXTRA.get(current, current)
    lis = "\n".join(
        f'          <li><a class="nav-link nav-link-active" aria-current="page" href="{h}">{t}</a></li>' if h == current
        else f'          <li><a class="nav-link" href="{h}">{t}</a></li>'
        for h, t in ITEMS)
    return f'''<nav class="site-nav" aria-label="Main">
    <div class="page-shell">
      <a class="nav-brand" href="index.html">Afzal Ali</a>
      <button class="nav-menu" type="button" aria-expanded="false" aria-controls="nav_pages">Menu</button>
      <div class="nav-scroll" id="nav_pages">
        <ul class="nav-list">
{lis}
        </ul>
      </div>
      <button id="darkModeToggle" class="icon-btn" type="button" aria-label="Toggle dark mode" aria-pressed="false">
        <svg class="icon-moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/></svg>
        <svg class="icon-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>
      </button>
    </div>
  </nav>'''

for page in [h for h, _ in ITEMS] + list(EXTRA):
    p = root / page
    html = p.read_text(encoding="utf-8")
    new, n = re.subn(r'<nav class="site-nav".*?</nav>|<!-- NAV -->', lambda m: nav(page), html, count=1, flags=re.S)
    p.write_text(new, encoding="utf-8", newline="\n")
    print(f"{page:20s} nav replaced: {n}")
