// Pays d'Omer — vigilance crues du tronçon Aa (Vigicrues, tronçon AP5).
// Écrit data/aa-vigilance.json quand le niveau change. Sortie GitHub : alerte=oui si un e-mail doit partir.
// SIMULER=2 (branche de test seulement) force un niveau pour essayer la chaîne.
import { readFileSync, writeFileSync, existsSync, appendFileSync } from "node:fs";
const F = "data/aa-vigilance.json", LIB = { 1: "verte", 2: "jaune", 3: "orange", 4: "rouge" };
const ancien = existsSync(F) ? JSON.parse(readFileSync(F, "utf8")) : { niveau: 0 };
let niveau = Number(process.env.SIMULER) || 0, test = niveau || ancien.test === "oui" && ancien.niveau >= 2 ? "oui" : "non";
if (!niveau) {
  let g, err;
  for (let essai = 0; essai < 4 && !g; essai++) {
    try { const r = await fetch("https://www.vigicrues.gouv.fr/services/1/InfoVigiCru.geojson", { headers: { "user-agent": "paysdomer-bot (+https://paysdomer.fr)" }, signal: AbortSignal.timeout(60000) }); if (r.ok) g = await r.json(); else err = new Error("HTTP " + r.status); } catch (e) { err = e; }
    if (!g) await new Promise(ok => setTimeout(ok, 15000));
  }
  if (!g) { console.log("Vigicrues injoignable, rien de changé :", String(err)); process.exit(0); }
  niveau = g.features.find(x => x.properties?.CdEntCru === "AP5" && x.properties?.lbentcru === "Aa")?.properties?.NivInfViCr;
}
if (!LIB[niveau]) { console.log("Niveau illisible, rien de changé :", niveau); process.exit(0); }
console.log(`Aa : vigilance ${LIB[niveau]} (avant : ${LIB[ancien.niveau] || "inconnue"})`);
if (niveau === ancien.niveau) process.exit(0);
writeFileSync(F, JSON.stringify({ niveau, libelle: LIB[niveau], depuis: new Date().toISOString(), avant: ancien.niveau, test }, null, 1) + "\n");
writeFileSync("data/aa-vigilance.txt", `${niveau} ${test}\n`); // version courte lue par le scénario d'envoi
const alerte = niveau >= 2 || ancien.niveau >= 2 ? "oui" : "non";
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `change=oui\nalerte=${alerte}\ntest=${test}\n`);
