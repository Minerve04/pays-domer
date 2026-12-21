// Pays d'Omer — visuel des posts d'actualité (1080x1350), rendu par GitHub Actions.
// Entrée : un ou plusieurs fichiers actu/rendu/*.txt déposés par le scénario Make 8237576.
//   creneau: matin | midi | soir
//   categorie: essentiel | alerte | travaux | commerce | economie | vie-locale | sport | sortir | nature
//   date: lundi 23 novembre
//   titre: titre court du post
//   chapo: une phrase de résumé
//   ---
//   <texte complet du post>
// Sortie : le JPEG de même nom à côté du .txt.
// Usage : node carrousel/_tools/render-actu.mjs actu/rendu/2026-11-23-matin-073012.txt [...]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const here = path.dirname(fileURLToPath(import.meta.url));
const fonts = path.join(here, "node_modules", "@fontsource");

// Charte 2026-12 (site, lettre et posts) : vert, or, crème, sarcelle.
const C = { ink: "#12332B", nuit: "#0E2822", paper: "#F7F2E8", teal: "#2F6E78", brick: "#C2A05A", ochre: "#C2A05A", mist: "#CBD6CF", grey: "#5A6862", rule: "#E4DDCC", tealLight: "#F2D9A0", ligne: "#2E5247" };
const SERIF = "font-family:'Fraunces',Georgia,serif;";
const SANS = "font-family:'Public Sans',system-ui,sans-serif;";
const esc = (s = "") => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const nb = (s) => esc(s).replace(/ ([?!:;»])/g, " $1").replace(/« /g, "« ");
const dataFont = (p) => `url('data:font/woff2;base64,${fs.readFileSync(p).toString("base64")}') format('woff2')`;
const fontCss = [
  ...[400, 500].map((w) => `@font-face{font-family:'Fraunces';font-weight:${w};font-style:normal;src:${dataFont(`${fonts}/fraunces/files/fraunces-latin-${w}-normal.woff2`)}}`),
  `@font-face{font-family:'Fraunces';font-weight:400;font-style:italic;src:${dataFont(`${fonts}/fraunces/files/fraunces-latin-400-italic.woff2`)}}`,
  ...[400, 600, 700].map((w) => `@font-face{font-family:'Public Sans';font-weight:${w};src:${dataFont(`${fonts}/public-sans/files/public-sans-latin-${w}-normal.woff2`)}}`),
].join("");

const THEMES = {
  teal: { bg: C.teal, kicker: C.ochre, title: C.paper, head: C.tealLight, ring: "rgba(247,248,246,.4)" },
  ink: { bg: C.ink, kicker: C.ochre, title: C.paper, head: C.mist, ring: "rgba(247,248,246,.28)" },
  brick: { bg: C.brick, kicker: C.ink, title: C.ink, head: "rgba(18,51,43,.78)", ring: "rgba(18,51,43,.3)" },
  ochre: { bg: C.ochre, kicker: C.ink, title: C.ink, head: "rgba(18,51,43,.78)", ring: "rgba(18,51,43,.3)" },
};
const THEME_OF = { alerte: "brick", travaux: "ochre", commerce: "teal", economie: "ink", "vie-locale": "teal", sport: "brick", sortir: "ochre", nature: "teal", essentiel: "ink" };

function parse(txt) {
  const i = txt.indexOf("\n---\n");
  const head = i >= 0 ? txt.slice(0, i) : "";
  const post = (i >= 0 ? txt.slice(i + 5) : txt).replace(/\r/g, "");
  const meta = {};
  for (const l of head.split("\n")) {
    const m = l.match(/^(\w+):\s?(.*)$/);
    if (m) meta[m[1]] = m[2].trim();
  }
  return { meta, post };
}

