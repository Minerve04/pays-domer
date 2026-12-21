// Pays d'Omer — La lettre du vendredi, fabriquée entièrement par ce script.
// Format v3 (21 déc. 2026). Chaque rubrique recopie une source publique ; le sujet de la semaine vient de lettre/sujet.json,
// valable pour la seule lettre dont la date figure dans « pour ». Une rubrique en échec ou vide est omise.
// Usage : node lettre/_tools/blocs.mjs                      -> lit les sources, écrit newsletter-latest.html, lettre/derniere.json, lettre/journal.txt
//         node lettre/_tools/blocs.mjs --sonde              -> écrit en plus les réponses brutes dans lettre/_sonde/
//         node lettre/_tools/blocs.mjs --donnees f.json     -> pas de réseau : refabrique la lettre à partir d'un fichier de données
//         options : --date AAAA-MM-JJ (jour de fabrication simulé), --sortie fichier.html
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { deflateSync } from "node:zlib";

const arg = n => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };
const SONDE = process.argv.includes("--sonde"), DONNEES = arg("--donnees"), SORTIE = arg("--sortie") || "newsletter-latest.html";
const REF = process.env.GITHUB_REF_NAME || "";
const BASE = arg("--base") || (REF && REF !== "main" ? `https://raw.githubusercontent.com/Minerve04/pays-domer/${REF}` : "https://paysdomer.fr");
const NOW = arg("--date") ? new Date(arg("--date") + "T05:00:00Z") : new Date();
const E = encodeURIComponent;
const UA = { "user-agent": "paysdomer-bot (+https://paysdomer.fr)" };
const journal = [];
const log = (bloc, msg) => { journal.push(`${bloc} : ${msg}`); console.log(`[${bloc}] ${msg}`); };

