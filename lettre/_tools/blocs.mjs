// Pays d'Omer — La lettre du vendredi, fabriquée entièrement par ce script.
// Aucune IA : chaque rubrique recopie une source publique. Une rubrique en échec ou vide est omise.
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
    const item = { nom, commune, act: court(String(etab?.activite || pers?.activite || "").split(/[.;]/)[0], 90) };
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

// ═══════════════════════ LA MISE EN PAGE (charte « Presse chic ») ═══════════════════════
const C = { nuit: "#0E2822", vert: "#12332B", or: "#C2A05A", creme: "#F7F2E8", fond: "#EDEAE1", sarcelle: "#2F6E78", gris: "#6B7A72", clair: "#9AA69E", filet: "#E4DDCC", blanc: "#FFFDF8" };
const SANS = "font-family:Arial,Helvetica,sans-serif;", SERIF = "font-family:Georgia,serif;";
let nRub = 0;
const rubrique = (t, sous) => `<tr><td class='px' style='padding:38px 40px 0;'><table role='presentation' width='100%' cellpadding='0' cellspacing='0'><tr><td style='border-top:2px solid ${C.or};padding-top:12px;'><span style='${SERIF}font-size:15px;font-style:italic;color:${C.or};'>${String(++nRub).padStart(2, "0")}</span><span style='${SANS}font-size:13px;font-weight:bold;letter-spacing:2.5px;color:${C.vert};text-transform:uppercase;'>&nbsp;&nbsp;${t}</span>${sous ? `<div style='${SERIF}font-size:22px;line-height:1.25;color:${C.vert};padding-top:8px;'>${sous}</div>` : ""}</td></tr></table></td></tr>`;
const lignes = items => `<tr><td class='px' style='padding:6px 40px 0;'><table role='presentation' width='100%' cellpadding='0' cellspacing='0'>${items.map((it, i) => `<tr><td style='padding:12px 0;${i < items.length - 1 ? `border-bottom:1px solid ${C.filet};` : ""}'>${it.k ? `<div style='${SANS}font-size:11px;font-weight:bold;letter-spacing:1.5px;color:${C.or};text-transform:uppercase;'>${it.k}</div>` : ""}<div style='${SERIF}font-size:17px;line-height:1.35;color:${C.vert};${it.k ? "margin-top:2px;" : ""}'>${it.t}</div>${it.m ? `<div style='${SANS}font-size:13px;line-height:1.45;color:${C.gris};margin-top:2px;'>${it.m}</div>` : ""}</td></tr>`).join("")}</table></td></tr>`;
const note = t => `<tr><td class='px' style='padding:10px 40px 0;'><p style='margin:0;${SANS}font-size:11.5px;line-height:1.5;color:${C.clair};'>${t}</p></td></tr>`;
const lien = (u, t) => `<a href='${esc(u)}' style='color:${C.vert};text-decoration:none;'>${t}</a>`;
const souligne = (u, t) => `<a href='${esc(u)}' style='color:${C.sarcelle};text-decoration:underline;'>${t}</a>`;
const bouton = (u, t) => `<tr><td align='center' style='padding:22px 40px 0;'><table role='presentation' cellpadding='0' cellspacing='0'><tr><td style='background:${C.or};'><a href='${esc(u)}' style='display:inline-block;padding:14px 28px;${SANS}font-size:12.5px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;color:${C.vert};text-decoration:none;'>${t}</a></td></tr></table></td></tr>`;

// — Une courbe en image PNG, dessinée point par point (aucune bibliothèque) —
function png(W, H, rgb) {
  const T = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = b => { let c = 0xFFFFFFFF; for (const x of b) c = T[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  const morceau = (type, data) => { const t = Buffer.concat([Buffer.from(type), data]), o = Buffer.alloc(8 + t.length); o.writeUInt32BE(data.length, 0); t.copy(o, 4); o.writeUInt32BE(crc(t), 4 + t.length); return o; };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 2;
  const brut = Buffer.alloc(H * (W * 3 + 1)); for (let y = 0; y < H; y++) Buffer.from(rgb.buffer, y * W * 3, W * 3).copy(brut, y * (W * 3 + 1) + 1);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), morceau("IHDR", ihdr), morceau("IDAT", deflateSync(brut, { level: 9 })), morceau("IEND", Buffer.alloc(0))]);
}
function courbe(serie) {
  const W = 1040, H = 260, mg = 16, px = new Uint8Array(W * H * 3);
  const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const fond = hex(C.blanc), trait = hex(C.sarcelle), grille = hex(C.filet), point = hex(C.or);
  let lo = Math.min(...serie), hi = Math.max(...serie); if (hi - lo < 40) { const m = (hi + lo) / 2; lo = m - 20; hi = m + 20; }
  const marge = (hi - lo) * 0.15; lo -= marge; hi += marge;
  const Y = v => mg + (H - 2 * mg) * (1 - (v - lo) / (hi - lo));
  const yx = new Float64Array(W), pente = new Float64Array(W);
  for (let x = 0; x < W; x++) { const f = x / (W - 1) * (serie.length - 1), i = Math.min(serie.length - 2, Math.floor(f)); yx[x] = Y(serie[i] + (serie[i + 1] - serie[i]) * (f - i)); }
  for (let x = 0; x < W; x++) pente[x] = (yx[Math.min(W - 1, x + 1)] - yx[Math.max(0, x - 1)]) / 2;
  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  const xp = W - 14, yp = yx[xp];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let c = fond;
    if ([0.25, 0.5, 0.75].some(g => y === Math.round(H * g))) c = grille;
    if (y > yx[x]) c = mix(c, trait, 0.13);
    const ep = 3 * Math.sqrt(1 + pente[x] ** 2), d = Math.abs(y - yx[x]); if (d < ep + 1) c = mix(c, trait, Math.max(0, Math.min(1, ep + 0.5 - d)));
    const r = Math.hypot(x - xp, y - yp); if (r < 11) c = mix(c, point, Math.max(0, Math.min(1, 10.5 - r)));
    px.set(c, (y * W + x) * 3);
  }
  return png(W, H, px);
}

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

