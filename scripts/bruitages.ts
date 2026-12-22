// Remplit la banque de bruitages (bruitages/) : bun scripts/bruitages.ts
// Chaque son du catalogue est converti en WAV 48 kHz mono, silence de tête retiré, crête à -3 dBFS.
// Les sons dont la source est « synthese » sont fabriqués ici avec ffmpeg (œuvres originales, versées au CC0) :
// kenney.nl refuse les téléchargements automatiques (403) et Freesound demande un compte. Une source en URL
// (Kenney, Freesound CC0) est téléchargée puis convertie de la même façon.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DOSSIER_BRUITAGES, lireBruitages } from "../src/bruitages";
import { programme } from "../src/chemins";

const SR = 48000;
const CRETE_DB = -3;

// Entrée lavfi de chaque son synthétisé. Les whoosh montent puis retombent autour de 0,35 s (milieu du son = la coupe).
// Graine fixe : sans elle, anoisesrc tire un bruit neuf à chaque fabrication, et un worktree neuf (bruitages/*.wav hors
// git) rendait un son différent du dépôt principal (retour du checker, 8/12).
const bruit = (couleur: string, d: number) => `anoisesrc=d=${d}:c=${couleur}:r=${SR}:seed=20261208`;
export const RECETTES: Record<string, string[]> = {
  "whoosh-1": ["-f", "lavfi", "-i", `${bruit("pink", 0.7)},bandpass=f=1400:w=1.2:t=q,afade=t=in:d=0.35:curve=qsin,afade=t=out:st=0.35:d=0.35:curve=qsin`],
  "whoosh-2": ["-f", "lavfi", "-i", `${bruit("white", 0.7)},highpass=f=900,lowpass=f=7000,afade=t=in:d=0.32:curve=qua,afade=t=out:st=0.32:d=0.38:curve=hsin`],
  "whoosh-3": ["-f", "lavfi", "-i", `${bruit("brown", 0.7)},lowpass=f=1800,volume=3,afade=t=in:d=0.38:curve=qsin,afade=t=out:st=0.38:d=0.32:curve=qsin`],
  impact: ["-f", "lavfi", "-i", `aevalsrc='sin(2*PI*(48+90*exp(-t*22))*t)*exp(-t*5.5)+0.35*(random(0)*2-1)*exp(-t*60)':d=0.9:s=${SR}`],
  clic: ["-f", "lavfi", "-i", `aevalsrc='(0.7*(random(0)*2-1)*exp(-t*700)+0.5*sin(2*PI*2200*t)*exp(-t*160))':d=0.1:s=${SR}`],
  pop: ["-f", "lavfi", "-i", `aevalsrc='sin(2*PI*(380+950*exp(-t*45))*t)*exp(-t*26)':d=0.2:s=${SR}`],
  montee: ["-f", "lavfi", "-i", `aevalsrc='((t/1.6)^2.2)*(0.55*sin(2*PI*(220*t+330*t*t))+0.35*(random(0)*2-1))':d=1.6:s=${SR},highpass=f=150,afade=t=out:st=1.5:d=0.1`],
};

const ff = (args: string[]) => {
  const r = Bun.spawnSync([programme("ffmpeg"), "-v", "error", "-y", ...args], { stderr: "pipe" });
  if (r.exitCode !== 0) throw new Error(`ffmpeg ${args.join(" ")} : ${r.stderr.toString()}`);
};

function cretMax(fichier: string): number {
  const r = Bun.spawnSync([programme("ffmpeg"), "-nostats", "-i", fichier, "-af", "volumedetect", "-f", "null", "-"], { stderr: "pipe" });
  const m = r.stderr.toString().match(/max_volume:\s*(-?[\d.]+) dB/);
  if (!m) throw new Error(`crête illisible pour ${fichier}`);
  return Number(m[1]);
}

const duree = (fichier: string) =>
  Number(Bun.spawnSync([programme("ffprobe"), "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", fichier]).stdout.toString().trim());

export function convertir(entree: string[], sortie: string, tmp: string) {
  const brut = join(tmp, "brut.wav");
  // Silence de tête retiré (le décalage sur la coupe se calcule sur le début audible), puis mono 48 kHz.
  ff([...entree, "-af", "silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.01,aresample=48000", "-ac", "1", "-ar", String(SR), "-c:a", "pcm_s16le", brut]);
  const gain = CRETE_DB - cretMax(brut);
  ff(["-i", brut, "-af", `volume=${gain.toFixed(2)}dB`, "-ar", String(SR), "-ac", "1", "-c:a", "pcm_s16le", sortie]);
}

if (import.meta.main) {
  mkdirSync(DOSSIER_BRUITAGES, { recursive: true });
  const chemin = join(DOSSIER_BRUITAGES, "bruitages.json");
  const brut = JSON.parse(readFileSync(chemin, "utf8"));
  const tmp = mkdtempSync(join(tmpdir(), "bruitages-"));
  process.once("exit", () => rmSync(tmp, { recursive: true, force: true })); // lot garde-remotion

  for (const [nom, b] of Object.entries(lireBruitages(brut))) {
    const f = join(DOSSIER_BRUITAGES, b.fichier);
    if (!existsSync(f)) {
      if (b.source === "synthese") {
        const recette = RECETTES[nom];
        if (!recette) throw new Error(`${nom} : pas de recette de synthèse`);
        convertir(recette, f, tmp);
      } else {
        const r = await fetch(b.source);
        if (!r.ok) throw new Error(`${b.titre} : ${r.status}`);
        const src = join(tmp, `source-${nom}`);
        writeFileSync(src, Buffer.from(await r.arrayBuffer()));
        convertir(["-i", src], f, tmp);
      }
      console.log(`${b.fichier} prêt`);
    }
    brut[nom].duree = Math.round(duree(f) * 100) / 100;
  }
  writeFileSync(chemin, JSON.stringify(brut, null, 2) + "\n");
}