const calendrier = JSON.parse(readFileSync("communes/communes.json", "utf8")).calendrier;
const norm = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
const COMMUNES = new Map(calendrier.map(c => [norm(c.nom), c.nom]));
const esc = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/'/g, "&#39;").replace(/"/g, "&quot;");
const nb = n => Math.round(n).toLocaleString("fr-FR").replace(/[   ]/g, "&nbsp;");
const euro = n => nb(n) + "&nbsp;€";
const TZ = { timeZone: "Europe/Paris" };
const jour = d => new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "long", ...TZ });
const jourAn = d => new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", ...TZ });
const jourSem = d => { const s = new Date(d + "T12:00:00Z").toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }); return s[0].toUpperCase() + s.slice(1); };
const iso = d => new Date(d).toISOString().slice(0, 10);
const plus = (d, n) => iso(new Date(d + "T12:00:00Z").getTime() + n * 864e5);
const LIEUX = new RegExp("\\b(" + [...COMMUNES.keys(), "AUDOMAROIS", "AUDOMAROISE", "AUDOMAROISES", "CAPSO", "SCRA", "USPSO"].join("|") + ")\\b");
const propre = s => /[a-zà-ÿ]/.test(s) ? s : String(s).toLowerCase().replace(/(^|[\s\-'’])([a-zà-ÿ])/g, (m, a, b) => a + b.toUpperCase()).replace(/\b(Rue|Avenue|Route|Place|Boulevard|Chemin|Du|De|Des|La|Le|Les|D|L)\b/g, (m, w, i) => i ? w.toLowerCase() : w);
const court = (s, n) => { s = String(s).trim(); if (s.length <= n) return s; const c = s.slice(0, n); return c.slice(0, c.lastIndexOf(" ")).replace(/[ ,;:]+$/, "") + "…"; };
const mediane = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const isoJours = n => iso(NOW.getTime() - n * 864e5);
const pluriel = (n, un, des) => `${n}&nbsp;${n > 1 ? des : un}`;
function semaineISO(d = NOW) {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  return Math.ceil(((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7);
}

let nSonde = 0;
async function lire(url, nom) {
  let r, t, err;
  for (let essai = 0; essai < 3; essai++) { // trois essais : certaines sources publiques répondent mal par moments
    try { r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(45000) }); t = await r.text(); if (r.status < 500) break; } catch (e) { err = e; r = null; }
    await new Promise(ok => setTimeout(ok, 4000 * (essai + 1)));
  }
  if (!r) throw err;
  if (SONDE) { mkdirSync("lettre/_sonde", { recursive: true }); writeFileSync(`lettre/_sonde/${String(++nSonde).padStart(2, "0")}-${nom}.txt`, `${r.status} ${url}\n\n${t.slice(0, 8000)}`); }
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return t;
}
const lireJSON = async (url, nom) => JSON.parse(await lire(url, nom));

// ═══════════════════════ LES DONNÉES (une fonction par source, aucune mise en forme) ═══════════════════════

// ——— Agenda : pages publiques de l'Office de tourisme. La liste « cette semaine », puis la fiche de chaque événement,
//     dont les dates et le lieu sont lus dans ses données structurées (schema.org Event). ———
const OT = "https://www.tourisme-saintomer.com";
async function agenda() {
  const liens = new Map();
  for (let p = 1; p <= 10; p++) {
    const t = await lire(`${OT}/sortir/agenda/cette-semaine-dans-le-pays-de-saint-omer/${p > 1 ? `?listpage=${p}` : ""}`, `agenda-liste-${p}`);
    const i = t.indexOf("hawwwai-playlist-wrapper"); if (i < 0) break;
    const s = t.slice(i), liste = s.slice(0, s.indexOf("</ul>")), avant = liens.size;
    for (const m of liste.matchAll(/<a href="(https:\/\/www\.tourisme-saintomer\.com\/[^"?]*-fr-\d+\/)">([^<]*)<\/a>/g)) if (!liens.has(m[1])) liens.set(m[1], m[2]);
    if (liens.size === avant || !/rel="next"/.test(s.slice(0, s.indexOf("</nav>") + 6))) break;
  }
  const dec = s => String(s || "").replace(/&amp;/g, "&").replace(/&#0?39;|&apos;|&rsquo;/g, "’").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").trim();
  const ev = [], file = [...liens];
  const fiche = async ([u, titre]) => {
    try {
      const h = await lire(u, "agenda-fiche"), m = h.match(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/);
      const j = JSON.parse(m[1]), e = (j["@graph"] || [j]).find(x => [].concat(x["@type"]).includes("Event"));
      if (!e || !/^\d{4}-\d{2}-\d{2}/.test(e.startDate || "")) return;
      const lieu = [].concat(e.location || [])[0] || {};
      ev.push({ u, t: dec(titre), d1: e.startDate.slice(0, 10), d2: (e.endDate || e.startDate).slice(0, 10), c: dec(lieu.address?.addressLocality), l: dec(lieu.name) });
    } catch (e) { log("agenda", `fiche illisible, ignorée : ${u.slice(-40)} (${e.message})`); }
  };
  for (let i = 0; i < file.length; i += 4) await Promise.all(file.slice(i, i + 4).map(fiche));
  ev.sort((a, b) => a.d1.localeCompare(b.d1) || a.t.localeCompare(b.t));
  log("agenda", `${liens.size} liens, ${ev.length} événements datés`);
  if (ev.length) { mkdirSync("data", { recursive: true }); writeFileSync("data/agenda-semaine.json", JSON.stringify({ maj: NOW.toISOString(), source: OT, evenements: ev }, null, 1)); }
  return ev;
}

// ——— Revue de liens : titre, média, lien. Aucune réécriture. ———
const MEDIAS = /voix du nord|nord littoral|delta ?fm|ind[ée]pendant du pas|[ée]cho de la lys|avenir de l.artois|actu\.fr|ici|france ?3|france bleu|phare dunkerquois|gazette nord/i;
const EXCLUS = /tribunal|condamn|proc[èe]s|jug[ée]|prison|garde à vue|interpell|agress|viol|meurtr|homicide|poignard|coup de couteau|d[ée]c[èe]s|d[ée]c[ée]d|\bmort|tu[ée]e?s?\b|suicid|drogue|stup[ée]fiant|[ée]lection|municipales|l[ée]gislatives|candidat|d[ée]put[ée]|s[ée]nat|\bRN\b|\bLFI\b|\bLR\b|\bPS\b/i;
const SPORT = /foot|rink|hockey|basket|rugby|hand ?ball|volley|tennis|cyclis|\bmatch|gambardella|coupe de france|championnat|\bscra\b|uspso|\bligue\b|victoire|d[ée]faite|\bnul\b|national [123]|r[ée]gional [123]|troph[ée]e|marathon|\btrail\b/i;
async function revue() {
  let nSport = 0;
  const req = ['"Saint-Omer" OR Audomarois when:7d', 'Arques OR Longuenesse OR Blendecques OR Wizernes OR "Aire-sur-la-Lys" "Pas-de-Calais" when:7d'];
  const vus = new Set(), parMedia = {}, out = [];
  for (const q of req) {
    const x = await lire(`https://news.google.com/rss/search?q=${E(q)}&hl=fr&gl=FR&ceid=FR:fr`, "gnews");
    for (const it of x.split("<item>").slice(1)) {
      const g = re => (it.match(re) || [])[1] || "";
      const dec = s => s.replace(/<!\[CDATA\[|\]\]>/g, "").replace(/&amp;/g, "&").replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim();
      const media = dec(g(/<source[^>]*>([\s\S]*?)<\/source>/)), url = dec(g(/<link>([\s\S]*?)<\/link>/)), date = new Date(g(/<pubDate>([\s\S]*?)<\/pubDate>/));
      let t = dec(g(/<title>([\s\S]*?)<\/title>/));
      if (media && t.endsWith(" - " + media)) t = t.slice(0, -(media.length + 3));
      if (!t || !url || !MEDIAS.test(media) || EXCLUS.test(t) || !LIEUX.test(norm(t)) || !(NOW - date < 7 * 864e5)) continue;
      const cle = norm(t).split(" ").slice(0, 6).join(" ");
      if (vus.has(cle) || (parMedia[media] || 0) >= 2) continue;
      if (SPORT.test(t)) { if (nSport >= 1) continue; nSport++; } // un seul titre de sport
      vus.add(cle); parMedia[media] = (parMedia[media] || 0) + 1; out.push({ t, url, media, date: date.toISOString() });
    }
  }
  out.sort((a, b) => b.date.localeCompare(a.date));
  log("revue", `${Math.min(out.length, 4)} liens retenus sur ${out.length}`);
  return out.length >= 3 ? out.slice(0, 4) : null;
}

// ——— Entreprises : BODACC (annonces légales), sociétés uniquement. ———
async function entreprises() {
  const depuis = isoJours(10), res = [];
  for (let off = 0; off < 1000; off += 100) {
    const j = await lireJSON(`https://bodacc-datadila.opendatasoft.com/api/explore/v2.1/catalog/datasets/annonces-commerciales/records?limit=100&offset=${off}&order_by=${E("dateparution desc")}&where=${E(`numerodepartement="62" and dateparution>="${depuis}" and (familleavis="creation" or familleavis="vente" or familleavis="immatriculation")`)}`, "bodacc");
    res.push(...(j.results || [])); if ((j.results || []).length < 100) break;
  }
  const crea = [], ventes = [], vus = new Set();
  for (const r of res) {
    const commune = COMMUNES.get(norm(r.ville));
    if (!commune) continue;
    const fam = `${r.familleavis || ""} ${r.familleavis_lib || ""}`;
    const obj = v => { try { return typeof v === "string" ? JSON.parse(v) : (v || {}); } catch { return {}; } };
    const p = obj(r.listepersonnes).personne || {}, e = obj(r.listeetablissements).etablissement || {};
    const pers = Array.isArray(p) ? p[0] : p, etab = Array.isArray(e) ? e[0] : e;
    if (pers && pers.typePersonne && pers.typePersonne !== "pm") continue; // pas de personnes physiques
    const nom = pers?.denomination || r.commercant; if (!nom || vus.has(nom)) continue; vus.add(nom);
    if (/civile immobili/i.test(pers?.formeJuridique || "")) continue; // les SCI ne sont pas des commerces
    const item = { nom, commune, enseigne: etab?.enseigne || pers?.nomCommercial || "", act: court(String(etab?.activite || pers?.activite || "").split(/[.;]/)[0], 90) };
    if (/vente|cession/i.test(fam)) ventes.push(item);
    else if (/cr[ée]ation|immatriculation/i.test(fam)) crea.push(item);
  }
  log("entreprises", `${res.length} annonces lues, ${crea.length} créations, ${ventes.length} ventes de fonds depuis le ${depuis}`);
  return crea.length || ventes.length ? { crea, ventes } : null;
}

// ——— Ventes immobilières : DVF, pour la commune de la semaine (celle du mercredi suivant). ———
function communeSemaine() {
  const repere = iso(NOW.getTime() + 3 * 864e5);
  return [...calendrier].filter(c => c.mercredi >= repere).sort((a, b) => a.mercredi.localeCompare(b.mercredi))[0] || calendrier[semaineISO() % calendrier.length];
}
function csv(t) {
  const L = t.trim().split(/\r?\n/), H = L[0].split(",");
  return L.slice(1).map(l => { const c = l.match(/("([^"]|"")*"|[^,]*)(,|$)/g).map(x => x.replace(/,$/, "").replace(/^"|"$/g, "")); return Object.fromEntries(H.map((h, i) => [h, c[i]])); });
}
async function immo() {
  const c = communeSemaine(); let rows = null, an = null;
  const A = NOW.getUTCFullYear();
  for (const a of [A, A - 1, A - 2]) {
    try { const r = csv(await lire(`https://files.data.gouv.fr/geo-dvf/latest/csv/${a}/communes/62/${c.code}.csv`, `dvf-${a}`)); if (r.length && (!rows || a === an)) { rows = r; an = a; } if (rows && rows.length >= 40) break; if (rows && a < an) break; } catch (e) { log("dvf", `${a} : ${e.message}`); }
  }
  if (!rows) return null;
  const mut = new Map();
  for (const r of rows) { if (r.nature_mutation !== "Vente") continue; (mut.get(r.id_mutation) || mut.set(r.id_mutation, []).get(r.id_mutation)).push(r); }
  const stat = type => {
    const prix = [], m2 = [];
    for (const l of mut.values()) {
      const bati = l.filter(r => r.type_local === "Maison" || r.type_local === "Appartement");
      const autre = l.some(r => /Local industriel/.test(r.type_local || ""));
      if (bati.length !== 1 || autre || bati[0].type_local !== type) continue; // une vente = un seul logement
      const v = +bati[0].valeur_fonciere, s = +bati[0].surface_reelle_bati;
      if (!(v > 10000) || !(s > 9)) continue;
      prix.push(v); m2.push(v / s);
    }
    return { n: prix.length, prix: prix.length ? mediane(prix) : 0, m2: m2.length ? mediane(m2) : 0 };
  };
  const dates = rows.map(r => r.date_mutation).filter(Boolean).sort();
  const d = { commune: c.nom, slug: c.slug, an, fin: dates[dates.length - 1], maisons: stat("Maison"), apparts: stat("Appartement") };
  log("dvf", `${c.nom} ${an} : ${d.maisons.n} maisons, ${d.apparts.n} appartements, jusqu'au ${d.fin}`);
  return d;
}

// ——— Le palmarès : les mêmes ventes de maisons, pour les 53 communes d'un coup. ———
function ventesMaisons(rows) {
  const mut = new Map();
  for (const r of rows) { if (r.nature_mutation !== "Vente") continue; (mut.get(r.id_mutation) || mut.set(r.id_mutation, []).get(r.id_mutation)).push(r); }
  const prix = [], m2 = [];
  for (const l of mut.values()) {
    const bati = l.filter(r => r.type_local === "Maison" || r.type_local === "Appartement");
    if (bati.length !== 1 || bati[0].type_local !== "Maison" || l.some(r => /Local industriel/.test(r.type_local || ""))) continue;
    const v = +bati[0].valeur_fonciere, s = +bati[0].surface_reelle_bati;
    if (v > 10000 && s > 9) { prix.push(v); m2.push(v / s); }
  }
  return { n: prix.length, prix: prix.length ? mediane(prix) : 0, m2: m2.length ? mediane(m2) : 0 };
}
async function palmares(an) {
  an = an || NOW.getUTCFullYear() - 1; const communes = []; let vides = 0;
  const une = async c => {
    let s = { n: 0, prix: 0, m2: 0 };
    try { s = ventesMaisons(csv(await lire(`https://files.data.gouv.fr/geo-dvf/latest/csv/${an}/communes/62/${c.code}.csv`, "dvf-palmares"))); } catch (e) { vides++; }
    communes.push({ nom: c.nom, slug: c.slug, pop: c.population_totale_2026, ...s });
  };
  for (let i = 0; i < calendrier.length; i += 6) await Promise.all(calendrier.slice(i, i + 6).map(une));
  log("palmares", `${an} : ${communes.filter(x => x.n >= 5).length} communes avec au moins cinq ventes de maisons, ${vides} sans fichier`);
  return communes.some(x => x.n >= 5) ? { an, communes } : null;
}

// ——— Météo du week-end à Saint-Omer (Open-Meteo, prévisions libres de droits avec mention). ———
async function meteo() {
  const j = await lireJSON("https://api.open-meteo.com/v1/forecast?latitude=50.75&longitude=2.26&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_gusts_10m_max&timezone=Europe%2FParis&forecast_days=8", "meteo");
  const d = j.daily, jours = d.time.map((t, i) => ({ d: t, code: d.weather_code[i], tmin: d.temperature_2m_min[i], tmax: d.temperature_2m_max[i], pluie: d.precipitation_probability_max[i], rafales: d.wind_gusts_10m_max[i] }));
  log("meteo", jours.map(x => `${x.d} code ${x.code} ${x.tmin}/${x.tmax}`).join(" ; "));
  return jours.length ? jours : null;
}

// ——— La question aux lecteurs : un compteur anonyme par choix (service Abacus), aucun nom, aucune adresse. ———
const ABACUS = "https://abacus.jasoncameron.dev";
async function question() {
  const L = JSON.parse(readFileSync("lettre/questions.json", "utf8")).liste, n = semaineISO();
  // une semaine sur deux : semaines impaires la question, semaines paires le chiffre à deviner
  const rang = k => L[(Math.floor(k / 2) + 5) % L.length], actif = n % 2 === 1;
  const q = rang(n), avant = rang(n - 1), tag = iso(NOW).replace(/-/g, ""), tagAvant = isoJours(7).replace(/-/g, "");
  let votes = null;
  if (!actif) try {
    votes = [];
    for (let i = 0; i < 3; i++) { const r = await fetch(`${ABACUS}/get/paysdomer/v-${tagAvant}-${i}`, { headers: UA, signal: AbortSignal.timeout(15000) }); votes.push(r.ok ? +(await r.json()).value || 0 : 0); }
  } catch (e) { votes = null; log("question", `résultats indisponibles : ${e.message}`); }
  log("question", `${q.id} ; semaine précédente : ${votes ? votes.join("/") : "?"}`);
  return { tag, q, actif, avant: votes && votes.reduce((a, b) => a + b, 0) >= 3 ? { q: avant, votes } : null };
}

// ——— Une photo libre de la commune de la semaine : Wikimedia Commons, licence et auteur vérifiés, toujours crédités. ———
async function photo() {
  const c = communeSemaine();
  const j = await lireJSON(`https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrlimit=50&gsrsearch=${E(`filetype:bitmap "${c.nom}"`)}&prop=imageinfo&iiprop=${E("url|extmetadata|size|mime")}&iiurlwidth=1200`, "commons");
  const pages = Object.values(j.query?.pages || {}).sort((a, b) => a.index - b.index);
  const txt = s => String(s || "").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
  // d'abord un monument ou un paysage ; à défaut, toute autre photo convenable
  const BEAU = /[ée]glise|church|mairie|town hall|h[ôo]tel de ville|ch[âa]teau|castle|blockhaus|bunker|moulin|mill|marais|canal|abbaye|abbey|beffroi|belfry|cath[ée]drale|chapelle|chapel|vue|view|panorama|paysage|landscape|for[êe]t|forest/i;
  for (const p of [...pages.filter(x => BEAU.test(x.title)), ...pages.filter(x => !BEAU.test(x.title))]) {
    const i = p.imageinfo?.[0], m = i?.extmetadata || {}; if (!i) continue;
    const lic = txt(m.LicenseShortName?.value), auteur = txt(m.Artist?.value), r = i.width / i.height;
    if (i.mime !== "image/jpeg" || i.width < 1200 || r < 1.25 || r > 2.1) continue;
    if (!/^(CC BY(-SA)? \d|CC0|Public domain)/i.test(lic) || !auteur || auteur.length > 60) continue;
    if (/carte|map|plan|blason|logo|cassini|panneau|portrait|cimeti|tombe|monument aux morts|gare|train|sncf|sign\b|road|route|street/i.test(p.title)) continue;
    if (!norm(`${p.title} ${txt(m.ImageDescription?.value)} ${txt(m.Categories?.value)}`).includes(norm(c.nom))) continue;
    const d = { commune: c.nom, titre: p.title.replace(/^File:/, "").replace(/\.[a-z]+$/i, ""), url: String(i.thumburl || "").split("?")[0], page: i.descriptionurl, auteur, licence: lic };
    log("photo", `${d.titre} — ${auteur}, ${lic}`);
    return d;
  }
  log("photo", "aucune photo libre convenable, lettre sans photo"); return null;
}

// ——— Votre commune a décidé : le Radar (pages officielles des mairies, de l'agglo et de la préfecture). ———
async function radar() {
  const t = await lire("https://docs.google.com/spreadsheets/d/1RcKWS5JGtvCP38wNi04vKKWwj0d_wz7N99AUcVR3iaM/gviz/tq?tqx=out:json&range=R2:R2&headers=0", "radar");
  const cell = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)).table.rows?.[0]?.c?.[0]?.v;
  if (!cell) { log("radar", "cellule vide, rubrique omise"); return null; }
  const d = JSON.parse(cell);
  // garde-fou de dates : pas de « prochain conseil » déjà passé, pas de compte rendu de plus de quatre mois
  const auj = iso(NOW), vieux = isoJours(120);
  const conseils = (d.conseils || []).filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x.d || "") && (/prochain/i.test(x.t) ? x.d >= auj : x.d >= vieux && x.d <= auj)).sort((a, b) => b.d.localeCompare(a.d)).slice(0, 4);
  const enquetes = (d.enquetes || []).slice(0, 3);
  log("radar", `${conseils.length} conseils, ${enquetes.length} enquêtes (veille du ${d.maj})`);
  return conseils.length || enquetes.length ? { conseils: conseils.slice(0, 3), enquetes, maj: d.maj } : null;
}

// ——— Carburant : prix déclarés par les stations (flux instantané de l'État). ———
async function carburant() {
  const base = "https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/prix-des-carburants-en-france-flux-instantane-v2/records?limit=100";
  let st = [];
  for (let off = 0; off < 600; off += 100) {
    const j = await lireJSON(`${base}&offset=${off}&where=${E('code_departement="62"')}`, "carburant");
    st.push(...(j.results || [])); if ((j.results || []).length < 100) break;
  }
  st = st.filter(s => COMMUNES.has(norm(s.ville)));
  const items = [];
  for (const [cle, nom] of [["gazole", "Gazole"], ["e10", "SP95-E10"], ["sp98", "SP98"]]) {
    const ok = st.filter(s => +s[`${cle}_prix`] > 0 && NOW - new Date(s[`${cle}_maj`]) < 5 * 864e5).sort((a, b) => a[`${cle}_prix`] - b[`${cle}_prix`]);
    if (!ok.length) continue; const s = ok[0];
    items.push({ nom, prix: +s[`${cle}_prix`], adresse: propre(s.adresse), ville: COMMUNES.get(norm(s.ville)), maj: s[`${cle}_maj`] });
  }
  log("carburant", `${st.length} stations dans l'agglo, ${items.length} carburants`);
  return items.length ? { stations: st.length, items } : null;
}

// ——— L'Aa : hauteur à Wizernes (Hub'Eau, temps réel) et vigilance du tronçon (Vigicrues). ———
async function aa() {
  const H = "https://hubeau.eaufrance.fr/api/v2/hydrometrie/observations_tr?code_entite=E403571003&grandeur_hydro=H&size=1&fields=date_obs,resultat_obs";
  const dernier = (await lireJSON(`${H}&sort=desc`, "aa")).data?.[0];
  const avant = (await lireJSON(`${H}&sort=asc&date_debut_obs=${E(new Date(NOW.getTime() - 7 * 864e5).toISOString())}`, "aa-7j")).data?.[0];
  if (!dernier || NOW - new Date(dernier.date_obs) > 864e5) { log("aa", "pas de mesure récente"); return null; }
  let niv = 0;
  try {
    const g = await lireJSON("https://www.vigicrues.gouv.fr/services/1/InfoVigiCru.geojson", "vigicrues");
    niv = +g.features.find(x => x.properties?.CdEntCru === "AP5" && x.properties?.lbentcru === "Aa")?.properties?.NivInfViCr || 0;
  } catch (e) { log("aa", `vigilance indisponible : ${e.message}`); }
  let serie = [];
  try {
    const j = await lireJSON(`${H.replace("size=1", "size=5000")}&sort=asc&date_debut_obs=${E(new Date(NOW.getTime() - 7 * 864e5).toISOString())}`, "aa-serie");
    const pts = (j.data || []).filter(p => p.resultat_obs != null), pas = Math.max(1, Math.floor(pts.length / 168));
    serie = pts.filter((p, i) => i % pas === 0 || i === pts.length - 1).map(p => p.resultat_obs);
  } catch (e) { log("aa", `courbe indisponible : ${e.message}`); }
  const d = { serie, mm: dernier.resultat_obs, cm7: avant ? Math.round((dernier.resultat_obs - avant.resultat_obs) / 10) : null, date: dernier.date_obs, niv };
  log("aa", `${serie.length} points de courbe`);
  log("aa", `${d.mm} mm, ${d.cm7} cm en sept jours, vigilance ${niv || "?"}`);
  return d;
}

// ——— Le chiffre à deviner (réponse la semaine suivante). ———
function jeu() {
  const D = JSON.parse(readFileSync("lettre/devinettes.json", "utf8")), L = D.liste, n = semaineISO();
  const premiere = D.premiere_semaine === `${NOW.getUTCFullYear()}-${n}`;
  return { q: L[Math.floor(n / 2) % L.length], hier: null };
}


// ——— La page publique des sorties de la semaine (sorties.html), refaite à chaque fabrication ———
// — Agenda : tri des événements de la semaine en « tout le week-end » et « jour par jour » —
function trierAgenda(ev) {
  const ven = iso(NOW), sam = plus(ven, 1), dim = plus(ven, 2);
  const duree = e => (new Date(e.d2) - new Date(e.d1)) / 864e5;
  const titre = e => { const m = e.t.split(/\s*[|│]\s*/); return m.length > 1 ? { k: m[0].trim(), t: m.slice(1).join(" – ").trim() } : { k: /march[ée] de no[ëe]l/i.test(e.t) ? "Marché de Noël" : /no[ëe]l/i.test(e.t) ? "Noël" : "Sortie", t: e.t }; };
  const we = ev.filter(e => duree(e) <= 14 && e.d1 <= dim && e.d2 >= ven).map(e => ({ ...e, ...titre(e) }));
  const long = we.filter(e => e.d1 < ven || (e.d1 === ven && e.d2 >= dim)); // déjà en cours, ou sur les trois jours
  const parJour = [ven, sam, dim].map(d => ({ d, items: we.filter(e => !long.includes(e) && e.d1 === d) }));
  // variété : on alterne les genres au lieu d'aligner dix marchés de Noël
  const varier = a => { const g = new Map(); for (const e of a) (g.get(e.k) || g.set(e.k, []).get(e.k)).push(e); const out = []; for (let i = 0; out.length < a.length; i++) for (const l of g.values()) if (l[i]) out.push(l[i]); return out; };
  for (const j of parJour) j.items = varier(j.items);
  return { ven, dim, total: ev.length, we: we.length, communes: new Set(we.map(e => e.c).filter(Boolean)).size, noel: we.filter(e => /march[ée] de no[ëe]l/i.test(e.t)).length, long: varier(long), parJour, permanents: ev.filter(e => duree(e) > 14).length };
}
function ecrireSorties(D) {
  if (!D.agenda?.length) return;
  const A = trierAgenda(D.agenda);
  const texte = s => s.replace(/&nbsp;/g, " ").replace(/&middot;/g, "·").replace(/<[^>]+>/g, "");
    // la page publique des sorties de la semaine, refaite à chaque fabrication
    const sem = ev => `<ul>${ev.map(e => `<li><a href="${esc(e.u)}">${esc(e.t)}</a><span> · ${esc([e.k, e.c, e.d2 > e.d1 ? `jusqu'au ${texte(jour(e.d2 + "T12:00:00Z"))}` : ""].filter(Boolean).join(" · "))}</span></li>`).join("")}</ul>`;
    const tous = D.agenda.map(e => { const m = e.t.split(/\s*[|│]\s*/); return m.length > 1 ? { ...e, k: m[0].trim(), t: m.slice(1).join(" – ").trim() } : { ...e, k: "" }; });
    const duree = e => (new Date(e.d2) - new Date(e.d1)) / 864e5, jours7 = [...Array(7)].map((_, i) => plus(A.ven, i));
    let corps = "";
    for (const d of jours7) { const l = tous.filter(e => duree(e) <= 14 && e.d1 === d); if (l.length) corps += `<h2 id="j-${d}">${jourSem(d)}</h2>${sem(l)}`; }
    const enCours = tous.filter(e => duree(e) <= 14 && e.d1 < A.ven && e.d2 >= A.ven), longs = tous.filter(e => duree(e) > 14);
    const weLong = tous.filter(e => duree(e) <= 14 && (e.d1 < A.ven || (e.d1 === A.ven && e.d2 >= A.dim)) && e.d2 >= A.ven);
    if (weLong.length) corps += `<h2 id="week-end">Tout le week-end</h2>${sem(weLong)}`;
    if (longs.length) corps += `<h2 id="long-cours">Visites et rendez-vous au long cours</h2>${sem(longs)}`;
    writeFileSync("sorties.html", `<!DOCTYPE html>
<html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Les sorties de la semaine dans l'Audomarois — Pays d'Omer</title>
<meta name="description" content="Toutes les sorties de la semaine à Saint-Omer et dans l'Audomarois, jour par jour, d'après les fiches de l'Office de tourisme.">
<link rel="icon" href="/favicon.ico">
<style>body{margin:0;background:#EDEAE1;color:#12332B;font-family:Georgia,serif}.page{max-width:640px;margin:0 auto;padding:28px 16px 48px}.tete{background:#12332B;text-align:center;padding:30px 20px 26px}.tete a{color:#F7F2E8;text-decoration:none;font-size:34px}.tete div{font-family:Arial,Helvetica,sans-serif;font-size:11px;letter-spacing:4px;color:#C2A05A;text-transform:uppercase;margin-top:12px}.carte{background:#F7F2E8;border:1px solid #E2DCCB;padding:22px 26px 30px}h1{font-size:26px;font-weight:normal;margin:8px 0 4px}h2{font-size:19px;font-style:italic;font-weight:normal;color:#2F6E78;border-top:2px solid #C2A05A;padding-top:12px;margin:28px 0 6px}ul{list-style:none;margin:0;padding:0}li{padding:9px 0;border-bottom:1px solid #E4DDCC;font-size:17px;line-height:1.35}li a{color:#12332B;text-decoration:none}li span{font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#6B7A72}.note{font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:1.6;color:#6B7A72}.bouton{display:inline-block;margin-top:10px;background:#C2A05A;color:#12332B;text-decoration:none;font-family:Arial,Helvetica,sans-serif;font-size:12.5px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;padding:13px 24px}</style></head>
<body><div class="page"><div class="tete"><a href="/">Pays d&rsquo;Omer</a><div>Les sorties de la semaine</div></div><div class="carte">
<h1>${tous.length} rendez-vous, du ${texte(jour(A.ven + "T12:00:00Z"))} au ${texte(jour(jours7[6] + "T12:00:00Z"))}</h1>
<p class="note">Dates et lieux repris des fiches de l'Office de tourisme du Pays de Saint-Omer, relevées le ${texte(jourAn(NOW))}. Vérifiez horaires et réservations sur la fiche de chaque événement.</p>
${corps}
<p class="note" style="margin-top:28px">Chaque vendredi, la lettre de Pays d'Omer choisit trois sorties et résume la semaine dans l'Audomarois.<br><a class="bouton" href="/lettre.html?utm_source=sorties">Recevoir la lettre</a></p>
</div></div></body></html>
`);
}

// ═══════════════════════ LA MISE EN PAGE — version 3 (maquette validée le 21 déc. 2026) ═══════════════════════
// Règles : pas de météo, pas de carburant, pas de palmarès. Un sujet local en ouverture, l'agenda au cœur,
// « Ça bouge » sous le nom d'enseigne, l'avis des habitants seulement sur des enquêtes récentes.
// Les fonds sont écrits avec bgcolor + background-color (jamais le raccourci « background: », que certains outils suppriment).
const C = { nuit: "#0E2822", vert: "#12332B", or: "#C2A05A", ocre: "#8A6A2B", creme: "#F7F2E8", fond: "#EDEAE1", sarcelle: "#2F6E78", gris: "#5A6862", texte: "#3E4F48", filet: "#E4DDCC", blanc: "#FFFDF8", ligne: "#2E5247" };
const SERIF = "font-family:Georgia,serif;";
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const MOISC = ["JANV.", "FÉVR.", "MARS", "AVR.", "MAI", "JUIN", "JUIL.", "AOÛT", "SEPT.", "OCT.", "NOV.", "DÉC."];
const jourCourt = d => { const x = new Date(d + "T12:00:00Z"), j = x.getUTCDate(); return `${j === 1 ? "1<sup>er</sup>" : j}&nbsp;${["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."][x.getUTCMonth()]}`; };
const fond = (c, extra = "") => `bgcolor="${c}" style="background-color:${c};${extra}"`;
let nRub = 0;
const titreRub = (t, sous) => `<div><span style="${SERIF}font-style:italic;font-size:20px;color:${C.ocre}">${String(++nRub).padStart(2, "0")}</span>&nbsp;&nbsp;<span style="font-size:13px;letter-spacing:3px;text-transform:uppercase;font-weight:bold">${t}</span></div>${sous ? `<div style="${SERIF}font-size:30px;line-height:1.15;margin-top:8px">${sous}</div>` : ""}`;
const sousTitre = t => `<div style="margin-top:30px;font-size:12px;letter-spacing:2.5px;text-transform:uppercase;font-weight:bold">${t}</div>`;
const petite = t => `<div style="margin-top:10px;font-size:12px;line-height:1.6;color:${C.gris}">${t}</div>`;
const fleche = `&nbsp;<span style="color:${C.sarcelle}">&rarr;</span>`;
const bloc = (contenu, haut = 50) => `<tr><td style="padding:${haut}px 44px 0">\n${contenu}\n</td></tr>\n`;
const deuxColonnes = cartes => { if (cartes.length === 1) return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:12px"><tr>${cartes[0].replace('width="49%"', 'width="100%"')}</tr></table>`; let r = ""; for (let i = 0; i < cartes.length; i += 2) r += `${i ? `<tr><td colspan="3" height="12"></td></tr>` : ""}<tr>${cartes[i]}<td width="2%"></td>${cartes[i + 1] || `<td width="49%"></td>`}</tr>`; return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:12px">${r}</table>`; };

// — Les sorties : une à la une, « Avec les enfants », « Dernière chance » —
const titreEv = e => { const m = e.t.split(/\s*[|│]\s*/); return m.length > 1 ? { genre: m[0].trim(), nom: m.slice(1).join(" – ").trim() } : { genre: "", nom: e.t.trim() }; };
const ageDe = t => { let m = t.match(/\((\d+)\s*[-–à]\s*(\d+)\s*ans\)/i); if (m) return `${m[1]}–${m[2]} ANS`; m = t.match(/d[èe]s\s*(\d+)\s*ans/i); if (m) return `DÈS ${m[1]} ANS`; m = t.match(/\((\d+)\s*ans\)/i); if (m) return `${m[1]} ANS`; return null; };
const propreTitre = s => s.replace(/^visitez\s+/i, "").replace(/["“”«»]/g, "").replace(/'/g, "’").replace(/\s+/g, " ").trim();
const sansAge = s => propreTitre(s).replace(/\s*\((\d+\s*[-–à]\s*\d+|\d+|d[èe]s\s*\d+)\s*ans\)\s*/ig, " ").replace(/\s*\(tout public\)\s*/i, " ").trim();
const FAMILLE = /p[èe]re[- ]no[ëe]l|enfant|famille|bouts? d.chou|conte|marionnet|ludo|jeunesse/i;
function choisirSorties(ev) {
  const ven = iso(NOW), fin = plus(ven, 9), duree = e => (new Date(e.d2) - new Date(e.d1)) / 864e5;
  const actifs = ev.filter(e => e.d1 <= fin && e.d2 >= ven && !/complet/i.test(e.t));
  const pris = new Set(), prendre = e => { pris.add(e.u); return e; };
  // à la une : le grand rendez-vous de la période (genres festifs d'abord, puis le plus long encore à venir), hors visites permanentes
  const FETE = /^(EVENEMENT|FESTIVITES|SPECTACLE|ANIMATION|CONCERT|SAISON MERVEILLEUSE)/;
  const cand = actifs.filter(e => duree(e) <= 60 && FETE.test(norm(titreEv(e).genre)) && !ageDe(e.t));
  cand.sort((a, b) => (norm(titreEv(a).genre).startsWith("EVENEMENT") || norm(titreEv(a).genre).startsWith("FESTIVITES") ? 0 : 1) - (norm(titreEv(b).genre).startsWith("EVENEMENT") || norm(titreEv(b).genre).startsWith("FESTIVITES") ? 0 : 1) || duree(b) - duree(a));
  const une = cand[0] ? prendre(cand[0]) : null;
  // dernière chance : expositions installées depuis longtemps qui ferment dans les quinze jours
  const fermeture = actifs.filter(e => !pris.has(e.u) && /^EXPO/.test(norm(titreEv(e).genre)) && duree(e) > 20 && e.d2 <= plus(ven, 14)).sort((a, b) => a.d2.localeCompare(b.d2)).slice(0, 3).map(prendre);
  // avec les enfants : une tranche d'âge dans le titre, ou un rendez-vous familial ; les plus proches d'abord, un par lieu
  const lieux = new Set();
  const enfants = actifs.filter(e => !pris.has(e.u) && (ageDe(e.t) || FAMILLE.test(e.t)) && !/0\s*[-–]\s*3\s*ans/.test(e.t))
    .sort((a, b) => (a.d1 < ven ? ven : a.d1).localeCompare(b.d1 < ven ? ven : b.d1) || duree(a) - duree(b))
    .filter(e => { const k = norm(e.l).slice(0, 18) + e.c; if (lieux.has(k)) return false; lieux.add(k); return true; }).slice(0, 4);
  if (enfants.length > 1 && enfants.length % 2) enfants.pop(); // des cartes par deux
  enfants.forEach(prendre);
  return { ven, fin, une, enfants, fermeture, total: actifs.length };
}

// — Ça bouge : seulement les commerces qu'on peut pousser, avec un libellé lisible —
const METIERS = [[/tacos|snack|restauration rapide|fast/i, "Restauration rapide"], [/pizz/i, "Pizzeria"], [/restaura/i, "Restaurant"], [/caf[ée]|\bbar\b|d[ée]bit de boissons|brasserie(?! artisan)/i, "Café, bar"], [/tabac/i, "Tabac"], [/boulang/i, "Boulangerie"], [/p[âa]tisser/i, "Pâtisserie"], [/boucher|charcut/i, "Boucherie"], [/traiteur/i, "Traiteur"], [/[ée]picerie|alimentation g[ée]n[ée]rale|supérette/i, "Épicerie"], [/coiff/i, "Salon de coiffure"], [/esth[ée]ti|institut de beaut|onglerie/i, "Institut de beauté"], [/fleur/i, "Fleuriste"], [/librair/i, "Librairie"], [/pr[êe]t-[àa]-porter|v[êe]tement/i, "Boutique de vêtements"], [/chaussur/i, "Chaussures"], [/bijou/i, "Bijouterie"], [/optique|opticien/i, "Opticien"], [/pharmac/i, "Pharmacie"], [/garage|r[ée]paration (de )?v[ée]hicul|carrosserie/i, "Garage"], [/h[ôo]tel(?!ier)/i, "Hôtel"], [/g[îi]te|chambres? d.h[ôo]tes/i, "Gîte, chambres d'hôtes"], [/salle de sport|fitness|musculation/i, "Salle de sport"], [/toilettage/i, "Toilettage"], [/caviste|\bcave\b|vente de vins/i, "Caviste"], [/brasseur|bi[èe]re artisan|brasserie artisan/i, "Brasserie artisanale"]];
const metier = act => { const l = []; for (const [re, nom] of METIERS) if (re.test(act) && !l.includes(nom)) l.push(nom); if (l.includes("Restauration rapide") || l.includes("Pizzeria")) l.splice(l.indexOf("Restaurant") >>> 0, l.includes("Restaurant") ? 1 : 0); return l.slice(0, 2).map((x, i) => i ? x[0].toLowerCase() + x.slice(1) : x).join(", "); };
const FORMES = /^(SNC|SARL|SAS|SASU|EURL|SCI|SA|SCEA|EARL|SELARL)\s+|\s+(SNC|SARL|SAS|SASU|EURL)$/i;

function page(D) {
  nRub = 0;
  const auj = iso(NOW), tags = [];
  let h = "";

  // ——— 1. Le sujet de la semaine (lettre/sujet.json, valable pour une seule lettre) ———
  const S = D.sujet && D.sujet.pour === auj ? D.sujet : null;
  if (S) {
    tags.push(S.etiquette || "Le sujet de la semaine");
    let date = "";
    if (S.echeance) {
      const x = new Date(S.echeance + "T12:00:00Z"), j = x.getUTCDate(), dans = Math.round((x - new Date(auj + "T12:00:00Z")) / 864e5);
      date = `<td ${fond(C.vert, `color:${C.creme};padding:20px 8px`)} width="130" valign="top" align="center"><div style="${SERIF}font-size:52px;line-height:1">${j}${j === 1 ? `<sup style="font-size:20px">er</sup>` : ""}</div><div style="font-size:12px;letter-spacing:2px;text-transform:uppercase;color:${C.or};font-weight:bold;margin-top:8px">${MOIS[x.getUTCMonth()]}</div>${dans > 0 ? `<div style="font-size:12px;color:#CBD6CF;margin-top:12px">dans ${dans}&nbsp;jour${dans > 1 ? "s" : ""}</div>` : ""}</td><td width="24"></td>`;
    }
    const ch = S.changements || [];
    h += bloc(`<div style="font-size:12px;letter-spacing:3px;text-transform:uppercase;color:${C.ocre};font-weight:bold">Le sujet de la semaine</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:16px"><tr>${date}<td valign="top"><div style="${SERIF}font-size:27px;line-height:1.2">${S.titre}</div><div style="${SERIF}font-size:16px;line-height:1.6;color:#2A3F38;margin-top:12px">${S.chapo}</div></td></tr></table>
${ch.length ? `<table ${fond(C.blanc, `margin-top:24px;border:1px solid ${C.filet}`)} role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="padding:20px 22px"><div style="font-size:12px;letter-spacing:2.5px;text-transform:uppercase;font-weight:bold">Ce que ça change pour vous</div><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:14px"><tr>${ch.map((c, i) => `<td width="${Math.floor(100 / ch.length)}%" valign="top" style="${i < ch.length - 1 ? "padding-right:12px" : ""}"><div style="${SERIF}font-size:22px;color:${C.sarcelle}">${c.v}</div><div style="font-size:13px;line-height:1.5;color:${C.texte};margin-top:6px">${c.t}</div></td>`).join("")}</tr></table></td></tr></table>` : ""}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:14px"><tr><td style="font-size:12px;color:${C.gris}">${S.source || ""}</td>${S.lien ? `<td align="right"><a href="${esc(S.lien)}" style="font-size:14px;font-weight:bold;color:${C.sarcelle};text-decoration:none">Lire l’article&nbsp;&rarr;</a></td>` : ""}</tr></table>`, 44);
  } else if (D.revue?.length) {
    // à défaut de sujet : les titres de la presse locale, tels quels
    tags.push("La presse locale");
    h += bloc(`<div style="font-size:12px;letter-spacing:3px;text-transform:uppercase;color:${C.ocre};font-weight:bold">Ce qu’on lit cette semaine</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:10px">${D.revue.slice(0, 3).map((a, i, l) => `<tr><td style="padding:16px 0;${i < l.length - 1 ? `border-bottom:1px solid ${C.filet}` : ""}"><div style="font-size:11px;letter-spacing:2px;text-transform:uppercase;font-weight:bold;color:${C.ocre}">${esc(a.media)} &middot; ${jourCourt(iso(a.date))}</div><a href="${esc(a.url)}" style="display:block;margin-top:6px;${SERIF}font-size:21px;line-height:1.3;color:${C.vert};text-decoration:none">${esc(a.t)}${fleche}</a></td></tr>`).join("")}</table>
${petite("Titres repris tels quels. Les articles appartiennent aux journaux cités ; certains sont réservés à leurs abonnés.")}`, 44);
  }

  // ——— Le chiffre de la semaine ———
  const im = D.immo && (D.immo.maisons.n >= 5 ? ["maison", D.immo.maisons] : D.immo.apparts.n >= 5 ? ["appartement", D.immo.apparts] : null);
  if (im) h += bloc(`<table ${fond(C.vert)} role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td style="padding:24px 0 24px 28px;${SERIF}font-size:46px;color:${C.creme};white-space:nowrap">${euro(im[1].prix)}</td>
<td style="padding:24px 28px 24px 20px"><div style="border-left:2px solid ${C.or};padding-left:18px"><div style="font-size:11px;letter-spacing:2.5px;text-transform:uppercase;color:${C.or};font-weight:bold">Le chiffre de la semaine</div><div style="${SERIF}font-size:15px;line-height:1.45;color:${C.creme};margin-top:6px">le prix médian d’une ${im[0]} vendue à <a href="https://paysdomer.fr/commune/${esc(D.immo.slug)}.html?utm_source=lettre" style="color:${C.creme}">${esc(D.immo.commune)}</a> en ${D.immo.an}, sur ${im[1].n}&nbsp;ventes</div></div></td></tr></table>
${petite(`Ventes enregistrées jusqu’au ${jourAn(D.immo.fin)} (Demandes de valeurs foncières, État). Calcul Pays d’Omer : ventes d’un seul logement.`)}`, S || D.revue?.length ? 36 : 44);

  // ——— L'Aa, seulement quand elle monte ———
  const VIGI = { 2: "jaune", 3: "orange", 4: "rouge" };
  if (D.aa && (D.aa.niv >= 2 || D.aa.cm7 >= 10)) {
    tags.push("L’Aa monte");
    h += bloc(`<table ${fond(C.blanc, `border:1px solid ${C.filet}`)} role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td ${fond(VIGI[D.aa.niv] ? "#D9731A" : C.sarcelle)} width="8"></td><td style="padding:18px 22px"><div style="font-size:12px;letter-spacing:2px;text-transform:uppercase;font-weight:bold;color:${C.sarcelle}">L’Aa à Wizernes</div><div style="${SERIF}font-size:20px;line-height:1.35;margin-top:6px">${(D.aa.mm / 1000).toFixed(2).replace(".", ",")}&nbsp;m${D.aa.cm7 > 0 ? `, en hausse de ${D.aa.cm7}&nbsp;cm en sept jours` : ""}${VIGI[D.aa.niv] ? `, vigilance ${VIGI[D.aa.niv]}` : ""}.</div><a href="https://paysdomer.fr/aa_en_direct.html?utm_source=lettre" style="display:inline-block;margin-top:8px;font-size:13px;font-weight:bold;color:${C.sarcelle};text-decoration:none">Suivre le niveau en direct&nbsp;&rarr;</a></td></tr></table>
${petite("Hauteur mesurée par Hub’Eau, vigilance publiée par Vigicrues.")}`, 36);
  }

  // ——— 2. Les sorties ———
  const A = D.agenda?.length ? choisirSorties(D.agenda) : null, SO = "https://paysdomer.fr/sorties.html?utm_source=lettre";
  const nIdees = A ? (A.une ? 1 : 0) + A.enfants.length + A.fermeture.length : 0;
  if (nIdees >= 2) {
    const N = ["", "Une", "Deux", "Trois", "Quatre", "Cinq", "Six", "Sept", "Huit", "Neuf", "Dix"][nIdees] || String(nIdees);
    const noel = A.ven >= `${A.ven.slice(0, 4)}-12-18` && A.ven <= `${A.ven.slice(0, 4)}-12-31`;
    tags.push(`Vos sorties : ${nIdees} idées`);
    let s = titreRub(noel ? "Vos vacances" : "Vos sorties", `${N} idées pour ${noel ? "la semaine de Noël" : "cette semaine"}`);
    const quand = e => e.d1 > A.ven ? (e.d2 > e.d1 ? `du ${jourCourt(e.d1)} au ${jourCourt(e.d2)}` : `le ${jourCourt(e.d1)}`) : `jusqu’au ${jourCourt(e.d2)}`;
    const lieu = e => [e.l && !/^\d/.test(e.l) ? esc(court(e.l.split(" - ")[0], 40)) : "", e.c && !norm(e.l).includes(norm(e.c)) ? esc(e.c) : ""].filter(Boolean).join(", ");
    if (A.une) {
      const t = titreEv(A.une);
      s += `\n<table ${fond(C.sarcelle, "margin-top:22px")} role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="padding:28px 30px;color:${C.creme}"><div style="font-size:12px;letter-spacing:2.5px;text-transform:uppercase;color:#F2D9A0;font-weight:bold">À la une &middot; ${quand(A.une)}</div><div style="${SERIF}font-size:27px;line-height:1.2;margin-top:10px;color:${C.creme}">${esc(sansAge(t.nom))}</div><div style="font-size:14px;color:#E3EEEC;margin-top:8px">${lieu(A.une)}</div><table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:18px"><tr><td ${fond(C.creme)}><a href="${esc(A.une.u)}" style="display:inline-block;padding:12px 18px;color:${C.vert};text-decoration:none;font-size:13px;font-weight:bold;letter-spacing:1.5px;text-transform:uppercase">Voir la fiche&nbsp;&rarr;</a></td></tr></table></td></tr></table>`;
    }
    if (A.enfants.length) {
      s += sousTitre("Avec les enfants");
      s += deuxColonnes(A.enfants.map(e => { const age = ageDe(e.t); return `<td ${fond(C.blanc, `border:1px solid ${C.filet};padding:18px`)} width="49%" valign="top"><span ${fond(age ? "#F2E6C8" : "#DCEAE8", `color:${age ? "#6B5220" : "#1F4E55"};font-size:11px;font-weight:bold;letter-spacing:1px;padding:3px 8px`)}>${age || "EN FAMILLE"}</span><div style="${SERIF}font-size:18px;line-height:1.25;margin-top:10px"><a href="${esc(e.u)}" style="color:${C.vert};text-decoration:none">${esc(sansAge(titreEv(e).nom))}${fleche}</a></div><div style="font-size:12px;color:${C.gris};margin-top:6px">${lieu(e)} &middot; ${quand(e)}</div></td>`; }));
    }
    if (A.fermeture.length) {
      s += sousTitre("Dernière chance : ces expositions ferment bientôt");
      s += `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:6px">${A.fermeture.map((e, i, l) => { const bord = i < l.length - 1 ? `border-bottom:1px solid ${C.filet}` : "", j = Math.round((new Date(e.d2) - new Date(A.ven)) / 864e5), x = new Date(e.d2 + "T12:00:00Z"); return `<tr><td width="60" style="padding:14px 0;${bord}"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td ${fond(C.vert, `color:${C.creme}`)} width="58" height="58" align="center"><div style="${SERIF}font-size:21px;line-height:1">${j ? `J-${j}` : "Auj."}</div><div style="font-size:9px;letter-spacing:1px;color:${C.or};margin-top:3px">${x.getUTCDate()}&nbsp;${MOISC[x.getUTCMonth()]}</div></td></tr></table></td><td style="padding:14px 0 14px 16px;${bord}"><a href="${esc(e.u)}" style="${SERIF}font-size:18px;color:${C.vert};text-decoration:none">${esc(propreTitre(titreEv(e).nom).replace(/\s+(au|à la|à l’|à)\s+.*$/i, ""))}${fleche}</a><div style="font-size:12px;color:${C.gris};margin-top:4px">${lieu(e)}</div></td></tr>`; }).join("")}</table>`;
    }
    s += `\n<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:22px"><tr><td ${fond(C.or)} align="center"><a href="${SO}" style="display:block;padding:17px;color:${C.vert};text-decoration:none;font-size:13px;font-weight:bold;letter-spacing:2.5px;text-transform:uppercase">Toutes les sorties de la semaine&nbsp;&rarr;</a></td></tr></table>`;
    s += petite("Dates et lieux repris des fiches de l’Office de tourisme du Pays de Saint-Omer. Vérifiez horaires et réservations sur chaque fiche.");
    h += bloc(s);
  }

  // ——— 3. Ça bouge ———
  if (D.entreprises) {
    const e = D.entreprises, vus = new Set();
    const items = [...e.crea.map(x => ({ ...x, k: "Nouvelle adresse" })), ...e.ventes.map(x => ({ ...x, k: "Nouveau propriétaire" }))]
      .map(x => ({ ...x, m: metier(`${x.act} ${x.nom} ${x.enseigne || ""}`) })).filter(x => x.m)
      .map(x => ({ ...x, titre: x.enseigne ? propre(x.enseigne) : x.k === "Nouvelle adresse" ? propre(x.nom.replace(FORMES, "")) : x.m }))
      .filter(x => { const c = norm(x.titre + x.commune); if (vus.has(c)) return false; vus.add(c); return true; }).slice(0, 4);
    if (items.length) {
      tags.push("Ça bouge");
      h += bloc(`${titreRub("Ça bouge")}
${items.map((x, i) => `<table ${fond(C.blanc, `margin-top:${i ? 12 : 16}px;border:1px solid ${C.filet}`)} role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td ${fond(x.k === "Nouvelle adresse" ? C.sarcelle : C.or)} width="8"></td><td style="padding:20px 22px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="font-size:12px;letter-spacing:2px;text-transform:uppercase;font-weight:bold;color:${x.k === "Nouvelle adresse" ? C.sarcelle : C.ocre}">${x.k}</td><td align="right" style="font-size:13px;color:${C.gris}">${esc(x.commune)}</td></tr></table><div style="${SERIF}font-size:24px;margin-top:8px">${esc(x.titre)}</div>${x.titre !== x.m ? `<div style="font-size:14px;color:${C.texte};margin-top:4px">${esc(x.m)}</div>` : ""}</td></tr></table>`).join("\n")}
${petite("Seuls les commerces ouverts au public sont listés, sous leur nom d’enseigne quand il est déclaré. Source : Bodacc, annonces des dix derniers jours.")}`);
    }
  }

  // ——— 4. À vous de donner votre avis : enquêtes publiques publiées depuis moins de deux mois ———
  const MOISN = Object.fromEntries(MOIS.map((m, i) => [norm(m), i]));
  const publiee = p => { const m = norm(p).match(/(\d{1,2}) ([A-Z]+) (\d{4})/); return m && MOISN[m[2]] != null ? iso(Date.UTC(+m[3], MOISN[m[2]], +m[1], 12)) : null; };
  const avis = (D.radar?.enquetes || []).map(x => ({ ...x, d: publiee(x.p || "") })).filter(x => x.d && x.d >= isoJours(60) && x.u).slice(0, 2);
  if (avis.length) {
    tags.push("Donnez votre avis");
    const lisible = t => { t = t.replace(/^projet (de |d’|d')/i, m => "").replace(/\bPLUI\b/g, "plan local d’urbanisme intercommunal").replace(/'/g, "’"); return t[0].toUpperCase() + t.slice(1); };
    h += bloc(`${titreRub("À vous de donner votre avis")}
${deuxColonnes(avis.map(x => `<td ${fond(C.blanc, `border:1px solid ${C.filet};padding:18px`)} width="49%" valign="top"><div style="font-size:11px;letter-spacing:2px;text-transform:uppercase;font-weight:bold;color:${C.ocre}">Enquête publique &middot; ${esc(x.c === "CAPSO" ? "Capso" : x.c)}</div><div style="${SERIF}font-size:18px;line-height:1.3;margin-top:8px">${esc(lisible(x.t))}</div><a href="${esc(x.u)}" style="display:inline-block;margin-top:10px;font-size:13px;color:${C.sarcelle};font-weight:bold;text-decoration:none">Publiée le ${jourCourt(x.d)}&nbsp;&rarr;</a></td>`))}
${petite(`Relevé automatique des pages officielles. ${`<a href="https://paysdomer.fr/radar.html?utm_source=lettre" style="color:${C.sarcelle}">Tout le Radar d’Omer</a>`}.`)}`);
  }

  // ——— Garde-fou : une lettre presque vide n'est pas une lettre ———
  if (!S && !D.revue?.length && nIdees < 2) throw new Error("ni sujet, ni presse, ni sorties : lettre trop pauvre pour partir");

  const dateTxt = (() => { const s = new Date(auj + "T12:00:00Z").toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }); return s[0].toUpperCase() + s.slice(1); })();
  const objet = [S ? (S.objet || S.titre) : "", nIdees >= 2 ? `${nIdees} idées de sortie` : ""].filter(Boolean).join(" · ").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ") || "Votre semaine dans l’Audomarois";
  const pre = S ? S.chapo.replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ") : "Ce qui compte cette semaine dans l’Audomarois.";
  return `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>Pays d’Omer — ${dateTxt}</title>
<style>@media (max-width:620px){.px{padding-left:22px !important;padding-right:22px !important}}</style></head>
<body style="margin:0;padding:0;background-color:${C.fond}">
<!--OBJET:${objet}-->
<div style="display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:${C.fond}">${pre}</div>
<!-- lettre fabriquée le ${NOW.toISOString()} pour le ${auj} -->
<table ${fond(C.fond)} role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:20px 8px">
<table ${fond(C.creme, `width:640px;max-width:100%;font-family:Arial,Helvetica,sans-serif;color:${C.vert}`)} role="presentation" width="640" cellpadding="0" cellspacing="0">
<tr><td ${fond(C.vert, "padding:40px 44px 0")}>
<div style="font-size:12px;letter-spacing:3px;text-transform:uppercase;color:${C.or};font-weight:bold">&#9679;&nbsp; La lettre du vendredi</div>
<div style="${SERIF}font-size:58px;line-height:1.05;color:${C.creme};margin-top:12px">Pays d’Omer</div>
<div style="${SERIF}font-style:italic;font-size:18px;color:#CBD6CF;margin-top:12px">Ce qui compte cette semaine dans l’Audomarois.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:28px;border-top:1px solid ${C.ligne}"><tr><td style="padding:15px 0 17px;font-size:12px;letter-spacing:2px;text-transform:uppercase;color:${C.creme}">${dateTxt}</td><td align="right" style="padding:15px 0 17px;font-size:12px;letter-spacing:2px;text-transform:uppercase;color:${C.or}">7&nbsp;h &middot; 3&nbsp;min</td></tr></table>
</td></tr>
${tags.length ? `<tr><td ${fond(C.nuit, `padding:14px 44px;font-size:12px;line-height:2.2;color:${C.creme}`)}>${tags.map(t => `<span style="border:1px solid ${C.ligne};border-radius:20px;padding:5px 12px;white-space:nowrap">${t}</span>`).join("&nbsp;\n")}</td></tr>` : ""}
${h}
<tr><td style="padding:50px 44px 0"><div style="border-top:2px solid ${C.or};padding-top:20px"><div style="font-size:12px;letter-spacing:2.5px;text-transform:uppercase;font-weight:bold;color:${C.ocre}">Comment cette lettre est faite</div><div style="margin-top:8px;font-size:14px;line-height:1.7;color:${C.texte}">Assemblée automatiquement chaque vendredi à partir de sources publiques, citées sous chaque rubrique, et éditée par Thomas Valentin. Une erreur, une idée&nbsp;? Répondez simplement à ce message.</div></div></td></tr>
<!-- FOOTER -->
<tr><td style="padding:40px 0 0"><table ${fond(C.vert)} role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:30px 44px">
<div style="${SERIF}font-size:22px;color:${C.creme}">Pays d’Omer</div>
<div style="font-size:11px;letter-spacing:3px;text-transform:uppercase;color:${C.or};margin-top:6px">La lettre de l’Audomarois</div>
<div style="margin-top:16px;font-size:12px;line-height:1.7;color:#CBD6CF">Vous recevez cette lettre car vous vous êtes inscrit sur <a href="https://paysdomer.fr" style="color:${C.creme}">paysdomer.fr</a>.<br><a href="mailto:contact@paysdomer.fr?subject=D%C3%A9sinscription%20newsletter" style="color:#CBD6CF">Se désinscrire</a> &middot; <a href="https://paysdomer.fr/mentions-legales.html" style="color:#CBD6CF">Mentions légales</a></div>
</td></tr></table></td></tr>
</table></td></tr></table>
</body></html>
`;
}

// ═══════════════════════ ASSEMBLAGE ═══════════════════════
let D;
if (DONNEES) D = JSON.parse(readFileSync(DONNEES, "utf8"));
else {
  D = {};
  for (const [nom, f] of [["agenda", agenda], ["immo", immo], ["aa", aa], ["entreprises", entreprises], ["radar", radar], ["revue", revue]]) {
    try { D[nom] = await f(); } catch (e) { D[nom] = null; log(nom, `ÉCHEC, rubrique omise : ${e.message}`); }
  }
  writeFileSync("lettre/derniere.json", JSON.stringify({ fabrication: NOW.toISOString(), ...D }, null, 1));
  try {
    const hf = "lettre/historique.json", hist = existsSync(hf) ? JSON.parse(readFileSync(hf, "utf8")) : [];
    writeFileSync(hf, JSON.stringify([...hist.filter(x => x.date !== iso(NOW)), { date: iso(NOW), aa_mm: D.aa?.mm ?? null }], null, 1));
  } catch (e) { log("historique", e.message); }
  writeFileSync("lettre/journal.txt", `${NOW.toISOString()}\n${journal.join("\n")}\n`);
}
try { D.sujet = JSON.parse(readFileSync("lettre/sujet.json", "utf8")); } catch { D.sujet = null; }
log("sujet", D.sujet?.pour === iso(NOW) ? `« ${D.sujet.titre.replace(/<[^>]+>/g, "")} »` : "aucun sujet pour cette date : la presse locale ouvre la lettre");
try { ecrireSorties(D); } catch (e) { log("sorties", e.message); }
writeFileSync(SORTIE, page(D));
console.log(`Lettre écrite dans ${SORTIE} (${nRub} rubriques numérotées)`);
