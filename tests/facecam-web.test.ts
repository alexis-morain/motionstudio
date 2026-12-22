// Lot W6 : face caméra du studio web sans ffmpeg. Silences détectés sur le PCM comparés à ffmpeg silencedetect, son
// monté par segments, et chaîne complète sur un stockage (décodage et montage tenus ici par ffmpeg, whisper-cli pour
// l'oreille) comparée à la chaîne du Mac sur la même prise.
import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { detecterSilencesPcm, monterPcm } from "../src/facecam/silences-pcm";
import { detecterSilences, importerPrise, sonder } from "../src/facecam/import";
import { monterPrise } from "../src/facecam/montage";
import { planDeCoupe } from "../src/facecam/coupes";
import { poserFacecamProjet } from "../src/facecam/facecam-projet";
import { ecouterVoix } from "../src/voix/mots";
import { filmCourt } from "./aides/film-court";
import { stockageDisque } from "../src/stockage/disque";
import { lireJson } from "../src/stockage/stockage";

const sh = (a: string[]) => {
  const p = Bun.spawnSync(a);
  if (p.exitCode !== 0) throw new Error(`${a[0]} : ${p.stderr.toString().slice(0, 300)}`);
  return p.stdout;
};
// PCM mono 32 bits flottants d'un fichier, par ffmpeg (le navigateur le fait par Web Audio).
const pcmDe = (f: string, frequence: number) => new Float32Array(new Uint8Array(sh(["ffmpeg", "-v", "error", "-i", f, "-f", "f32le", "-ac", "1", "-ar", String(frequence), "-"])).buffer);

// Prise synthétique : deux phrases de Thomas séparées et suivies de 2 s de silence, image unie.
function prise(dossier: string): string {
  sh(["say", "-v", "Thomas", "-o", join(dossier, "a.aiff"), "Bonjour, voici notre nouvel outil."]);
  sh(["say", "-v", "Thomas", "-o", join(dossier, "b.aiff"), "Il fait gagner beaucoup de temps."]);
  const src = join(dossier, "source.mp4");
  sh([
    "ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "color=c=0x336699:s=320x240:r=25",
    "-i", join(dossier, "a.aiff"), "-f", "lavfi", "-t", "2", "-i", "anullsrc=r=22050:cl=mono",
    "-i", join(dossier, "b.aiff"), "-f", "lavfi", "-t", "2", "-i", "anullsrc=r=22050:cl=mono",
    "-filter_complex", "[1:a]aresample=22050,aformat=channel_layouts=mono[a];[3:a]aresample=22050,aformat=channel_layouts=mono[b];[a][2:a][b][4:a]concat=n=4:v=0:a=1[s]",
    "-map", "0:v", "-map", "[s]", "-shortest", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", src,
  ]);
  return src;
}

describe("silences sur le PCM", () => {
  test("même règle que ffmpeg silencedetect (-35 dB, 0,35 s)", () => {
    const d = mkdtempSync(join(tmpdir(), "ms-silences-"));
    const wav = join(d, "s.wav");
    // 1 s de son, 0,6 s de silence, 1 s de son, 0,2 s de silence (trop court), 0,5 s de son, 0,8 s de silence final.
    sh(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i",
      "aevalsrc='if(lt(t,1),0.5*sin(2*PI*440*t),if(lt(t,1.6),0,if(lt(t,2.6),0.5*sin(2*PI*440*t),if(lt(t,2.8),0,if(lt(t,3.3),0.5*sin(2*PI*440*t),0)))))':s=48000:d=4.1",
      "-ac", "1", wav]);
    const nous = detecterSilencesPcm(pcmDe(wav, 48000), 48000);
    const ffmpeg = detecterSilences(wav, 4.1);
    expect(nous.length).toBe(ffmpeg.length);
    nous.forEach((s, i) => {
      expect(Math.abs(s.debut - ffmpeg[i].debut)).toBeLessThan(0.01);
      expect(Math.abs(s.fin - ffmpeg[i].fin)).toBeLessThan(0.01);
    });
    expect(nous.map((s) => Math.round(s.debut * 10) / 10)).toEqual([1, 3.3]);
  });

  test("son monté : segments bout à bout, fondus aux raccords, longueur de la carte", () => {
    const pcm = new Float32Array(48000 * 3).fill(0.5);
    const carte = planDeCoupe([], [{ debut: 1, fin: 2 }], 3, { marge: 0 });
    const m = monterPcm(pcm, 48000, carte);
    expect(m.length).toBe(Math.round(carte.duree * 48000));
    expect(m[0]).toBe(0);
    expect(m[Math.round(0.5 * 48000)]).toBe(0.5);
    expect(Math.abs(m[48000 - 1])).toBeLessThan(0.01); // fondu de sortie du premier segment
  });
});