const head = (t, droite) => `<div style="display:flex;justify-content:space-between;align-items:center;font-size:20px;font-weight:700;letter-spacing:.18em;text-transform:uppercase;color:${t.head}"><div>Pays d'Omer</div><div>${esc(droite)}</div></div>`;
const rings = (t) => ``; const _anciensCercles = (t) => `<div style="position:absolute;right:-190px;top:-190px;width:520px;height:520px;border-radius:50%;border:1.5px solid ${t.ring}"></div><div style="position:absolute;right:-90px;top:-90px;width:320px;height:320px;border-radius:50%;border:1.5px solid ${t.ring}"></div>`;
const footer = (droite) => `<div style="flex:0 0 auto;display:flex;flex-direction:column;gap:20px"><div style="display:flex;flex-direction:column;gap:5px"><div style="height:3px;background:${C.ink}"></div><div style="height:1px;background:${C.teal}"></div></div><div style="display:flex;justify-content:space-between;align-items:baseline"><div style="display:flex;align-items:baseline;gap:14px"><div style="${SERIF}font-weight:500;font-size:32px;letter-spacing:-.01em">Pays d'Omer</div><div style="font-size:15px;font-weight:600;letter-spacing:.18em;text-transform:uppercase;color:${C.grey}">L'Audomarois, vérifié</div></div><div style="${SERIF}font-weight:500;font-size:26px">${esc(droite)}</div></div></div>`;

// L'essentiel du matin : en-tête court, puis les infos numérotées.
function essentiel(meta, post) {
  const t = THEMES.ink;
  const items = post.split("\n").map((l) => l.match(/^\s*(\d+)\.\s+(.+)$/)).filter(Boolean).slice(0, 6).map((m) => {
    let s = m[2].trim();
    let src = "";
    const p = s.match(/\s*\(([^()]{2,90})\)\.?\s*$/);
    if (p) { src = p[1]; s = s.slice(0, p.index).trim(); }
    let commune = "";
    const d = s.match(/^([^—–]{2,40}?)\s+[—–]\s+(.+)$/);
    if (d) { commune = d[1].trim(); s = d[2].trim(); }
    return { commune, fait: s.replace(/\.$/, "") + ".", src };
  });
  const lis = items.map((it, k) => `<div class="it" style="display:flex;gap:26px;padding:0 0 22px;${k < items.length - 1 ? `border-bottom:1px solid ${C.rule};margin-bottom:22px;` : ""}">
<div style="${SERIF}font-weight:400;font-size:46px;line-height:1;color:${k === 0 ? C.brick : C.teal};min-width:44px">${k + 1}</div>
<div style="display:flex;flex-direction:column;gap:8px;flex:1"><div style="font-size:17px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:${C.teal}">${esc(it.commune)}${it.src ? `<span style="font-weight:600;letter-spacing:.04em;text-transform:none;color:${C.grey}"> · ${esc(it.src)}</span>` : ""}</div>
<div class="f" style="${SERIF}font-weight:500;font-size:var(--fs);line-height:1.18;letter-spacing:-.01em;color:${C.ink};text-wrap:pretty">${nb(it.fait)}</div></div></div>`).join("");
  return `<div style="width:1080px;height:1350px;box-sizing:border-box;display:flex;flex-direction:column;background:${C.paper};color:${C.ink};${SANS}overflow:hidden">
<div style="flex:0 0 auto;box-sizing:border-box;padding:56px 80px 46px;background:${t.bg};position:relative;overflow:hidden;display:flex;flex-direction:column;gap:34px">${head(t, "L'actu de l'Audomarois")}
<div style="display:flex;flex-direction:column;gap:14px"><div style="font-size:21px;font-weight:700;letter-spacing:.22em;text-transform:uppercase;color:${t.kicker}">${esc(meta.date || "")}</div>
<h1 style="margin:0;${SERIF}font-weight:500;font-size:92px;line-height:.95;letter-spacing:-.03em;color:${t.title}">L'essentiel <span style="font-weight:400;font-style:italic">du matin</span></h1></div>${rings(t)}</div>
<div id="corps" style="flex:1 1 auto;min-height:0;box-sizing:border-box;padding:44px 80px 0;display:flex;flex-direction:column;justify-content:flex-start;overflow:hidden">${lis}</div>
<div style="flex:0 0 auto;padding:24px 80px 52px">${footer("paysdomer.fr")}</div></div>`;
}