function page(D) {
  nRub = 0;
  const A = D.agenda?.length ? trierAgenda(D.agenda) : null;
  const gazole = D.carburant?.items.find(x => x.nom === "Gazole");
  const VIGI = { 1: ["verte", "#3E8E5A"], 2: ["jaune", "#D9B100"], 3: ["orange", "#D9731A"], 4: ["rouge", "#B3261E"] };
  const prix3 = p => p.toFixed(3).replace(".", ",");
  const metres = mm => (mm / 1000).toFixed(2).replace(".", ",");
  let h = "";
  const texte = s => s.replace(/&nbsp;/g, " ").replace(/&middot;/g, "·").replace(/<[^>]+>/g, "");
  const immoOK = D.immo && D.immo.maisons.n >= 5;
  const objet = [A?.we ? `${A.we} sorties ce week-end` : "", gazole ? `le gazole à ${prix3(gazole.prix)} €` : "", immoOK ? `une maison à ${texte(nb(D.immo.maisons.prix))} € à ${D.immo.commune}` : ""].filter(Boolean).join(", ") || "Votre semaine dans l'Audomarois";

  // — L'essentiel : quatre lignes calculées, pour qui n'a que trente secondes —
  const ess = [];
  if (A?.we) ess.push(`<b>${pluriel(A.we, "sortie", "sorties")}</b> ce week-end dans ${pluriel(A.communes, "commune", "communes")}${A.noel > 1 ? `, dont ${A.noel}&nbsp;marchés de Noël` : ""}.`);
  if (D.immo?.maisons.n >= 5) ess.push(`À ${esc(D.immo.commune)}, une maison s'est vendue <b>${euro(D.immo.maisons.prix)}</b> en prix médian.`);
  if (gazole) ess.push(`Le gazole le moins cher de l'agglo : <b>${prix3(gazole.prix)}&nbsp;€</b> à ${esc(gazole.ville)}.`);
  const CIEL = c => c === 0 ? "Ciel dégagé" : c === 1 ? "Peu nuageux" : c === 2 ? "Éclaircies" : c === 3 ? "Couvert" : c <= 48 ? "Brouillard" : c <= 57 ? "Bruine" : c <= 65 ? "Pluie" : c <= 67 ? "Pluie verglaçante" : c <= 77 ? "Neige" : c <= 82 ? "Averses" : c <= 86 ? "Averses de neige" : "Orage";
  const samedi = iso(NOW.getTime() + 864e5), dimanche = iso(NOW.getTime() + 2 * 864e5);
  const MW = (D.meteo || []).filter(x => x.d === samedi || x.d === dimanche);
  const aaMonte = D.aa && (D.aa.niv >= 2 || D.aa.cm7 >= 10);
  if (aaMonte) ess.push(`L'Aa est à <b>${metres(D.aa.mm)}&nbsp;m</b> à Wizernes${D.aa.cm7 > 0 ? `, en hausse de ${D.aa.cm7}&nbsp;cm en sept jours` : ""}${VIGI[D.aa.niv] ? `, vigilance ${VIGI[D.aa.niv][0]}` : ""}.`);
  else if (MW[0]) ess.push(`${jourSem(MW[0].d).split(" ")[0]} : <b>${CIEL(MW[0].code).toLowerCase()}</b>, de ${Math.round(MW[0].tmin)} à ${Math.round(MW[0].tmax)}&nbsp;°C.`);
  if (D.entreprises && ess.length < 4) ess.push(`<b>${pluriel(D.entreprises.crea.length, "société créée", "sociétés créées")}</b> et ${pluriel(D.entreprises.ventes.length, "fonds cédé", "fonds cédés")} en dix jours.`);
  if (ess.length) h += `<tr><td class='px' style='padding:30px 40px 0;'><div style='${SANS}font-size:11px;font-weight:bold;letter-spacing:2.5px;color:${C.or};text-transform:uppercase;'>L'essentiel en trente secondes</div><table role='presentation' width='100%' cellpadding='0' cellspacing='0' style='margin-top:6px;'>${ess.slice(0, 4).map(l => `<tr><td width='18' valign='top' style='${SERIF}font-size:18px;line-height:1.5;color:${C.or};padding-top:6px;'>&bull;</td><td style='${SERIF}font-size:18px;line-height:1.5;color:${C.vert};padding-top:6px;'>${l}</td></tr>`).join("")}</table></td></tr>`;

  // — Le chiffre de la semaine : un seul nombre, en très grand —
  if (D.immo && (D.immo.maisons.n >= 5 || D.immo.apparts.n >= 5)) {
    const m = D.immo.maisons.n >= 5 ? D.immo.maisons : D.immo.apparts, quoi = D.immo.maisons.n >= 5 ? "maison" : "appartement";
    const ph = D.photo && D.photo.commune === D.immo.commune && /^https:\/\/(upload|thumb)\.wikimedia\.org\//.test(D.photo.url || "") ? D.photo : null;
    h += `<tr><td class='px' style='padding:34px 40px 0;'><table role='presentation' width='100%' cellpadding='0' cellspacing='0' style='background:${C.vert};'>${ph ? `<tr><td style='padding:0;'><a href='${esc(ph.page)}'><img src='${esc(ph.url)}' width='518' alt="${esc(ph.titre)}" style='display:block;width:100%;max-width:518px;height:auto;border:0;'></a></td></tr>` : ""}<tr><td align='center' style='padding:30px 24px 28px;'>`
      + `<div style='${SANS}font-size:11px;font-weight:bold;letter-spacing:2.5px;color:${C.or};text-transform:uppercase;'>Le chiffre de la semaine &middot; ${esc(D.immo.commune)}</div>`
      + `<div class='geant' style='${SERIF}font-size:60px;line-height:1.1;color:${C.creme};padding-top:10px;'>${euro(m.prix)}</div>`
      + `<div style='${SERIF}font-size:18px;line-height:1.4;color:${C.creme};padding-top:6px;'>le prix médian d'une ${quoi} vendue à ${esc(D.immo.commune)}</div>`
      + `<div style='${SANS}font-size:13px;line-height:1.5;color:#B9C7BF;padding-top:10px;'>${pluriel(m.n, "vente", "ventes")} en ${D.immo.an} &middot; ${euro(m.m2)} le m²${quoi === "maison" && D.immo.apparts.n >= 5 ? ` &middot; appartements : ${euro(D.immo.apparts.prix)}` : ""}</div>`
      + `<div style='padding-top:14px;'><a href='https://paysdomer.fr/commune/${esc(D.immo.slug)}.html?utm_source=lettre' style='${SANS}font-size:12px;font-weight:bold;letter-spacing:1.5px;text-transform:uppercase;color:${C.or};text-decoration:none;'>La fiche de ${esc(D.immo.commune)} &rarr;</a></div>`
      + `</td></tr></table></td></tr>`
      + note(`Ventes de ${D.immo.an} enregistrées jusqu'au ${jourAn(D.immo.fin)}, dernières données publiées par l'État (Demandes de valeurs foncières). Calcul Pays d'Omer : ventes d'un seul logement, hors lots multiples. ${esc(D.immo.commune)} est la commune de la semaine.${ph ? ` Photo : «&nbsp;${esc(ph.titre)}&nbsp;», ${esc(ph.auteur)}, licence ${esc(ph.licence)}, ${souligne(ph.page, "Wikimedia Commons")}.` : ""}`);
  }

  // — Ce week-end : trois sorties à la une, le reste en lignes courtes —
  if (A?.we) {
    const AG = "https://paysdomer.fr/agenda.html?utm_source=lettre";
    h += rubrique("Ce week-end", `${pluriel(A.we, "idée", "idées")} de sortie, du ${A.ven.slice(5, 7) === A.dim.slice(5, 7) ? +A.ven.slice(8) : jour(A.ven + "T12:00:00Z")} au ${jour(A.dim + "T12:00:00Z")}`);
    // la une : une sortie par jour, le genre le plus rare d'abord (règle fixe, pas de jugement)
    const PRIO = ["ANIMATION", "SPECTACLE", "CONCERT", "FESTIVITES", "SAISON MERVEILLEUSE", "EVENEMENT", "CINE", "VISITE", "RDV", "PORTES OUVERTES", "ATELIER", "SALON", "RANDO", "NOEL", "MARCHE DE NOEL"];
    const rang = e => { const k = norm(e.k), i = PRIO.findIndex(p => k.startsWith(p)); return i < 0 ? 50 : i; };
    const une = [], pris = new Set();
    for (const j of A.parJour) { const c = j.items.filter(e => !pris.has(norm(e.t))).sort((a, b) => rang(a) - rang(b))[0]; if (c) { une.push({ ...c, aff: j.d }); pris.add(norm(c.t)); } }
    for (const e of [...A.long].sort((a, b) => rang(a) - rang(b))) { if (une.length >= 3) break; if (!pris.has(norm(e.t))) { une.push({ ...e, aff: e.d1 < A.ven ? A.ven : e.d1 }); pris.add(norm(e.t)); } }
    une.sort((a, b) => a.aff.localeCompare(b.aff));
    const JOURS = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];
    const lieu = e => [e.c ? esc(e.c) : "", e.l && !/^\d/.test(e.l) ? esc(court(e.l.split(" - ")[0], 50)) : "", e.d2 > e.d1 ? `jusqu'au ${jour(e.d2 + "T12:00:00Z")}` : ""].filter(Boolean).join(" &middot; ");
    const carte = e => { const d = new Date(e.aff + "T12:00:00Z"); return `<tr><td style='padding:0 0 10px;'><table role='presentation' width='100%' cellpadding='0' cellspacing='0' style='background:${C.blanc};border:1px solid ${C.filet};'><tr><td width='78' align='center' valign='middle' style='background:${C.vert};padding:16px 0;'><div style='${SANS}font-size:11px;font-weight:bold;letter-spacing:2px;color:${C.or};text-transform:uppercase;'>${JOURS[d.getUTCDay()]}</div><div style='${SERIF}font-size:32px;line-height:1.1;color:${C.creme};'>${d.getUTCDate()}</div></td><td valign='middle' style='padding:14px 16px;'><div style='${SANS}font-size:11px;font-weight:bold;letter-spacing:1.5px;color:${C.or};text-transform:uppercase;'>${esc(e.k)}</div><div style='${SERIF}font-size:20px;line-height:1.25;color:${C.vert};margin-top:3px;'>${lien(e.u, esc(e.t))}</div><div style='${SANS}font-size:13px;line-height:1.45;color:${C.gris};margin-top:4px;'>${lieu(e)}</div></td></tr></table></td></tr>`; };
    h += `<tr><td class='px' style='padding:16px 40px 0;'><table role='presentation' width='100%' cellpadding='0' cellspacing='0'>${une.map(carte).join("")}</table></td></tr>`;
    const deja = new Set(une.map(e => e.u)), SO = "https://paysdomer.fr/sorties.html";
    const reste = [...A.parJour.map(j => [jourSem(j.d), j.items.filter(e => !deja.has(e.u)).length, `j-${j.d}`]), ["Tout le week-end", A.long.filter(e => !deja.has(e.u)).length, "week-end"]].filter(x => x[1]);
    if (reste.length) h += `<tr><td class='px' style='padding:8px 40px 0;'><table role='presentation' width='100%' cellpadding='0' cellspacing='0'>${reste.map(([t, n, a], i) => `<tr><td style='padding:10px 0;${i < reste.length - 1 ? `border-bottom:1px solid ${C.filet};` : ""}'><a href='${SO}#${a}' style='text-decoration:none;'><span style='${SERIF}font-size:17px;font-style:italic;color:${C.sarcelle};'>${t}</span><span style='${SANS}font-size:14px;color:${C.gris};'> &nbsp;&middot;&nbsp; ${n} autre${n > 1 ? "s" : ""} sortie${n > 1 ? "s" : ""}&nbsp;&rarr;</span></a></td></tr>`).join("")}</table></td></tr>`;
    h += bouton(`${SO}?utm_source=lettre`, "Toutes les sorties de la semaine &rarr;");
    h += note(`Dates et lieux repris des fiches de l'Office de tourisme du Pays de Saint-Omer. Les trois sorties à la une sont tirées par une règle fixe : une par jour, en variant les genres. Vérifiez horaires et réservations sur chaque fiche.`);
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

  // — Votre week-end pratique : la météo, le plein, et l'Aa seulement quand elle monte —
  const tuile = (c, i, n) => `<td width='${Math.floor(100 / n)}%' valign='top' align='center' style='background:${C.blanc};border:1px solid ${C.filet};${i ? "border-left:0;" : ""}padding:16px 6px 14px;'><div style='${SANS}font-size:10.5px;font-weight:bold;letter-spacing:1.5px;color:${C.or};text-transform:uppercase;'>${c.k}</div><div class='cadran' style='${SERIF}font-size:27px;line-height:1.2;color:${C.vert};padding-top:6px;'>${c.v}</div><div style='${SANS}font-size:11.5px;line-height:1.45;color:${C.gris};padding-top:6px;'>${c.m}</div></td>`;
  const rangee = l => l.length ? `<tr><td class='px' style='padding:10px 40px 0;'><table role='presentation' width='100%' cellpadding='0' cellspacing='0'><tr>${l.map((c, i) => tuile(c, i, l.length)).join("")}</tr></table></td></tr>` : "";
  const ciel = MW.map(x => ({ k: jourSem(x.d).split(" ")[0], v: `${Math.round(x.tmin)}°&nbsp;/&nbsp;${Math.round(x.tmax)}°`, m: `<b style='color:${C.vert};'>${CIEL(x.code)}</b><br>pluie ${Math.round(x.pluie ?? 0)}&nbsp;% &middot; rafales ${Math.round(x.rafales ?? 0)}&nbsp;km/h` }));
  const plein = (D.carburant?.items || []).slice(0, aaMonte ? 2 : 3).map(c => ({ k: c.nom, v: `${prix3(c.prix)}&nbsp;€`, m: `${esc(c.ville)}<br>relevé le ${jour(c.maj)}` }));
  if (aaMonte) plein.push({ k: "L'Aa à Wizernes", v: `${metres(D.aa.mm)}&nbsp;m`, m: `${D.aa.cm7 > 0 ? "+" : "−"}${Math.abs(D.aa.cm7)}&nbsp;cm en 7 jours${VIGI[D.aa.niv] ? `<br><span style='color:${VIGI[D.aa.niv][1]};'>&#9679;</span> vigilance ${VIGI[D.aa.niv][0]}` : ""}` });
  if (ciel.length || plein.length) {
    h += rubrique("Votre week-end pratique");
    h += `<tr><td style='font-size:0;line-height:0;height:4px;'>&nbsp;</td></tr>` + rangee(ciel) + rangee(plein);
    if (aaMonte && D.aa.serie?.length > 20) {
      const f = `lettre/img/aa-${iso(NOW)}.png`, s = D.aa.serie;
      mkdirSync("lettre/img", { recursive: true }); writeFileSync(f, courbe(s));
      h += `<tr><td class='px' style='padding:10px 40px 0;'><table role='presentation' width='100%' cellpadding='0' cellspacing='0' style='background:${C.blanc};border:1px solid ${C.filet};'><tr><td style='padding:14px 16px 4px;'><span style='${SANS}font-size:10.5px;font-weight:bold;letter-spacing:1.5px;color:${C.or};text-transform:uppercase;'>L'Aa à Wizernes, sept derniers jours</span><span style='${SANS}font-size:12px;color:${C.gris};'> &nbsp;entre ${metres(Math.min(...s))} et ${metres(Math.max(...s))}&nbsp;m</span></td></tr><tr><td style='padding:0;'><img src='${BASE}/${f}' width='518' alt="Courbe de la hauteur de l'Aa à Wizernes sur sept jours" style='display:block;width:100%;max-width:518px;height:auto;border:0;'></td></tr><tr><td style='padding:4px 16px 12px;'><table role='presentation' width='100%' cellpadding='0' cellspacing='0'><tr><td style='${SANS}font-size:11px;color:${C.clair};'>il y a sept jours</td><td align='right' style='${SANS}font-size:11px;color:${C.clair};'>${jour(D.aa.date)}</td></tr></table></td></tr></table></td></tr>`;
    }
    const adr = (D.carburant?.items || []).map(c => `${c.nom} : ${esc(c.adresse)}, ${esc(c.ville)}`).join(" &middot; ");
    h += note(`${ciel.length ? "Météo : prévisions Open-Meteo pour Saint-Omer, relevées à la fabrication de la lettre. " : ""}${adr ? `Carburants : stations les moins chères de l'agglo, prix déclarés sur prix-carburants.gouv.fr. ${adr}. ` : ""}${D.aa ? `L'Aa est à ${metres(D.aa.mm)}&nbsp;m à Wizernes${aaMonte ? "" : ", sans hausse notable"} : ${souligne("https://paysdomer.fr/aa_en_direct.html?utm_source=lettre", "l'Aa en direct")}.` : ""}`);
  }

  // — Le palmarès : les 53 communes classées sur un critère, différent chaque semaine —
  if (D.palmares) {
    const P = D.palmares, vente = x => x.n >= 5;
    const CRIT = [
      { t: "Où il se vend le plus de maisons", v: x => x.n / x.pop * 1000, ok: vente, f: v => `${v.toFixed(1).replace(".", ",")} pour 1&nbsp;000 habitants`, bas: "Le marché le plus calme" },
      { t: "Les communes les plus peuplées", v: x => x.pop, ok: () => true, f: v => `${nb(v)} habitants`, bas: "La moins peuplée" },
      { t: "Où le mètre carré est le plus cher", v: x => x.m2, ok: vente, f: v => `${euro(v)} le m²`, bas: "Le moins cher" },
    ], cr = CRIT[semaineISO() % CRIT.length];
    const cl = P.communes.filter(cr.ok).map(x => ({ ...x, val: cr.v(x) })).sort((a, b) => b.val - a.val);
    if (cl.length >= 8) {
      const max = cl[0].val, sem = D.immo?.commune, rs = cl.findIndex(x => x.nom === sem);
      const ligne = (x, r, dernier) => `<tr><td width='34' valign='top' style='padding:10px 0;${dernier ? "" : `border-bottom:1px solid ${C.filet};`}${SERIF}font-size:22px;font-style:italic;color:${C.or};'>${r}</td><td style='padding:10px 0;${dernier ? "" : `border-bottom:1px solid ${C.filet};`}'><table role='presentation' width='100%' cellpadding='0' cellspacing='0'><tr><td style='${SERIF}font-size:17px;color:${C.vert};'><a href='https://paysdomer.fr/commune/${esc(x.slug)}.html?utm_source=lettre' style='color:${C.vert};text-decoration:none;'>${esc(x.nom)}</a></td><td align='right' style='${SANS}font-size:13px;color:${C.gris};white-space:nowrap;'>${cr.f(x.val)}${cr.ok === vente ? `<span style='color:${C.clair};'> &middot; ${x.n} ventes</span>` : ""}</td></tr></table><table role='presentation' width='${Math.max(4, Math.round(x.val / max * 100))}%' cellpadding='0' cellspacing='0' style='margin-top:6px;'><tr><td style='background:${C.sarcelle};height:5px;line-height:5px;font-size:0;'>&nbsp;</td></tr></table></td></tr>`;
      h += rubrique("Le palmarès", cr.t);
      h += `<tr><td class='px' style='padding:8px 40px 0;'><table role='presentation' width='100%' cellpadding='0' cellspacing='0'>${cl.slice(0, 5).map((x, i) => ligne(x, i + 1, i === 4)).join("")}</table></td></tr>`;
      const bas = cl[cl.length - 1];
      h += `<tr><td class='px' style='padding:12px 40px 0;'><p style='margin:0;${SANS}font-size:14px;line-height:1.6;color:${C.gris};'>${cr.bas} : <b style='color:${C.vert};'>${esc(bas.nom)}</b>, ${cr.f(bas.val)} (${cl.length}<sup>e</sup>).${rs >= 5 && rs < cl.length - 1 ? ` ${esc(sem)}, commune de la semaine, est ${rs + 1}<sup>e</sup>.` : ""}</p></td></tr>`;
      h += note(`${cl.length} communes classées sur 53${cr.ok === vente ? ` : celles qui comptent moins de cinq ventes de maisons en ${P.an} sont écartées. Ventes de maisons en ${P.an} (Demandes de valeurs foncières) et population 2026 (Insee), calcul Pays d'Omer` : `. Population totale en vigueur en 2026, source Insee`}. ${souligne("https://paysdomer.fr/communes.html?utm_source=lettre", "Les 53 fiches communes")}.`);
    }
  }

  // — Ça bouge : seulement les enseignes qu'un habitant peut croiser —
  if (D.entreprises) {
    const e = D.entreprises;
    const VITRINE = /restaura|caf[ée]|\bbar\b|brasserie|boulang|p[âa]tisser|boucher|traiteur|pizz|tacos|snack|[ée]picerie|alimenta|coiff|esth[ée]ti|beaut[ée]|institut|fleur|librair|pr[êe]t-[àa]-porter|v[êe]tement|chaussur|bijou|optique|pharmac|garage|r[ée]paration|tabac|commerce de d[ée]tail|vente au d[ée]tail|boutique|magasin|h[ôo]tel|g[îi]te|salle de sport|fitness|toilettage|jardin|\bcave\b|\bvins?\b|bi[èe]re|brasseur/i;
    const vit = x => VITRINE.test(x.act) || VITRINE.test(x.nom);
    const items = [...e.crea.filter(vit).slice(0, 3).map(x => ({ ...x, k: "Ouverture" })), ...e.ventes.filter(vit).slice(0, 2).map(x => ({ ...x, k: "Changement de propriétaire" }))];
    if (items.length) h += rubrique("Ça bouge", "Les enseignes qui ouvrent ou changent de main") + lignes(items.map(x => ({ k: `${x.k} &middot; ${esc(x.commune)}`, t: esc(propre(x.nom)), m: esc(court(x.act.replace(/…$/, ""), 70)) })));
    if (items.length) h += note(`${pluriel(e.crea.length, "société créée", "sociétés créées")} et ${pluriel(e.ventes.length, "fonds cédé", "fonds cédés")} dans l'agglo en dix jours${items.length ? ". Seules les enseignes ouvertes au public sont listées" : ", aucune enseigne ouverte au public parmi eux"}. Source : Bodacc, bulletin officiel des annonces civiles et commerciales.`);
  }

  // — Votre commune a décidé —
  if (D.radar) {
    h += rubrique("Votre commune a décidé");
    h += lignes([...D.radar.conseils.map(x => ({ k: esc(x.c), t: x.u ? lien(x.u, esc(x.t)) : esc(x.t) })), ...D.radar.enquetes.map(x => ({ k: `Enquête publique &middot; ${esc(x.c)}`, t: x.u ? lien(x.u, esc(x.t)) : esc(x.t), m: esc(x.p || "") }))]);
    h += note(`Relevé automatique des pages officielles${D.radar.maj ? `, veille du ${jour(D.radar.maj + "T12:00:00Z")}` : ""}. ${souligne("https://paysdomer.fr/radar.html?utm_source=lettre", "Tout le Radar d'Omer")}.`);
  }

  // — Lu ailleurs —
  if (D.revue) {
    h += rubrique("Lu ailleurs");
    h += lignes(D.revue.map(a => ({ k: `${esc(a.media)} &middot; ${jour(a.date)}`, t: lien(a.url, esc(a.t)) })));
    h += note("Titres et liens repris tels quels. Les articles appartiennent aux journaux cités : certains sont réservés à leurs abonnés.");
  }

  // — La question aux lecteurs : un clic, résultat la semaine suivante —
  const resultat = () => { const Q = D.question; if (!Q?.avant) return ""; const tot = Q.avant.votes.reduce((a, b) => a + b, 0), g = Q.avant.votes.indexOf(Math.max(...Q.avant.votes)); return `<tr><td class='px' style='padding:14px 40px 0;'><p style='margin:0;${SANS}font-size:14px;line-height:1.6;color:${C.gris};'>La semaine dernière, à «&nbsp;${esc(Q.avant.q.q)}&nbsp;», vous avez répondu <b style='color:${C.vert};'>${esc(Q.avant.q.choix[g].toLowerCase())}</b> à ${Math.round(Q.avant.votes[g] / tot * 100)}&nbsp;% (${tot}&nbsp;réponses).</p></td></tr>`; };
  if (D.question?.actif) {
    const Q = D.question;
    h += rubrique("La question de la semaine", esc(Q.q.q));
    h += `<tr><td class='px' style='padding:12px 40px 0;'><table role='presentation' width='100%' cellpadding='0' cellspacing='0'>${Q.q.choix.map((c, i) => `<tr><td style='padding:0 0 6px;'><a href='https://paysdomer.fr/jeux/question.html?s=${Q.tag}&amp;q=${esc(Q.q.id)}&amp;c=${i}' style='display:block;background:${C.blanc};border:1px solid ${C.or};padding:13px 16px;${SERIF}font-size:17px;color:${C.vert};text-decoration:none;'>${esc(c)}<span style='float:right;color:${C.or};'>&rarr;</span></a></td></tr>`).join("")}</table></td></tr>`;
    h += note("Un clic suffit. Le vote est anonyme : seul le nombre de réponses par choix est compté. Résultat dans la prochaine lettre.");
  }

  // — Le jeu : chaque réponse est un lien vers la page qui donne le résultat —
  if (D.jeu && !D.question?.actif) {
    const q = D.jeu.q, L = JSON.parse(readFileSync("lettre/devinettes.json", "utf8")).liste, n = Math.max(0, L.findIndex(x => x.q === q.q));
    h += rubrique("Le chiffre à deviner", esc(q.q));
    h += `<tr><td class='px' style='padding:14px 40px 0;'><table role='presentation' width='100%' cellpadding='0' cellspacing='0'><tr>${q.choix.map((c, i) => `<td width='33%' align='center' style='background:${C.vert};${i ? `border-left:3px solid ${C.creme};` : ""}'><a href='https://paysdomer.fr/jeux/chiffre.html?q=${n}&amp;c=${i}' style='display:block;padding:14px 4px;text-decoration:none;'><span style='${SANS}font-size:11px;font-weight:bold;letter-spacing:1px;color:${C.or};'>${"ABC"[i]}</span><br><span style='${SERIF}font-size:19px;color:${C.creme};'>${esc(c).replace(/ /g, "&nbsp;")}</span></a></td>`).join("")}</tr></table></td></tr>`;
    h += note("Touchez votre réponse : le résultat s'affiche tout de suite, avec sa source.");
    h += resultat();
  }

  const date = jourSem(iso(NOW)) + " " + NOW.getUTCFullYear();
  const pre0 = ess.length ? ess.slice(0, 2).join(" ").replace(/<[^>]+>/g, "") : "Votre semaine dans l'Audomarois.";
  return `<!DOCTYPE html>
<html lang="fr" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta http-equiv="X-UA-Compatible" content="IE=edge">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>Pays d'Omer — La lettre du vendredi</title>
<!--[if mso]>
<style>table,td,div,p,a,span{font-family:Georgia,'Times New Roman',serif !important;}</style>
<![endif]-->
<style>
  body{margin:0;padding:0;background:${C.fond};}
  a{color:${C.sarcelle};}
  @media (max-width:620px){
    .container{width:100% !important;}
    .px{padding-left:22px !important;padding-right:22px !important;}
    .wordmark{font-size:38px !important;}
    .geant{font-size:46px !important;}
    .cadran{font-size:21px !important;}
  }
</style>
</head>
<body style="margin:0;padding:0;background:${C.fond};">
<!--OBJET:${objet[0].toUpperCase() + objet.slice(1)}-->
<div style="display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:${C.fond};">${pre0}</div>
<!-- lettre fabriquée le ${NOW.toISOString()} -->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.fond};">
<tr><td align="center" style="padding:26px 12px;">
  <table role="presentation" class="container" width="600" cellpadding="0" cellspacing="0" style="width:600px;max-width:600px;background:${C.creme};border:1px solid #E2DCCB;">
    <tr><td style="background:${C.vert};padding:38px 24px 30px;text-align:center;">
      <div class="wordmark" style="${SERIF}font-size:46px;line-height:1;color:${C.creme};letter-spacing:.5px;">Pays d&rsquo;Omer</div>
      <div style="width:56px;height:3px;background:${C.or};margin:16px auto 14px;line-height:3px;font-size:0;">&nbsp;</div>
      <div style="${SANS}font-size:12px;letter-spacing:4px;color:${C.or};text-transform:uppercase;">La lettre du vendredi</div>
    </td></tr>
    <tr><td style="background:${C.nuit};padding:11px 24px;text-align:center;"><span style="${SANS}font-size:11.5px;letter-spacing:1.5px;color:#CBD6CF;text-transform:uppercase;">${date} &middot; trois minutes de lecture</span></td></tr>
${h}
    <tr><td class="px" style="padding:36px 40px 0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.blanc};border:1px solid ${C.filet};"><tr><td style="padding:18px 20px;">
      <div style="${SANS}font-size:11px;font-weight:bold;letter-spacing:2px;color:${C.or};text-transform:uppercase;">Comment cette lettre est faite</div>
      <p style="margin:8px 0 0;${SANS}font-size:13px;line-height:1.6;color:${C.gris};">Elle est assemblée automatiquement chaque vendredi à partir de sources publiques, citées sous chaque rubrique, sans réécriture par une intelligence artificielle. Elle est éditée par Thomas Valentin. Une erreur, une idée de rubrique&nbsp;? Répondez simplement à ce message.</p>
    </td></tr></table></td></tr>
    <!-- FOOTER -->
    <tr><td style="padding:28px 40px 34px;">
      <div style="border-top:1px solid #E2DCCB;padding-top:22px;text-align:center;">
        <div style="${SERIF}font-size:16px;color:${C.vert};">Pays d&rsquo;Omer</div>
        <div style="${SANS}font-size:11px;letter-spacing:2px;color:${C.clair};text-transform:uppercase;margin-top:4px;">La lettre de l&rsquo;Audomarois</div>
        <p style="margin:16px 0 0;${SANS}font-size:12px;line-height:1.6;color:${C.clair};">
          Vous recevez cette lettre car vous vous êtes inscrit sur
          <a href="https://paysdomer.fr" style="color:${C.gris};">paysdomer.fr</a>.<br>
          <a href="mailto:contact@paysdomer.fr?subject=D%C3%A9sinscription%20newsletter" style="color:${C.gris};text-decoration:underline;">Se désinscrire</a>
          &nbsp;&middot;&nbsp;
          <a href="https://paysdomer.fr/mentions-legales.html" style="color:${C.gris};text-decoration:underline;">Mentions légales</a>
        </p>
      </div>
    </td></tr>
  </table>
</td></tr>
</table>
</body>
</html>
`;
}

// ═══════════════════════ ASSEMBLAGE ═══════════════════════
let D;
if (DONNEES) D = JSON.parse(readFileSync(DONNEES, "utf8"));
else {
  D = {};
  for (const [nom, f] of [["agenda", agenda], ["immo", immo], ["palmares", () => palmares(D.immo?.an)], ["meteo", meteo], ["question", question], ["photo", photo], ["carburant", carburant], ["aa", aa], ["entreprises", entreprises], ["radar", radar], ["jeu", jeu]]) {
    try { D[nom] = await f(); } catch (e) { D[nom] = null; log(nom, `ÉCHEC, rubrique omise : ${e.message}`); }
  }
  writeFileSync("lettre/derniere.json", JSON.stringify({ fabrication: NOW.toISOString(), ...D }, null, 1));
  try {
    const hf = "lettre/historique.json", hist = existsSync(hf) ? JSON.parse(readFileSync(hf, "utf8")) : [];
    const ligne = { date: iso(NOW), aa_mm: D.aa?.mm ?? null }; for (const c of D.carburant?.items || []) ligne[c.nom] = c.prix;
    writeFileSync(hf, JSON.stringify([...hist.filter(x => x.date !== ligne.date), ligne], null, 1));
  } catch (e) { log("historique", e.message); }
  writeFileSync("lettre/journal.txt", `${NOW.toISOString()}\n${journal.join("\n")}\n`);
}
writeFileSync(SORTIE, page(D));
console.log(`Lettre écrite dans ${SORTIE} (${nRub} rubriques numérotées)`);
