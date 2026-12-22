import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { corrigerPlageCouleur, lireSps } from "../src/web/couleur";

const hex = (h: string) => Uint8Array.from(h.match(/../g)!.map((x) => parseInt(x, 16)));
// SPS relevés dans les vidéos de l'essai du 8/12 (essais/version-web) : Safari 27.2, Chrome, WebKit de Playwright.
const SPS_SAFARI = "27420028ab403c0113f2a0";
const SPS_CHROME = "27640028ac5680780227e59a80868081";
const SPS_WEBKIT = "2742e028a9180f0044fcb80b502020230ad7bdf010";

describe("SPS H.264", () => {
  test("Safari n'écrit pas de VUI : plage TV par défaut (norme H.264)", () => {
    expect(lireSps(hex(SPS_SAFARI))).toEqual({ profil: 66, vui: false, plageComplete: false });
  });
  test("Chrome (High) et WebKit (Baseline) déclarent la plage TV dans le VUI", () => {
    expect(lireSps(hex(SPS_CHROME))).toEqual({ profil: 100, vui: true, plageComplete: false });
    expect(lireSps(hex(SPS_WEBKIT))).toEqual({ profil: 66, vui: true, plageComplete: false });
  });
});

const dossier = mkdtempSync(join(tmpdir(), "ms-couleur-"));
function encoder(nom: string, plage: "tv" | "pc"): Uint8Array {
  const f = join(dossier, nom);
  const r = Bun.spawnSync(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc=s=64x64:d=0.2", "-c:v", "libx264", "-pix_fmt", plage === "pc" ? "yuvj420p" : "yuv420p",
    "-color_range", plage, "-movflags", "+write_colr", f]);
  if (r.exitCode !== 0) throw new Error(r.stderr.toString());
  return new Uint8Array(readFileSync(f));
}
const plageLue = (octets: Uint8Array) => {
  const f = join(dossier, `lu-${Math.random()}.mp4`);
  writeFileSync(f, octets);
  return Bun.spawnSync(["ffprobe", "-v", "error", "-show_entries", "stream=color_range", "-of", "csv=p=0", f]).stdout.toString().trim();
};
const octetPlage = (m: Uint8Array) => { const i = Buffer.from(m).indexOf("colrnclx"); return m[i + 14]; };

describe("boîte colr du MP4 accordée au flux", () => {
  test("rien à faire quand boîte et flux disent la même chose", () => {
    const m = encoder("tv.mp4", "tv");
    expect(corrigerPlageCouleur(m)).toMatchObject({ modifie: false });
    expect(plageLue(m)).toBe("tv");
  });

  test("boîte « plage complète » sur un flux en plage TV (cas de Safari) : la boîte est corrigée", () => {
    const m = encoder("tv-faux.mp4", "tv");
    m[Buffer.from(m).indexOf("colrnclx") + 14] |= 0x80;
    expect(plageLue(m)).toBe("pc");
    const r = corrigerPlageCouleur(m);
    expect(r).toMatchObject({ modifie: true, avant: "complete", apres: "tv" });
    expect(octetPlage(m) & 0x80).toBe(0);
    expect(plageLue(m)).toBe("tv");
  });

  test("un flux vraiment en plage complète garde sa boîte", () => {
    const m = encoder("pc.mp4", "pc");
    expect(octetPlage(m) & 0x80).toBe(0x80);
    expect(corrigerPlageCouleur(m)).toMatchObject({ modifie: false });
    expect(octetPlage(m) & 0x80).toBe(0x80);
  });

  test("sans boîte moov ou sans colr : rien n'est touché", () => {
    expect(corrigerPlageCouleur(new Uint8Array(64))).toMatchObject({ modifie: false });
  });
});