// Midi et soir avec photo (maquette du 21 déc. 2026) : photo en haut, étiquettes, titre, chapo, source.
function unePhoto(meta, post) {
  const kicker = (post.split("\n").find((l) => l.trim()) || "").trim();
  const source = meta.source || ((post.match(/^Source\s*:\s*(.+)$/m) || [])[1] || "").trim();
  const puce = (txt, fond, coul) => `<span style="background:${fond};color:${coul};font-size:22px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;padding:12px 20px">${esc(txt)}</span>`;
  return `<div style="width:1080px;height:1350px;box-sizing:border-box;display:flex;flex-direction:column;background:${C.ink};color:${C.paper};${SANS}overflow:hidden">
<div style="flex:0 0 600px;position:relative;overflow:hidden">${img(meta.photo)}<div style="position:absolute;left:0;right:0;bottom:0;height:280px;background:linear-gradient(${C.ink}00,${C.ink})"></div>
<div style="position:absolute;left:64px;top:56px;display:flex;gap:12px;flex-wrap:wrap;max-width:950px">${puce("L'actu du jour", C.ochre, C.ink)}${kicker ? puce(kicker, "rgba(14,40,34,.85)", C.paper) : ""}</div></div>
<div id="corps" style="flex:1 1 auto;min-height:0;overflow:hidden;box-sizing:border-box;padding:0 64px;margin-top:-34px;position:relative;display:flex;flex-direction:column;gap:26px">
<h1 class="f" style="margin:0;${SERIF}font-weight:400;font-size:var(--fs);line-height:1.04;letter-spacing:-.02em;color:${C.paper};text-wrap:balance">${nb(meta.titre || "")}</h1>
<div style="font-size:30px;line-height:1.45;color:${C.mist}">${nb(meta.chapo || "")}</div></div>
<div style="flex:0 0 auto;display:flex;justify-content:space-between;align-items:flex-end;gap:30px;padding:28px 64px 46px;border-top:1px solid ${C.ligne};margin-top:24px">
<div style="display:flex;align-items:baseline;gap:16px;flex:0 0 auto"><span style="${SERIF}font-size:40px">Pays d'Omer</span><span style="font-size:17px;font-weight:700;letter-spacing:.18em;text-transform:uppercase;color:${C.ochre}">L'Audomarois, vérifié</span></div>
<div style="text-align:right;display:flex;flex-direction:column;gap:6px;min-width:0">${source ? `<span style="font-size:20px;color:${C.mist}">Source : ${esc(source)}</span>` : ""}${meta.credit ? `<span style="font-size:14px;color:#9AB0A7">${esc(meta.credit)}</span>` : ""}</div></div></div>`;
}

// Midi et soir sans photo : rubrique, titre, chapo.
function une(meta, post) {
  if (meta.photo) return unePhoto(meta, post);
  const t = THEMES[THEME_OF[meta.categorie] || "teal"];
  const kicker = (post.split("\n").find((l) => l.trim()) || "").trim();
  return `<div style="width:1080px;height:1350px;box-sizing:border-box;display:flex;flex-direction:column;background:${C.paper};color:${C.ink};${SANS}overflow:hidden">
<div style="flex:0 0 860px;box-sizing:border-box;padding:70px 80px 70px;background:${t.bg};display:flex;flex-direction:column;justify-content:space-between;position:relative;overflow:hidden">${head(t, meta.date || "L'actu de l'Audomarois")}
<div id="corps" style="flex:1 1 auto;display:flex;flex-direction:column;justify-content:flex-start;gap:26px;min-height:0;overflow:hidden;padding-top:40px"><div style="margin-top:auto;font-size:23px;font-weight:700;letter-spacing:.2em;text-transform:uppercase;color:${t.kicker}">${esc(kicker)}</div>
<h1 class="f" style="margin:0;${SERIF}font-weight:500;font-size:var(--fs);line-height:1.02;letter-spacing:-.025em;color:${t.title};text-wrap:balance">${nb(meta.titre || "")}</h1></div>${rings(t)}</div>
<div style="flex:1 1 auto;box-sizing:border-box;padding:52px 80px 52px;display:flex;flex-direction:column;justify-content:space-between"><div style="${SERIF}font-weight:400;font-size:34px;line-height:1.25;color:${C.ink}">${nb(meta.chapo || "")}</div>${footer("paysdomer.fr")}</div></div>`;
}