describe("face caméra posée dans un projet, sans ffmpeg dans la chaîne", () => {
  test("mêmes silences, même transcription, même plan de coupe que la chaîne du Mac ; scène posée avant la fin", async () => {
    const d = mkdtempSync(join(tmpdir(), "ms-facecam-web-"));
    const src = prise(d);
    // Chaîne du Mac, pour comparaison.
    const filmMac = filmCourt(join(d, "mac"));
    const pm = importerPrise(filmMac, src);
    const mm = monterPrise(filmMac);
    // Chaîne du studio web, sur le stockage.
    filmCourt(join(d, "web"));
    const s = stockageDisque(d);
    const sonde = sonder(src);
    const etapes: string[] = [];
    const r = await poserFacecamProjet(s, "web", new File([readFileSync(src)], "Ma prise.mp4"), {
      decoder: async () => ({ duree: sonde.duree, largeur: sonde.largeur, hauteur: sonde.hauteur, aAudio: sonde.aAudio, pcm: pcmDe(src, 16000), frequence: 16000 }),
      ecouteur: { nom: "whisper-cli", ecouter: async (wav) => { const f = join(d, "e.wav"); writeFileSync(f, new Uint8Array(await wav.arrayBuffer())); return ecouterVoix(f, join(d, "tmp"), "fr"); } },
      monter: async (b) => b,
      progres: (e) => etapes.push(e),
    });
    expect(etapes).toEqual(["lecture de la prise", "transcription", "montage"]);
    const pw = (await lireJson<{ silences: { debut: number; fin: number }[]; mots: { texte: string }[] }>(s, "web", "facecam/prise.json"))!;
    expect(pw.silences.length).toBe(pm.silences.length);
    pw.silences.forEach((x, i) => expect(Math.abs(x.debut - pm.silences[i].debut)).toBeLessThan(0.05));
    expect(pw.mots.map((m) => m.texte)).toEqual(pm.mots.map((m) => m.texte));
    expect(Math.abs(r.duree - mm.duree)).toBeLessThan(0.1);
    const sb = (await lireJson<{ scenes: { type: string; fichier?: string; mots?: unknown[] }[] }>(s, "web", "storyboard.json"))!;
    expect(sb.scenes.map((x) => x.type)).toEqual(["accroche", "facecam", "fin"]);
    expect(sb.scenes[1]).toMatchObject({ fichier: "facecam/prise-montee.mp4" });
    expect(sb.scenes[1].mots!.length).toBe(r.mots);
    expect(await s.lire("web", "facecam/prise.mp4")).not.toBeNull();
    expect(await s.lire("web", "facecam/carte.json")).not.toBeNull();
  }, 120_000);

  test("refus clairs : pas de storyboard, format inconnu", async () => {
    const d = mkdtempSync(join(tmpdir(), "ms-facecam-web-"));
    filmCourt(join(d, "web"));
    const s = stockageDisque(d);
    const outils = { decoder: async () => { throw new Error("non"); }, ecouteur: { nom: "x", ecouter: async () => [] }, monter: async (b: Blob) => b };
    await expect(poserFacecamProjet(s, "web", new File([new Uint8Array(4)], "prise.avi"), outils)).rejects.toThrow(/format non pris en charge/);
    await expect(poserFacecamProjet(s, "absent", new File([new Uint8Array(4)], "prise.mp4"), outils)).rejects.toThrow(/pas de storyboard/);
  });
});
