// Cherche sur Wikimedia Commons trois photos libres par emplacement (catégories puis recherche), les télécharge, note auteur et licence.
import { writeFileSync, mkdirSync } from "node:fs";
mkdirSync("photos-site/candidates", { recursive: true });
const UA = { "user-agent": "paysdomer-bot/1.0 (https://paysdomer.fr; contact@paysdomer.fr)" };
const OK = /^(CC BY(-SA)? [0-9.]+( [a-z]+)?|CC0|Public domain|PD.*)$/i;
const slots = {
  marais: ["cat:Marais audomarois", "cat:Clairmarais", "Marais audomarois"],
  aa: ["cat:Aa (river)", "cat:Wizernes", "Aa Saint-Omer"],
  hoteldeville: ["cat:Hôtel de ville de Saint-Omer", "Saint-Omer hôtel de ville"],
  rue: ["cat:Streets in Saint-Omer", "Saint-Omer rue"],
  eau: ["cat:Haut-Pont (Saint-Omer)", "cat:Canals in Saint-Omer", "Saint-Omer canal"],
  jardin: ["cat:Jardin public de Saint-Omer", "Saint-Omer jardin public"],
  coupole: ["cat:La Coupole", "La Coupole Wizernes dôme"],
  placefoch: ["cat:Place du Maréchal-Foch (Saint-Omer)", "Saint-Omer place Foch"],
  cathedrale: ["cat:Cathédrale Notre-Dame de Saint-Omer", "Cathédrale Saint-Omer"],
};
const res = {}, pris = new Set();
const api = q => "https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=1800&" +
  (q.startsWith("cat:") ? "generator=categorymembers&gcmtype=file&gcmlimit=200&gcmtitle=" + encodeURIComponent("Category:" + q.slice(4))
                        : "generator=search&gsrnamespace=6&gsrlimit=40&gsrsearch=" + encodeURIComponent(q + " filetype:bitmap"));
for (const [slot, qs] of Object.entries(slots)) {
  res[slot] = { choix: [] , vus: 0 };
  for (const q of qs) {
    let j; try { j = await (await fetch(api(q), { headers: UA })).json(); } catch (e) { res[slot].erreur = String(e); continue; }
    const pages = Object.values(j?.query?.pages || {});
    res[slot].vus += pages.length;
    const bons = [];
    for (const p of pages) {
      const ii = p.imageinfo?.[0]; if (!ii) continue;
      const m = ii.extmetadata || {}, lic = (m.LicenseShortName?.value || "").trim();
      const auteur = (m.Artist?.value || "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
      const date = (m.DateTimeOriginal?.value || "").replace(/<[^>]+>/g, "").slice(0, 25);
      if (ii.mime !== "image/jpeg" || ii.width < 1400 || ii.width < ii.height * 1.15 || !OK.test(lic) || !auteur || pris.has(p.title)) continue;
      if (/^1[0-9]{3}|^19[0-8]/.test(date)) continue; // pas de photos anciennes
      bons.push({ titre: p.title, lic, auteur, w: ii.width, h: ii.height, page: ii.descriptionurl, thumb: ii.thumburl, date, q });
    }
    bons.sort((a, b) => (b.date || "").localeCompare(a.date || "") || b.w - a.w); // les plus récentes d'abord
    for (const b of bons) { if (res[slot].choix.length >= 3) break; res[slot].choix.push(b); pris.add(b.titre); }
    if (res[slot].choix.length >= 3) break;
  }
  let i = 0;
  for (const c of res[slot].choix) {
    i++;
    try { const r = await fetch(c.thumb, { headers: UA }); writeFileSync(`photos-site/candidates/${slot}-${i}.jpg`, Buffer.from(await r.arrayBuffer())); c.fichier = `${slot}-${i}.jpg`; } catch (e) { c.erreur_dl = String(e); }
    await new Promise(ok => setTimeout(ok, 400));
  }
}
writeFileSync("photos-site/credits.json", JSON.stringify(res, null, 1));
console.log(Object.fromEntries(Object.entries(res).map(([k, v]) => [k, v.choix.length + " / " + v.vus])));
