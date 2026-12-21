# Pays d'Omer — plan du site Google Actualités (news-sitemap.xml).
# Liste les articles du Journal (blog/*.html) balisés NewsArticle et publiés depuis moins de 48 heures,
# comme le demande Google (https://developers.google.com/search/docs/crawling-indexing/sitemaps/news-sitemap).
import glob, json, re, html
from datetime import datetime, timedelta, timezone

maintenant = datetime.now(timezone.utc)
items = []
for f in glob.glob("blog/*.html"):
    t = open(f, encoding="utf-8").read()
    m = re.search(r"<script type='application/ld\+json'>(.*?)</script>", t, re.S)
    if not m:
        continue
    try:
        ld = json.loads(m.group(1).replace("<\\/", "</"))
    except Exception:
        continue
    if ld.get("@type") != "NewsArticle":
        continue
    d = datetime.fromisoformat(ld["datePublished"])
    if maintenant - d > timedelta(hours=48):
        continue
    items.append((d, ld["mainEntityOfPage"], ld["headline"]))

items.sort(reverse=True)
x = ['<?xml version="1.0" encoding="UTF-8"?>',
     '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">']
for d, url, titre in items:
    x.append(f"<url><loc>{html.escape(url)}</loc><news:news><news:publication><news:name>Pays d’Omer</news:name>"
             f"<news:language>fr</news:language></news:publication><news:publication_date>{d.isoformat()}</news:publication_date>"
             f"<news:title>{html.escape(titre)}</news:title></news:news></url>")
x.append("</urlset>")
open("news-sitemap.xml", "w", encoding="utf-8").write("\n".join(x) + "\n")
print(f"{len(items)} article(s) des dernières 48 h")
