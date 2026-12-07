// Pays d'Omer — « Votre commune en 5 chiffres »
// Usage : node commune.mjs <dossier du carrousel>
//   lit  <dossier>/figures.json  (chiffres INSEE de la commune et de l'agglomération, voir communes/communes.json § lisezmoi)
//   écrit <dossier>/slides.json   (7 slides pour render.mjs : cover, 5 chiffres, sources)
import fs from "node:fs";
import path from "node:path";

const dir = path.resolve(process.argv[2]);
const F = JSON.parse(fs.readFileSync(path.join(dir, "figures.json"), "utf8"));
const c = F.commune, a = F.agglo;

const n = (v) => Math.round(v).toLocaleString("fr-FR").replace(/ | /g, " ");
const p1 = (v) => v.toLocaleString("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).replace(/ | /g, " ");
const p0 = (v) => Math.round(v).toString();
const signe = (v) => (v > 0 ? "+" : v < 0 ? "−" : "") + p1(Math.abs(v));
const de = (nom) => /^[AEIOUYÉÈÊH]/i.test(nom) ? `d'${nom}` : `de ${nom}`;

// --- calculs ---
const perteAn = Math.round(c.population * Math.abs(c.variation_pct) / 100);
const densRatio = c.densite / a.densite;
const emploisParHab = c.emplois / c.population;
const emploisParHabAgglo = a.emplois / a.population;
const partPop = c.population / a.population * 100;
const partEmplois = c.emplois / a.emplois * 100;
const partEtab = c.etablissements / a.etablissements * 100;

// --- textes conditionnels ---
const txtPop = c.variation_pct < -0.05
  ? `${c.nom} perd environ ${n(perteAn)} habitants par an. **En ${c.millesime_etat_civil}, ${n(c.naissances)} naissances pour ${n(c.deces)} décès.**`
  : c.variation_pct > 0.05
    ? `${c.nom} gagne environ ${n(perteAn)} habitants par an. **En ${c.millesime_etat_civil}, ${n(c.naissances)} naissances pour ${n(c.deces)} décès.**`
    : `Une population stable depuis ${c.periode_variation.split("-")[0]}. **En ${c.millesime_etat_civil}, ${n(c.naissances)} naissances pour ${n(c.deces)} décès.**`;

const densTexte = densRatio >= 1.5
  ? `habitants au km², ${densRatio >= 1.85 && densRatio <= 2.15 ? "deux fois" : p1(densRatio).replace(",0", "") + " fois"} l'agglomération (${n(a.densite)})`
  : densRatio <= 0.67
    ? `habitants au km², contre ${n(a.densite)} dans l'agglomération`
    : `habitants au km² (agglomération : ${n(a.densite)})`;

const accrocheEmploi = emploisParHab >= 1
  ? `Plus d'emplois que d'habitants : ${p1(emploisParHab).replace(".", ",")} emploi par habitant, contre ${p1(emploisParHabAgglo)} dans l'agglomération.`
  : emploisParHab >= 0.5
    ? `${p0(emploisParHab * 100)} emplois pour 100 habitants, contre ${p0(emploisParHabAgglo * 100)} dans l'agglomération : un vrai pôle d'activité.`
    : emploisParHab >= 0.2
      ? `${p0(emploisParHab * 100)} emplois pour 100 habitants, contre ${p0(emploisParHabAgglo * 100)} dans l'agglomération.`
      : `${p0(emploisParHab * 100)} emplois pour 100 habitants : la plupart des actifs travaillent dans une autre commune.`;

const txtLogement = c.vacants_pct < a.vacants_pct - 0.5
  ? `Un parc occupé à l'année. **Moins de logements vides qu'ailleurs dans l'agglomération : ${p1(c.vacants_pct)} % contre ${p1(a.vacants_pct)} %.**`
  : c.vacants_pct > a.vacants_pct + 0.5
    ? `**Plus de logements vides que dans le reste de l'agglomération : ${p1(c.vacants_pct)} % contre ${p1(a.vacants_pct)} %.** ${p0(c.proprietaires_pct)} % des ménages sont propriétaires.`
    : `Une vacance dans la moyenne de l'agglomération (${p1(a.vacants_pct)} %). **${p0(c.proprietaires_pct)} % des ménages sont propriétaires de leur logement.**`;

const txtNiveau = c.pauvrete_pct != null
  ? `${c.pauvrete_pct >= 20 ? "Un habitant sur " + Math.round(100 / c.pauvrete_pct) + " vit" : p1(c.pauvrete_pct) + " % des habitants vivent"} sous le seuil de pauvreté, contre ${p1(a.pauvrete_pct)} % dans l'agglomération.`
  : `L'INSEE ne publie pas de taux de pauvreté pour les communes de cette taille.`;

const txtEtab = `${c.nom}, c'est ${p1(partPop)} % de la population de l'agglomération et ${p0(partEmplois)} % de ses emplois. **${partEmplois > partPop * 1.3 ? "Un pôle qui fait travailler bien au-delà de ses frontières." : partEmplois < partPop * 0.7 ? "Une commune où l'on habite plus qu'on ne travaille." : "Un poids économique à la mesure de sa population."}**`;

const srcRP = `Source : INSEE, recensement de la population ${c.millesime_rp}`;

const slides = [
  { type: "cover", numero: String(F.numero), serie: `Série · ${c.nom}`, kicker: "Votre commune en chiffres · chaque mercredi", titre: c.nom, sousTitre: "en 5 chiffres", titleSize: c.nom.length > 14 ? 96 : 128,
    teasers: [
      { n: n(c.population), l: `habitants en ${c.millesime_rp}` },
      { n: n(c.emplois), l: "emplois dans la commune" },
      { n: `${p1(c.vacants_pct)} %`, l: "de logements vides" } ] },
  { type: "kpi", fond: "papier", surtitre: "Les habitants", chiffre: n(c.population), unite: `habitants en ${c.millesime_rp}`,
    reperes: [ { n: `${signe(c.variation_pct)} %`, l: `par an entre ${c.periode_variation.replace("-", " et ")}` }, { n: n(c.densite), l: densTexte } ],
    texte: txtPop, source: `${srcRP} · état civil ${c.millesime_etat_civil}`, taille: n(c.population).length > 6 ? 220 : 300 },
  { type: "teal", surtitre: "L'emploi", chiffre: n(c.emplois), unite: "emplois dans la commune", accroche: accrocheEmploi,
    reperes: [ { n: `${p0(c.salarie_pct)} %`, l: "d'emplois salariés" }, { n: `${p1(c.chomage_pct)} %`, l: `de chômage des 15-64 ans, ${p1(a.chomage_pct)} % dans l'agglomération` } ],
    source: srcRP, taille: n(c.emplois).length > 6 ? 200 : 250 },
  { type: "stats", surtitre: "Le logement", chiffre: n(c.logements), unite: "logements",
    stats: [ { n: `${p0(c.residences_principales_pct)} %`, l: "de résidences principales" }, { n: `${p1(c.vacants_pct)} %`, l: "de logements vacants" }, { n: `${p0(c.proprietaires_pct)} %`, l: "de propriétaires" }, { n: n(c.menages), l: "ménages" } ],
    texte: txtLogement, source: srcRP },
  { type: "bars", surtitre: "Le niveau de vie", chiffre: n(c.niveau_vie_median), unite: "€ par an", sousUnite: `niveau de vie médian par personne, ${c.millesime_filosofi}`, taille: 200,
    barres: [ { l: c.nom.length > 12 ? "Commune" : c.nom, pct: Math.min(1, c.niveau_vie_median / Math.max(c.niveau_vie_median, a.niveau_vie_median)), v: `${n(c.niveau_vie_median)} €`, fort: true }, { l: "Agglo", pct: Math.min(1, a.niveau_vie_median / Math.max(c.niveau_vie_median, a.niveau_vie_median)), v: `${n(a.niveau_vie_median)} €` } ],
    texte: txtNiveau, source: `Source : INSEE-DGFiP, Filosofi ${c.millesime_filosofi}` },
  { type: "cards", surtitre: "Les entreprises",
    cartes: [ { kicker: c.nom, chiffre: n(c.etablissements), unite: `établissements fin ${c.millesime_sirene}`, n2: `${p0(partEtab)} %`, l2: "des établissements\nde l'agglomération" },
              { kicker: "Pays de Saint-Omer", chiffre: n(a.etablissements), unite: `établissements fin ${c.millesime_sirene}`, n2: "53", l2: "communes,\n" + n(a.population) + " habitants" } ],
    texte: txtEtab, source: `Source : INSEE, répertoire Sirene fin ${c.millesime_sirene} · recensement ${c.millesime_rp}` },
  { type: "sources", titre: "Chaque chiffre\na une source.",
    sources: [
      { n: "02", t: `INSEE, recensement de la population ${c.millesime_rp} (populations légales, évolution ${c.periode_variation}) · état civil ${c.millesime_etat_civil}` },
      { n: "03", t: `INSEE, recensement ${c.millesime_rp} : emploi au lieu de travail, activité et chômage des 15-64 ans` },
      { n: "04", t: `INSEE, recensement ${c.millesime_rp} : logements, résidences principales, vacance, statut d'occupation` },
      { n: "05", t: `INSEE-DGFiP, Fichier localisé social et fiscal (Filosofi) ${c.millesime_filosofi}` },
      { n: "06", t: `INSEE, répertoire Sirene, établissements actifs fin ${c.millesime_sirene} · insee.fr, comparateur de territoires, commune ${c.code}` } ],
    prochainLabel: "Mercredi prochain", prochain: F.prochain || "" } ];

fs.writeFileSync(path.join(dir, "slides.json"), JSON.stringify({ rubrique: "Votre commune en 5 chiffres", slides }, null, 1) + "\n");
console.log("ok", path.join(dir, "slides.json"), slides.length, "slides");
