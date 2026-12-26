// Étude d'un site : captures desktop et mobile, textes, palette, police, logo.
// Tout est écrit dans le dossier du film ; les chemins rendus sont relatifs à ce dossier. Le parcours est commun avec
// l'étude par Browser Run (lot W5, src/etude/etude-commune.ts) ; ici, Playwright local, disque et ffmpeg.
import { langueDuTexte } from "../langue/langue";
import type { Article } from "./article";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import type { DA } from "../film/schema";
import { versHex, type CharteEtude, type Palette } from "./couleurs";
import { etudierAvec, policeAvec, type OutilsEtude } from "./etude-commune";
import { UA } from "./releve";
import { programme, RACINE } from "../chemins";
import { lancerChromium } from "./navigateur";

export type Etude = {
  url: string;
  date: string;
  langue: string;
  titre: string;
  description: string;
  h1: string;
  h2: string[];
  paragraphes: string[];
  boutons: string[];
  texteSource: string;
  article?: Article | null; // article collé ou PDF (lot C4), projet sans site seulement
  palette: Palette;
  police: DA["police"];
  policeSource: "site" | "google" | "repli";
  logo: string | null;
  logoFond: string | null;
  captures: { desktop: string; mobile: string } | null;
  images: { image: string; alt: string }[];
  sections: { titre: string; image: string }[];
  citations: { texte: string; auteur: string }[];
  // Charte enrichie (lot 0.3) et thème sombre déclaré par le site ; absents des études plus anciennes.
  charte?: CharteEtude;
  sombre?: { fond?: string; texte?: string; accent?: string } | null;
  ton?: string; // ton des textes, choisi avec la charte d'un projet sans site (lot 2.3)
  charteSujet?: boolean; // vrai : la charte vient du sujet, pas des valeurs par défaut
  exemple?: ExempleEtude; // page exemple étudiée à part (`--exemple`), rangée dans exemple/
};

// Résumé d'une page exemple : ses textes et ses captures, chemins depuis le dossier du film.
export type ExempleEtude = Pick<Etude, "url" | "titre" | "description" | "h1" | "h2" | "paragraphes" | "texteSource"> & {
  captures: { desktop: string; mobile: string };
};

// Lecture d'une adresse de la page (police, logo, image) ; file: pour les sites de test.
async function lire(url: string): Promise<Uint8Array> {
  if (url.startsWith("file:")) return readFileSync(fileURLToPath(url));
  // Borné (vu le 9/12 : une image de chateaudelahuberdiere.com bloquait l'étude plus de 10 minutes).
  const r = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Error(`${r.status} sur ${url}`);
  return new Uint8Array(await r.arrayBuffer());
}

const figtree = () => readFileSync(join(RACINE, "polices/figtree/figtree-variable.woff2"));

// Outils de l'étude sur le disque : fichiers dans le dossier du film, découpe et mesures par ffmpeg.
function outilsDisque(dossier: string): OutilsEtude {
  return {
    lire,
    async ecrire(chemin, octets) { mkdirSync(dirname(join(dossier, chemin)), { recursive: true }); writeFileSync(join(dossier, chemin), octets); },
    async decouper(capture, zone) {
      const sortie = join(dossier, `captures/.bande-${process.pid}-${Date.now()}.png`);
      try {
        const crop = Bun.spawnSync([programme("ffmpeg"), "-v", "error", "-y", "-i", join(dossier, capture.chemin), "-vf", `crop=1440:${zone.h}:0:${zone.y}`, sortie]);
        return crop.exitCode === 0 ? readFileSync(sortie) : null;
      } finally { rmSync(sortie, { force: true }); }
    },
    async mesurer(octets, nom) {
      const temp = join(dossier, `.mesure-${process.pid}-${Date.now()}${extname(nom)}`);
      writeFileSync(temp, octets);
      try { return { cote: plusGrandCote(temp), couleur: couleurMoyenne(temp) }; } finally { rmSync(temp, { force: true }); }
    },
    policeRepli: async () => figtree(),
    journal: (l) => console.log(l),
  };
}