// ---- Formats « jeu & nostalgie » (scénario Make du week-end) ----
// Champs : format: devinez | reponse ; nom ; commune ; indice ; photo (URL) ; credit ; ancienne (URL, facultatif) ; credit_ancienne ; video: oui
const img = (u, extra = "") => `<div style="position:absolute;inset:0;background:#222 url('${esc(u)}') center/cover no-repeat;${extra}"></div>`;
const bandeau = (t, txt) => `<div style="position:absolute;left:0;right:0;top:0;padding:56px 70px 44px;background:linear-gradient(${C.ink}F2,${C.ink}CC 70%,${C.ink}00);color:${C.paper}">${t}${txt}</div>`;
function devinez(meta) {
  return `<div id="corps" style="width:1080px;height:1350px;position:relative;overflow:hidden;${SANS}">${img(meta.photo)}
${bandeau(head(THEMES.ink, "Le jeu du samedi"), `<h1 style="margin:34px 0 0;${SERIF}font-weight:500;font-size:104px;line-height:.95;letter-spacing:-.03em">Devinez <span style="font-weight:400;font-style:italic">où c'est</span>&nbsp;?</h1>`)}
<div style="position:absolute;left:0;right:0;bottom:0;padding:120px 70px 46px;background:linear-gradient(${C.ink}00,${C.ink}D9 45%,${C.ink}F2);color:${C.paper}">
<div style="font-size:22px;font-weight:700;letter-spacing:.2em;text-transform:uppercase;color:${C.ochre}">Indice</div>
<div style="${SERIF}font-weight:400;font-size:44px;line-height:1.15;margin:10px 0 28px">${nb(meta.indice || "C'est dans l'Audomarois.")}</div>
<div style="display:flex;justify-content:space-between;align-items:baseline;font-size:19px;font-weight:600;letter-spacing:.1em;text-transform:uppercase;color:${C.mist}"><div>Réponse demain · paysdomer.fr</div><div style="text-transform:none;letter-spacing:0;font-weight:400;font-size:15px">${esc(meta.credit || "")}</div></div></div></div>`;
}
function etiquette(txt, couleur) { return `<div style="position:absolute;left:40px;top:34px;padding:10px 18px;background:${couleur};color:${C.ink};font-size:20px;font-weight:700;letter-spacing:.2em;text-transform:uppercase">${esc(txt)}</div>`; }
function credit(txt) { return `<div style="position:absolute;right:16px;bottom:10px;font-size:14px;color:#fff;text-shadow:0 1px 3px #000">${esc(txt || "")}</div>`; }
function reponse(meta, W = 1080, H = 1350) {
  const haut = 300;
  const titre = `<div id="corps" style="height:${haut}px;box-sizing:border-box;padding:50px 70px 0;background:${C.ink};color:${C.paper};position:relative;overflow:hidden">${head(THEMES.ink, "La réponse")}
<div style="margin-top:26px;font-size:21px;font-weight:700;letter-spacing:.2em;text-transform:uppercase;color:${C.ochre}">${esc(meta.commune || "")}</div>
<h1 class="f" style="margin:8px 0 0;${SERIF}font-weight:500;font-size:var(--fs);line-height:1;letter-spacing:-.02em">${nb(meta.nom || "")}</h1>${rings(THEMES.ink)}</div>`;
  const reste = H - haut;
  const corps = meta.ancienne
    ? `<div style="position:relative;height:${reste / 2}px">${img(meta.ancienne)}${etiquette("Autrefois", C.ochre)}${credit(meta.credit_ancienne)}</div><div style="height:6px;background:${C.paper}"></div><div style="position:relative;height:${reste / 2 - 6}px">${img(meta.photo)}${etiquette("Aujourd'hui", C.tealLight)}${credit(meta.credit)}</div>`
    : `<div style="position:relative;height:${reste}px">${img(meta.photo)}${credit(meta.credit)}</div>`;
  return `<div style="width:${W}px;height:${H}px;overflow:hidden;background:${C.paper};${SANS}">${titre}${corps}</div>`;
}
// Visages d'Omer : portrait (photo envoyée par la personne) + bandeau nom, activité, commune.
function portrait(meta) {
  return `<div id="corps" style="width:1080px;height:1350px;position:relative;overflow:hidden;${SANS}">${img(meta.photo)}
<div style="position:absolute;left:0;right:0;top:0;padding:50px 70px 90px;background:linear-gradient(${C.ink}D9,${C.ink}00)">${head(THEMES.ink, "Visages d'Omer")}</div>
<div style="position:absolute;left:0;right:0;bottom:0;padding:140px 70px 50px;background:linear-gradient(${C.ink}00,${C.ink}E6 40%,${C.ink}F7);color:${C.paper}">
<div style="font-size:22px;font-weight:700;letter-spacing:.2em;text-transform:uppercase;color:${C.ochre}">${esc(meta.commune || "")}</div>
<h1 style="margin:10px 0 8px;${SERIF}font-weight:500;font-size:84px;line-height:1;letter-spacing:-.02em">${nb(meta.nom || "")}</h1>
<div style="${SERIF}font-weight:400;font-style:italic;font-size:38px;line-height:1.2;color:${C.tealLight}">${nb(meta.activite || "")}</div></div></div>`;
}
// Vidéo verticale 1080x1920 (Reel) : carton titre, autrefois, aujourd'hui, carton de fin.
async function video(page, meta, out) {
  const { execFileSync } = await import("node:child_process");
  const dir = out.replace(/\.mp4$/, "-frames");
  fs.mkdirSync(dir, { recursive: true });
  await page.setViewportSize({ width: 1080, height: 1920 });
  const carton = (h1, sous) => `<div style="width:1080px;height:1920px;box-sizing:border-box;padding:0 90px;display:flex;flex-direction:column;justify-content:center;gap:40px;background:${C.ink};color:${C.paper};${SANS}position:relative;overflow:hidden">${rings(THEMES.ink)}<div style="font-size:26px;font-weight:700;letter-spacing:.22em;text-transform:uppercase;color:${C.ochre}">${esc(sous)}</div><h1 style="margin:0;${SERIF}font-weight:500;font-size:110px;line-height:1;letter-spacing:-.03em">${h1}</h1><div style="font-size:24px;font-weight:700;letter-spacing:.18em;text-transform:uppercase;color:${C.mist}">Pays d'Omer · La lettre de l'Audomarois</div></div>`;
  const plein = (u, lab, cr, col) => `<div style="width:1080px;height:1920px;position:relative;overflow:hidden">${img(u)}<div style="position:absolute;left:60px;top:120px;padding:14px 26px;background:${col};color:${C.ink};font:700 34px 'Public Sans',sans-serif;letter-spacing:.2em;text-transform:uppercase">${esc(lab)}</div><div style="position:absolute;right:24px;bottom:24px;font:400 20px 'Public Sans',sans-serif;color:#fff;text-shadow:0 1px 3px #000">${esc(cr || "")}</div></div>`;
  const vues = [carton(nb(meta.nom || ""), meta.commune || "Audomarois")];
  if (meta.ancienne) vues.push(plein(meta.ancienne, "Autrefois", meta.credit_ancienne, C.ochre));
  vues.push(plein(meta.photo, "Aujourd'hui", meta.credit, C.tealLight));
  vues.push(carton(`Vous <span style="font-weight:400;font-style:italic">reconnaissez</span>&nbsp;?`, "Suivez Pays d'Omer"));
  const pngs = [];
  for (let k = 0; k < vues.length; k++) {
    await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>${fontCss} html,body{margin:0}</style></head><body>${vues[k]}</body></html>`, { waitUntil: "networkidle" });
    await page.evaluate(() => document.fonts.ready);
    const f = `${dir}/v${k}.png`; await page.screenshot({ path: f, clip: { x: 0, y: 0, width: 1080, height: 1920 } }); pngs.push(f);
  }
  const d = 3.5, x = 0.8, fps = 30, args = ["-y"];
  pngs.forEach((f) => args.push("-i", f));
  let filt = pngs.map((_, k) => `[${k}:v]scale=1188:2112,zoompan=z='min(1+0.0009*on,1.1)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${Math.round(d * fps)}:s=1080x1920:fps=${fps},setsar=1,format=yuv420p[s${k}]`).join(";");
  let prev = "s0";
  for (let k = 1; k < pngs.length; k++) { filt += `;[${prev}][s${k}]xfade=transition=fade:duration=${x}:offset=${(k * (d - x)).toFixed(2)}[x${k}]`; prev = `x${k}`; }
  args.push("-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo");
  args.push("-filter_complex", filt, "-map", `[${prev}]`, "-map", `${pngs.length}:a`, "-shortest", "-r", String(fps), "-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-maxrate", "4M", "-bufsize", "8M", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", out);
  execFileSync("ffmpeg", args, { stdio: "inherit" });
  fs.rmSync(dir, { recursive: true, force: true });
  try { execFileSync("git", ["add", out]); } catch (e) { console.log("git add", e.message); }
  await page.setViewportSize({ width: 1080, height: 1350 });
  console.log("ok", out);
}

