// Cherche sur Wikimedia Commons une photo libre par emplacement, la télécharge et note auteur et licence.
import { writeFileSync, mkdirSync } from "node:fs";
mkdirSync("photos-site", { recursive: true });
const UA = { "user-agent": "paysdomer-bot/1.0 (https://paysdomer.fr; contact@paysdomer.fr)" };
const OK = /^(CC BY(-SA)? [0-9.]+|CC0|Public domain|PD.*)$/i;
const slots = {
  marais: ["Marais audomarois bacôve", "Marais audomarois", "Clairmarais marais"],
  cathedrale: ["Cathédrale Notre-Dame de Saint-Omer", "Saint-Omer cathédrale"],
  aa: ["Aa Wizernes", "Aa Arques rivière", "Aa river Saint-Omer"],
  hoteldeville: ["Saint-Omer hôtel de ville place Foch", "Saint-Omer théâtre place Foch"],
  placefoch: ["Place du Maréchal Foch Saint-Omer", "Saint-Omer place Foch"],
  rue: ["Saint-Omer rue de Dunkerque", "Saint-Omer rue piétonne", "Saint-Omer rue"],
  eau: ["Saint-Omer canal Aa", "Saint-Omer quai du Commerce", "Haut-Pont Saint-Omer"],
  coupole: ["La Coupole Helfaut Wizernes", "La Coupole Wizernes"],
  jardin: ["Jardin public Saint-Omer", "Saint-Omer remparts jardin public"],
};
const res = {}, pris = new Set();
for (const [slot, qs] of Object.entries(slots)) {
  res[slot] = { candidats: [] };
  for (const q of qs) {
    const u = "https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrlimit=25&gsrsearch=" + encodeURIComponent(q + " filetype:bitmap") + "&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=1800";
    let j; try { j = await (await fetch(u, { headers: UA })).json(); } catch (e) { res[slot].erreur = String(e); continue; }
    const pages = Object.values(j?.query?.pages || {}).sort((a, b) => a.index - b.index);
    for (const p of pages) {
      const ii = p.imageinfo?.[0]; if (!ii) continue;
      const m = ii.extmetadata || {}, lic = (m.LicenseShortName?.value || "").trim();
      const auteur = (m.Artist?.value || "").replace(/<[^>]+>/g, "").trim();
      const c = { titre: p.title, lic, auteur, w: ii.width, h: ii.height, mime: ii.mime, page: ii.descriptionurl, thumb: ii.thumburl, desc: (m.ImageDescription?.value || "").replace(/<[^>]+>/g, "").slice(0, 200), date: (m.DateTimeOriginal?.value || "").replace(/<[^>]+>/g, "").slice(0, 40) };
      const bon = ii.mime === "image/jpeg" && ii.width >= 1600 && ii.width > ii.height * 1.2 && OK.test(lic) && auteur && !pris.has(p.title);
      if (res[slot].candidats.length < 6) res[slot].candidats.push({ ...c, bon });
      if (bon && !res[slot].choix) { res[slot].choix = c; res[slot].requete = q; pris.add(p.title); }
    }
    if (res[slot].choix) break;
  }
  const ch = res[slot].choix;
  if (ch) {
    try { const r = await fetch(ch.thumb, { headers: UA }); writeFileSync(`photos-site/${slot}.jpg`, Buffer.from(await r.arrayBuffer())); } catch (e) { res[slot].erreur_dl = String(e); }
  }
  await new Promise(ok => setTimeout(ok, 800));
}
writeFileSync("photos-site/credits.json", JSON.stringify(res, null, 1));
console.log(Object.fromEntries(Object.entries(res).map(([k, v]) => [k, v.choix ? `${v.choix.titre} | ${v.choix.lic} | ${v.choix.auteur}` : "AUCUNE"])));