export async function telechargerPolice(famille: string, faces: { poids: string; url: string }[], dossier: string) {
  mkdirSync(join(dossier, "polices"), { recursive: true });
  return policeAvec(famille, faces, outilsDisque(dossier));
}

// Couleur moyenne des pixels opaques d'un logo matriciel (ffmpeg en RGBA 24 x 24). null pour un SVG ou en cas d'échec.
function couleurMoyenne(fichier: string): string | null {
  if (fichier.endsWith(".svg")) return null;
  const r = Bun.spawnSync([programme("ffmpeg"), "-v", "error", "-i", fichier, "-vf", "scale=24:24", "-f", "rawvideo", "-pix_fmt", "rgba", "-"]);
  const px = r.stdout;
  if (r.exitCode !== 0 || px.length < 4) return null;
  let [rr, gg, bb, n] = [0, 0, 0, 0];
  for (let i = 0; i + 3 < px.length; i += 4) if (px[i + 3] > 128) { rr += px[i]; gg += px[i + 1]; bb += px[i + 2]; n++; }
  return n ? versHex(`rgb(${Math.round(rr / n)}, ${Math.round(gg / n)}, ${Math.round(bb / n)})`) : null;
}

function plusGrandCote(fichier: string): number {
  const r = Bun.spawnSync([programme("ffprobe"), "-v", "error", "-show_entries", "stream=width,height", "-of", "csv=p=0", fichier]);
  const [l, h] = r.stdout.toString().trim().split("\n")[0].split(",").map(Number);
  return Math.max(l || 0, h || 0);
}

// Projet sans site : une étude minimale (palette neutre, police de repli), les images apportées dans images/.
export function etudeSansSite(dossier: string, titre: string, brief: string, nouvelArticle: Article | null = null): Etude {
  mkdirSync(join(dossier, "polices"), { recursive: true });
  mkdirSync(join(dossier, "images"), { recursive: true });
  copyFileSync(join(RACINE, "polices/figtree/figtree-variable.woff2"), join(dossier, "polices/figtree-variable.woff2"));
  const images = readdirSync(join(dossier, "images")).filter((f) => /\.(jpe?g|png|webp)$/i.test(f)).map((f) => ({ image: `images/${f}`, alt: "" }));
  const logo = ["logo.png", "logo.svg", "logo.jpg", "logo.webp"].find((f) => existsSync(join(dossier, f))) ?? null;
  // Charte choisie d'après le sujet (lot 2.3) : gardée quand l'étude est réécrite (nouveau brief, nouvelles images).
  const avant = existsSync(join(dossier, "etude.json")) ? JSON.parse(readFileSync(join(dossier, "etude.json"), "utf8")) as Etude : null;
  const garde = avant?.charteSujet ? { palette: avant.palette, charte: avant.charte, police: avant.police, policeSource: avant.policeSource, ton: avant.ton, charteSujet: true } : {};
  const article = nouvelArticle ?? avant?.article ?? null;
  const texteSource = [brief, article?.texte].filter(Boolean).join("\n");
  const etude: Etude = {
    url: "", date: new Date().toISOString(), langue: langueDuTexte(brief, article?.texte), titre, description: "", h1: "", h2: [], paragraphes: [], boutons: [],
    texteSource, ...(article ? { article } : {}), palette: { fond: "#f7f5f0", texte: "#1a1a1a", accent: "#ff5b2e" },
    police: { famille: "Figtree", fichiers: [{ poids: "300 900", chemin: "polices/figtree-variable.woff2" }] }, policeSource: "repli",
    logo, logoFond: null, captures: null, images, sections: [], citations: [], ...garde,
  };
  writeFileSync(join(dossier, "etude.json"), JSON.stringify(etude, null, 2));
  return etude;
}

export async function etudier(url: string, dossier: string): Promise<Etude> {
  mkdirSync(join(dossier, "captures"), { recursive: true });
  mkdirSync(join(dossier, "images"), { recursive: true });
  const navigateur = await lancerChromium();
  try {
    const etude = await etudierAvec(navigateur, url, outilsDisque(dossier));
    writeFileSync(join(dossier, "etude.json"), JSON.stringify(etude, null, 2));
    return etude;
  } finally {
    await navigateur.close();
  }
}
