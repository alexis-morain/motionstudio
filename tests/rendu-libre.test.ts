// Projet libre : un film rendu en mode public (MS_APP_PUBLIQUE=1, ce qu'est l'app ou le studio web), sans compte, sans
// jeton, même avec un faux jeton de forfait dans l'environnement, sort sans filigrane et sans limite : 1080p, format
// carré, moteur serveur comme moteur web. Rendus réels du film court par `ms rendre` (un film par processus). Le coin
// haut droit est lu aux pixels : sur le fond blanc de la première scène il n'a pas d'encre sans pastille.
import { closeSync, mkdtempSync, openSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";
import { filmCourt } from "./aides/film-court";

const RACINE = join(import.meta.dir, "..");
const HOME = mkdtempSync(join(tmpdir(), "ms-libre-home-"));

// Sortie du rendu dans un fichier, pas dans un tube : le chrome_crashpad_handler se détache et garde les descripteurs.
function rendre(dossier: string, args: string[], env: Record<string, string> = {}) {
  const journal = `${dossier}.journal`;
  const fd = openSync(journal, "w");
  const r = Bun.spawnSync(["bun", join(RACINE, "scripts/ms.ts"), "rendre", dossier, ...args], {
    cwd: RACINE, stdout: fd, stderr: fd,
    env: { ...process.env, HOME, MS_APP_PUBLIQUE: "1", MS_SFX: "0", ...env },
  });
  closeSync(fd);
  return { ok: r.exitCode === 0, sortie: readFileSync(journal, "utf8"), fiche: JSON.parse(readFileSync(join(dossier, "rendu.json"), "utf8")) };
}

// Encre (pixels sombres) dans le coin haut droit d'une image à `t` secondes.
function encreDuCoin(mp4: string, t: number): { largeur: number; hauteur: number; encre: number } {
  const p = JSON.parse(Bun.spawnSync(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "json", mp4]).stdout.toString()).streams[0];
  const [l, h] = [p.width as number, p.height as number];
  const img = Bun.spawnSync(["ffmpeg", "-v", "error", "-ss", String(t), "-i", mp4, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "gray", "-"]).stdout;
  const unite = Math.min(l, h);
  const x0 = Math.round(l - unite * 0.25), y1 = Math.round(unite * 0.09);
  let sombres = 0, total = 0;
  for (let y = 0; y < y1; y++) for (let x = x0; x < l; x++) { total++; if (img[y * l + x] < 110) sombres++; }
  return { largeur: l, hauteur: h, encre: sombres / total };
}

describe("rendu libre (mode public, sans compte)", () => {
  test("moteur serveur, 1080p, faux jeton dans l'environnement : sans filigrane", () => {
    const d = filmCourt();
    const r = rendre(d, ["--qualite", "1080p"], { MS_JETON_FORFAIT: "ms1.faux.faux", MS_FORFAIT_CLE_PUBLIQUE: "A".repeat(43) });
    expect(r.ok, r.sortie.slice(-1500)).toBe(true);
    expect(r.sortie).not.toMatch(/filigrane incrusté/);
    expect(r.fiche).toMatchObject({ qualite: "1080p", problemes: [] });
    expect(r.fiche.forfait).toBeUndefined();
    const c = encreDuCoin(join(d, "film.mp4"), 1.2);
    expect([c.largeur, c.hauteur]).toEqual([1920, 1080]);
    expect(c.encre).toBeLessThan(0.01);
  }, 240_000);

  test("moteur web, format carré en 1080p (refusés au gratuit avant) : rendu, sans filigrane", () => {
    const d = filmCourt();
    const sb = JSON.parse(readFileSync(join(d, "storyboard.json"), "utf8"));
    writeFileSync(join(d, "storyboard.json"), JSON.stringify({ ...sb, format: "1:1" }));
    const r = rendre(d, ["--moteur", "web", "--qualite", "1080p"]);
    expect(r.ok, r.sortie.slice(-1500)).toBe(true);
    expect(r.fiche).toMatchObject({ moteur: "web", qualite: "1080p", problemes: [] });
    expect(r.fiche.forfait).toBeUndefined();
    const c = encreDuCoin(join(d, "film.mp4"), 1.2);
    expect([c.largeur, c.hauteur]).toEqual([1080, 1080]);
    expect(c.encre).toBeLessThan(0.01);
  }, 300_000);
});
