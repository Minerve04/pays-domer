// Pays d'Omer — blocs automatiques de la lettre du vendredi.
// Aucune IA : chaque bloc recopie une source ouverte. Un bloc en échec ou vide est omis.
// Usage : node lettre/_tools/blocs.mjs            -> réécrit newsletter-latest.html entre <!--BLOCS--> et <!--/BLOCS-->
//         node lettre/_tools/blocs.mjs --sonde    -> écrit en plus les réponses brutes dans lettre/_sonde/
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const SONDE = process.argv.includes("--sonde");
const E = encodeURIComponent;
const UA = { "user-agent": "paysdomer-bot (+https://paysdomer.fr)" };
const journal = [];
const log = (bloc, msg) => { journal.push(`${bloc} : ${msg}`); console.log(`[${bloc}] ${msg}`); };

const calendrier = JSON.parse(readFileSync("communes/communes.json", "utf8")).calendrier;
const norm = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
const COMMUNES = new Map(calendrier.map(c => [norm(c.nom), c.nom]));
const esc = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/'/g, "&#39;").replace(/"/g, "&quot;");
const euro = n => Math.round(n).toLocaleString("fr-FR").replace(/[  ]/g, "&nbsp;") + "&nbsp;€";
const jour = d => new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "Europe/Paris" });
const jourAn = d => new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" });
const LIEUX = new RegExp("\\b(" + [...COMMUNES.keys(), "AUDOMAROIS", "AUDOMAROISE", "AUDOMAROISES", "CAPSO", "SCRA", "USPSO"].join("|") + ")\\b");
const propre = s => /[a-zà-ÿ]/.test(s) ? s : String(s).toLowerCase().replace(/(^|[\s\-'’])([a-zà-ÿ])/g, (m, a, b) => a + b.toUpperCase()).replace(/\b(Rue|Avenue|Route|Place|Boulevard|Chemin|Du|De|Des|La|Le|Les|D|L)\b/g, (m, w, i) => i ? w.toLowerCase() : w);
const court = (s, n) => { s = String(s).trim(); if (s.length <= n) return s; const c = s.slice(0, n); return c.slice(0, c.lastIndexOf(" ")).replace(/[ ,;:]+$/, "") + "…"; };
const mediane = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const isoJours = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
function semaineISO(d = new Date()) {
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

// ——— Gabarits (mêmes codes que le bloc agenda) ———
const titre = t => `<tr><td class='px' style='padding:30px 40px 0;'><table role='presentation' width='100%' cellpadding='0' cellspacing='0'><tr><td style='border-top:2px solid #C2A05A;padding-top:10px;'><span style='font-family:Arial,Helvetica,sans-serif;font-size:13px;font-weight:bold;letter-spacing:2.5px;color:#12332B;text-transform:uppercase;'>${t}</span></td></tr></table></td></tr>`;
const lignes = items => `<tr><td class='px' style='padding:4px 40px 0;'><table role='presentation' width='100%' cellpadding='0' cellspacing='0'>${items.map((it, i) => `<tr><td style='padding:12px 0;${i < items.length - 1 ? "border-bottom:1px solid #E4DDCC;" : ""}'><div style='font-family:Georgia,serif;font-size:17px;line-height:1.35;color:#12332B;'>${it.t}</div>${it.m ? `<div style='font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#6B7A72;margin-top:2px;'>${it.m}</div>` : ""}</td></tr>`).join("")}</table></td></tr>`;
const note = t => `<tr><td class='px' style='padding:8px 40px 0;'><p style='margin:0;font-family:Arial,Helvetica,sans-serif;font-size:11.5px;line-height:1.5;color:#9AA69E;'>${t}</p></td></tr>`;
const lien = (u, t) => `<a href='${esc(u)}' style='color:#12332B;text-decoration:none;'>${t}</a>`;

// ——— 1. Revue de liens : titre, média, lien. Aucune réécriture. ———
const MEDIAS = /voix du nord|nord littoral|delta ?fm|ind[ée]pendant du pas|[ée]cho de la lys|avenir de l.artois|actu\.fr|ici|france ?3|france bleu|phare dunkerquois|gazette nord/i;
const EXCLUS = /tribunal|condamn|proc[èe]s|jug[ée]|prison|garde à vue|interpell|agress|viol|meurtr|homicide|poignard|coup de couteau|d[ée]c[èe]s|d[ée]c[ée]d|\bmort|tu[ée]e?s?\b|suicid|drogue|stup[ée]fiant|[ée]lection|municipales|l[ée]gislatives|candidat|d[ée]put[ée]|s[ée]nat|\bRN\b|\bLFI\b|\bLR\b|\bPS\b/i;
async function revue() {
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
      if (!t || !url || !MEDIAS.test(media) || EXCLUS.test(t) || !LIEUX.test(norm(t)) || !(Date.now() - date < 7 * 864e5)) continue;
      const cle = norm(t).split(" ").slice(0, 6).join(" ");
      if (vus.has(cle) || (parMedia[media] || 0) >= 3) continue;
      vus.add(cle); parMedia[media] = (parMedia[media] || 0) + 1; out.push({ t, url, media, date });
    }
  }
  out.sort((a, b) => b.date - a.date);
  const sel = out.slice(0, 7);
  log("revue", `${sel.length} liens retenus sur ${out.length}`);
  if (sel.length < 3) return "";
  return titre("Lu dans la presse locale") + lignes(sel.map(a => ({ t: lien(a.url, esc(a.t)), m: `${esc(a.media)} &middot; ${jour(a.date)}` })))
    + note("Titres et liens repris tels quels. Les articles appartiennent aux journaux cités : certains sont réservés à leurs abonnés.");
}

// ——— 2. Nouveaux commerces et entreprises : BODACC (annonces légales), sociétés uniquement. ———
async function entreprises() {
  const depuis = isoJours(10);
  const res = [];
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
    const act = court(String(etab?.activite || pers?.activite || "").split(/[.;]/)[0], 110);
    const item = { t: esc(nom), m: [esc(commune), esc(act)].filter(Boolean).join(" &middot; ") };
    if (/vente|cession/i.test(fam)) ventes.push(item);
    else if (/cr[ée]ation|immatriculation/i.test(fam)) crea.push(item);
  }
  log("entreprises", `${res.length} annonces lues, ${crea.length} créations, ${ventes.length} ventes de fonds depuis le ${depuis}`);
  let h = "";
  if (crea.length) h += titre("Créations d'entreprises et d'établissements") + lignes(crea.slice(0, 8));
  if (ventes.length) h += titre("Ventes et cessions de fonds") + lignes(ventes.slice(0, 5));
  if (h) h += note("Source : Bodacc, bulletin officiel des annonces civiles et commerciales, parutions des dix derniers jours. Sociétés uniquement.");
  return h;
}

// ——— 3. Ça s'est vendu : DVF (ventes enregistrées par l'État), la commune de la semaine. ———
function communeSemaine() {
  const lundi = new Date(); lundi.setUTCDate(lundi.getUTCDate() + 3); // le vendredi vise le mercredi suivant
  const iso = lundi.toISOString().slice(0, 10);
  return [...calendrier].filter(c => c.mercredi >= iso).sort((a, b) => a.mercredi.localeCompare(b.mercredi))[0] || calendrier[semaineISO() % calendrier.length];
}
function csv(t) {
  const L = t.trim().split(/\r?\n/), H = L[0].split(",");
  return L.slice(1).map(l => { const c = l.match(/("([^"]|"")*"|[^,]*)(,|$)/g).map(x => x.replace(/,$/, "").replace(/^"|"$/g, "")); return Object.fromEntries(H.map((h, i) => [h, c[i]])); });
}
async function ventesImmo() {
  const c = communeSemaine(); let rows = null, an = null;
  for (const a of [new Date().getFullYear(), new Date().getFullYear() - 1, new Date().getFullYear() - 2]) {
    try { const r = csv(await lire(`https://files.data.gouv.fr/geo-dvf/latest/csv/${a}/communes/62/${c.code}.csv`, `dvf-${a}`)); if (r.length && (!rows || a === an)) { rows = r; an = a; } if (rows && rows.length >= 40) break; if (rows && a < an) break; } catch (e) { log("dvf", `${a} : ${e.message}`); }
  }
  if (!rows) return "";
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
  const ma = stat("Maison"), ap = stat("Appartement");
  const dates = rows.map(r => r.date_mutation).filter(Boolean).sort(), fin = dates[dates.length - 1];
  log("dvf", `${c.nom} ${an} : ${ma.n} maisons, ${ap.n} appartements, jusqu'au ${fin}`);
  const items = [];
  if (ma.n >= 5) items.push({ t: `${ma.n} maisons vendues, prix médian ${euro(ma.prix)}`, m: `soit ${euro(ma.m2)} le m² (médiane)` });
  if (ap.n >= 5) items.push({ t: `${ap.n} appartements vendus, prix médian ${euro(ap.prix)}`, m: `soit ${euro(ap.m2)} le m² (médiane)` });
  if (!items.length) items.push({ t: `${ma.n + ap.n} ventes de logements enregistrées`, m: "Trop peu de ventes pour donner un prix médian fiable." });
  return titre(`Ça s'est vendu à ${esc(c.nom)}`) + lignes(items)
    + note(`Ventes de ${an} enregistrées jusqu'au ${jourAn(fin)}, dernières données publiées par l'État (Demandes de valeurs foncières). Calcul Pays d'Omer : ventes d'un seul logement, hors lots multiples.`);
}

// ——— 4. Votre commune a décidé : le Radar (pages officielles des mairies, de l'agglo et de la préfecture). ———
async function radar() {
  const t = await lire("https://docs.google.com/spreadsheets/d/1RcKWS5JGtvCP38wNi04vKKWwj0d_wz7N99AUcVR3iaM/gviz/tq?tqx=out:json&range=R2:R2&headers=0", "radar");
  if (SONDE) await lire("https://docs.google.com/spreadsheets/d/1RcKWS5JGtvCP38wNi04vKKWwj0d_wz7N99AUcVR3iaM/gviz/tq?tqx=out:json&range=Q1:T1&headers=0", "radar-ligne1").catch(() => {});
  const cell = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)).table.rows?.[0]?.c?.[0]?.v;
  if (!cell) { log("radar", "cellule vide, bloc omis"); return ""; }
  const d = JSON.parse(cell);
  const f = (a, meta) => (a || []).slice(0, 4).map(x => ({ t: x.u ? lien(x.u, esc(x.t)) : esc(x.t), m: meta(x).filter(Boolean).map(esc).join(" &middot; ") }));
  // garde-fou de dates : pas de « prochain conseil » déjà passé, pas de compte rendu de plus de quatre mois
  const auj = new Date().toISOString().slice(0, 10), vieux = isoJours(120);
  d.conseils = (d.conseils || []).filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x.d || "") && (/prochain/i.test(x.t) ? x.d >= auj : x.d >= vieux && x.d <= auj)).sort((a, b) => b.d.localeCompare(a.d));
  const cons = f(d.conseils, x => [x.c]), enq = f(d.enquetes, x => [x.c, x.p]);
  log("radar", `${cons.length} conseils, ${enq.length} enquêtes (veille du ${d.maj})`);
  let h = "";
  if (cons.length) h += titre("Votre commune a décidé") + lignes(cons);
  if (enq.length) h += titre("Enquêtes publiques en cours") + lignes(enq);
  if (h) h += note(`Relevé automatique des pages officielles${d.maj ? `, veille du ${esc(d.maj)}` : ""}. Tout le <a href='https://paysdomer.fr/radar.html' style='color:#6B7A72;'>Radar d'Omer</a>.`);
  return h;
}

