// Film court pour les essais du rendu dans la page (lots W1 à W3) : deux scènes, police Figtree, une « voix » de 1,5 s
// (bruit rose filtré, assez proche d'une voix pour la mesure de sonie). 5 s de film, rendu en quelques secondes.
import { copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const RACINE = join(import.meta.dir, "../..");
export const TEXTE_ACCROCHE = "Rendu dans la page";

export function filmCourt(dossier = mkdtempSync(join(tmpdir(), "ms-film-court-"))): string {
  mkdirSync(join(dossier, "polices"), { recursive: true });
  mkdirSync(join(dossier, "voix"), { recursive: true });
  copyFileSync(join(RACINE, "polices/figtree/figtree-variable.woff2"), join(dossier, "polices/figtree.woff2"));
  Bun.spawnSync(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "anoisesrc=color=pink:duration=1.5:amplitude=0.3:seed=7", "-af", "bandpass=f=900:width_type=o:w=2",
    "-ar", "48000", "-ac", "1", join(dossier, "voix/01.wav")]);
  writeFileSync(join(dossier, "etude.json"), JSON.stringify({ url: "", titre: "Film court", palette: { fond: "#ffffff", texte: "#111111", accent: "#ff5b2e" }, images: [] }));
  writeFileSync(join(dossier, "projet.json"), JSON.stringify({ sansSite: true }));
  writeFileSync(join(dossier, "storyboard.json"), JSON.stringify({
    da: { fond: "#ffffff", texte: "#111111", accent: "#ff5b2e", police: { famille: "Figtree", fichiers: [{ poids: "300 900", chemin: "polices/figtree.woff2" }] }, logo: null, logoFond: null },
    format: "16:9", musique: null, maquettes: "plat", voixOff: null,
    scenes: [
      { type: "accroche", duree: 2.5, lignes: [TEXTE_ACCROCHE], voix: { texte: TEXTE_ACCROCHE, fichier: "voix/01.wav", duree: 1.5 } },
      { type: "fin", duree: 2.5, marque: "Motion Studio", phrase: "Sans serveur de rendu.", cta: "morain.fr" },
    ],
  }));
  return dossier;
}