const files = process.argv.slice(2).filter((f) => f.endsWith(".txt"));
if (!files.length) { console.log("Aucun fichier .txt"); process.exit(0); }
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const page = await browser.newPage({ viewport: { width: 1080, height: 1350 } });
for (const f of files) {
  const { meta, post } = parse(fs.readFileSync(f, "utf8"));
  const matin = meta.creneau === "matin" || meta.categorie === "essentiel";
  const body = meta.format === "devinez" ? devinez(meta) : meta.format === "reponse" ? reponse(meta) : meta.format === "portrait" ? portrait(meta) : matin ? essentiel(meta, post) : une(meta, post);
  await page.setContent(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><style>${fontCss} html,body{margin:0;padding:0;background:#fff}</style></head><body>${body}</body></html>`, { waitUntil: meta.format || meta.photo ? "networkidle" : "load" });
  await page.evaluate(() => document.fonts.ready);
  // Taille de texte la plus grande qui tient dans le cadre.
  const tailles = meta.format === "reponse" ? [84, 74, 64, 56, 48, 42] : matin ? [38, 36, 34, 32, 30, 28, 26, 24] : meta.photo ? [96, 88, 80, 74, 68, 62, 56, 50] : [120, 108, 98, 90, 82, 74, 66, 58];
  for (const fs_ of tailles) {
    const deborde = await page.evaluate((v) => {
      document.querySelectorAll(".f").forEach((e) => e.style.setProperty("--fs", v + "px"));
      const c = document.getElementById("corps");
      return c.scrollHeight > c.clientHeight + 12;
    }, fs_);
    if (!deborde) break;
  }
  await page.waitForTimeout(100);
  const out = f.replace(/\.txt$/, ".jpg");
  await page.screenshot({ path: out, type: "jpeg", quality: 88, clip: { x: 0, y: 0, width: 1080, height: 1350 } });
  console.log("ok", out);
  if (meta.video === "oui") { try { await video(page, meta, f.replace(/\.txt$/, ".mp4")); } catch (e) { console.log("vidéo impossible :", e.message); } }
}
await browser.close();