// ——— 5. Carburant : prix déclarés par les stations (flux instantané de l'État). ———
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
    const ok = st.filter(s => +s[`${cle}_prix`] > 0 && Date.now() - new Date(s[`${cle}_maj`]) < 5 * 864e5).sort((a, b) => a[`${cle}_prix`] - b[`${cle}_prix`]);
    if (!ok.length) continue; const s = ok[0];
    items.push({ t: `${nom} : ${(+s[`${cle}_prix`]).toFixed(3).replace(".", ",")}&nbsp;€ le litre`, m: `${esc(propre(s.adresse))}, ${esc(COMMUNES.get(norm(s.ville)))} &middot; prix relevé le ${jour(s[`${cle}_maj`])}` });
  }
  log("carburant", `${st.length} stations dans l'agglo, ${items.length} carburants`);
  return items.length ? titre("Le carburant le moins cher de l'agglo") + lignes(items) + note("Source : prix-carburants.gouv.fr, prix déclarés par les stations. Ils peuvent avoir changé depuis le relevé.") : "";
}

// ——— 6. L'Aa : hauteur à Wizernes (Hub'Eau, mesures temps réel). ———
async function aa() {
  const u = d => `https://hubeau.eaufrance.fr/api/v2/hydrometrie/observations_tr?code_entite=E403571003&grandeur_hydro=H&date_debut_obs=${E(new Date(Date.now() - d * 864e5).toISOString())}&size=1&sort=asc&fields=date_obs,resultat_obs`;
  const dernier = (await lireJSON("https://hubeau.eaufrance.fr/api/v2/hydrometrie/observations_tr?code_entite=E403571003&grandeur_hydro=H&size=1&sort=desc&fields=date_obs,resultat_obs", "aa")).data?.[0];
  const avant = (await lireJSON(u(7), "aa-7j")).data?.[0];
  if (!dernier || Date.now() - new Date(dernier.date_obs) > 864e5) { log("aa", "pas de mesure récente"); return ""; }
  const m = (dernier.resultat_obs / 1000).toFixed(2).replace(".", ","), cm = avant ? Math.round((dernier.resultat_obs - avant.resultat_obs) / 10) : null;
  const tend = cm === null ? "" : cm === 0 ? "stable sur sept jours" : `${cm > 0 ? "+" : "−"}${Math.abs(cm)}&nbsp;cm en sept jours`;
  let vigi = "";
  try {
    const g = await lireJSON("https://www.vigicrues.gouv.fr/services/1/InfoVigiCru.geojson", "vigicrues");
    const niv = g.features.find(x => x.properties?.CdEntCru === "AP5" && x.properties?.lbentcru === "Aa")?.properties?.NivInfViCr;
    vigi = { 1: "verte (pas de vigilance particulière)", 2: "jaune", 3: "orange", 4: "rouge" }[niv] || "";
  } catch (e) { log("aa", `vigilance indisponible : ${e.message}`); }
  log("aa", `${m} m, ${tend}, vigilance ${vigi || "?"}`);
  return titre("L'Aa à Wizernes") + lignes([{ t: `${m}&nbsp;m à l'échelle de la station${tend ? `, ${tend}` : ""}`, m: `${vigi ? `Vigilance crues sur le tronçon Aa : ${vigi} &middot; ` : ""}Mesure du ${jour(dernier.date_obs)} &middot; ${lien("https://paysdomer.fr/aa_en_direct.html?utm_source=lettre", "<span style='text-decoration:underline;color:#6B7A72;'>L'Aa en direct, quatre stations</span>")}` }])
    + note(`Source : Hub'Eau, hydrométrie temps réel. Hauteur à l'échelle de la station, sans valeur d'alerte. ${vigi ? "Vigilance relevée sur Vigicrues à la fabrication de la lettre : elle peut avoir changé, vérifiez sur vigicrues.gouv.fr." : "La vigilance officielle est sur vigicrues.gouv.fr."}`);
}

// ——— 7. Le chiffre à deviner (réponse la semaine suivante). ———
function devinette() {
  const L = JSON.parse(readFileSync("lettre/devinettes.json", "utf8")).liste, n = semaineISO();
  const D = JSON.parse(readFileSync("lettre/devinettes.json", "utf8"));
  const q = L[n % L.length], hier = L[(n - 1 + L.length) % L.length];
  const items = [{ t: esc(q.q), m: q.choix.map((c, i) => `${"ABC"[i]}. ${esc(c)}`).join(" &nbsp;&middot;&nbsp; ") + " &nbsp;&middot;&nbsp; Réponse vendredi prochain." }];
  if (D.premiere_semaine !== `${new Date().getUTCFullYear()}-${n}`) items.push({ t: `La réponse de la semaine dernière : ${esc(hier.r)}`, m: `${esc(hier.q)} ${esc(hier.detail)} (${esc(hier.source)})` });
  return titre("Le chiffre à deviner") + lignes(items);
}

// ——— Sonde (branche de test seulement) : formats Vigicrues et cellule des alertes déchets ———
if (SONDE) {
  mkdirSync("lettre/_sonde", { recursive: true });
  for (const [nom, u] of [["vigi-info", "https://www.vigicrues.gouv.fr/services/1/InfoVigiCru.jsonld"], ["vigi-tron", "https://www.vigicrues.gouv.fr/services/v1.1/TronEntVigiCru.json"], ["vigi-geo", "https://www.vigicrues.gouv.fr/services/1/InfoVigiCru.geojson"], ["vigi-ap5", "https://www.vigicrues.gouv.fr/services/v1.1/TronEntVigiCru.json?CdEntVigiCru=AP5&TypEntVigiCru=8"]]) {
    try {
      const r = await fetch(u, { headers: UA, signal: AbortSignal.timeout(45000) }); const t = await r.text();
      let ex = `${r.status} ${u} (${t.length} car.)\n\nDÉBUT : ${t.slice(0, nom === "vigi-ap5" ? 6000 : 300)}\n`; if (nom !== "vigi-ap5") { writeFileSync(`lettre/_sonde/${nom}.txt`, ex); continue; }
      for (const m of [...t.matchAll(/Aa\b|Audomarois|Hem\b|Lys/g)].slice(0, 8)) ex += `\n… ${t.slice(Math.max(0, m.index - 500), m.index + 500)} …\n`;
      writeFileSync(`lettre/_sonde/${nom}.txt`, ex);
    } catch (e) { writeFileSync(`lettre/_sonde/${nom}.txt`, String(e)); }
  }
  await lire("https://docs.google.com/spreadsheets/d/1RcKWS5JGtvCP38wNi04vKKWwj0d_wz7N99AUcVR3iaM/gviz/tq?tqx=out:json&range=N1:N2&headers=0", "dechets").catch(() => {});
}

// ——— Assemblage ———
const blocs = [["revue", revue], ["entreprises", entreprises], ["dvf", ventesImmo], ["radar", radar], ["carburant", carburant], ["aa", aa], ["devinette", devinette]];
let html = "";
for (const [nom, f] of blocs) { try { html += await f(); } catch (e) { log(nom, `ÉCHEC, bloc omis : ${e.message}`); } }
html += note("Rubriques assemblées automatiquement à partir de sources publiques, sans réécriture.");

const F = "newsletter-latest.html", page = readFileSync(F, "utf8"), A = "<!--BLOCS-->", B = "<!--/BLOCS-->";
if (!page.includes(A) || !page.includes(B)) throw new Error("Repères <!--BLOCS--> absents du gabarit");
writeFileSync(F, page.slice(0, page.indexOf(A) + A.length) + `\n<!-- générés le ${new Date().toISOString()} -->\n` + html + "\n" + page.slice(page.indexOf(B)));
writeFileSync("lettre/journal.txt", `${new Date().toISOString()}\n${journal.join("\n")}\n`);

// gabarit : blocs placés après le bouton agenda
