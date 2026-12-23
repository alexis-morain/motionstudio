// Assemblages Remotion (lot garde-remotion, suite) : `bundle()` copie le dossier du film dans un dossier
// remotion-webpack-bundle-* du dossier temporaire et ne le supprime jamais (155 Go le 8/12). Un assemblage par dossier
// et par processus, partagé par les rendus, aperçus, contrôles et exports qui se suivent, supprimé quand plus personne
// ne s'en sert (aussi après un échec) et à la sortie du processus.
import { afterEach, describe, expect, test } from "bun:test";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { assemblageBloque, avecAssemblage, estDossierAssemblage, expliquerBlocage, libererAssemblages, pourLesTests } from "../src/rendu/assemblage";
import { filmCourt } from "./aides/film-court";

const RACINE = join(import.meta.dir, "..");
let crees: string[] = [];
const faux = async (dossier: string) => {
  const d = mkdtempSync(join(tmpdir(), "remotion-webpack-bundle-"));
  writeFileSync(join(d, "index.html"), dossier);
  crees.push(d);
  return d;
};
afterEach(() => { libererAssemblages(); pourLesTests.definirAssembleur(null); pourLesTests.definirGarde(null); crees = []; });

describe("assemblages", () => {
  test("partagé tant qu'on s'en sert, supprimé ensuite", async () => {
    pourLesTests.definirAssembleur(faux);
    pourLesTests.definirGarde(0);
    const [a, b] = await Promise.all([
      avecAssemblage("/films/a", async (u) => { await Bun.sleep(50); return u; }),
      avecAssemblage("/films/a", async (u) => u),
    ]);
    expect(a).toBe(b);
    expect(crees.length).toBe(1);
    await Bun.sleep(20);
    expect(existsSync(a)).toBe(false);
  });

  test("supprimé aussi après un échec", async () => {
    pourLesTests.definirAssembleur(faux);
    pourLesTests.definirGarde(0);
    await expect(avecAssemblage("/films/b", async () => { throw new Error("rendu raté"); })).rejects.toThrow("rendu raté");
    await Bun.sleep(20);
    expect(crees.every((d) => !existsSync(d))).toBe(true);
  });

  test("gardé un moment pour l'opération suivante du même processus, puis libéré", async () => {
    pourLesTests.definirAssembleur(faux);
    pourLesTests.definirGarde(10_000);
    const u1 = await avecAssemblage("/films/c", async (u) => u);
    const u2 = await avecAssemblage("/films/c", async (u) => u);
    expect(u2).toBe(u1);
    expect(crees.length).toBe(1);
    expect(existsSync(u1)).toBe(true);
    libererAssemblages();
    expect(existsSync(u1)).toBe(false);
  });

  test("fichier ajouté, changé ou retiré dans la fenêtre de garde : nouvel assemblage, l'ancien supprimé", async () => {
    // Faux assembleur qui copie le dossier comme bundle() (publicDir).
    pourLesTests.definirAssembleur(async (dossier) => {
      const d = mkdtempSync(join(tmpdir(), "remotion-webpack-bundle-"));
      cpSync(dossier, join(d, "public"), { recursive: true });
      crees.push(d);
      return d;
    });
    pourLesTests.definirGarde(10_000);
    const film = mkdtempSync(join(tmpdir(), "ms-assemblage-perime-"));
    writeFileSync(join(film, "a.txt"), "a");
    const u1 = await avecAssemblage(film, async (u) => u);
    mkdirSync(join(film, "voix"));
    writeFileSync(join(film, "voix", "b.txt"), "b");
    const u2 = await avecAssemblage(film, async (u) => u);
    expect(existsSync(join(u2, "public", "voix", "b.txt"))).toBe(true);
    expect(u2).not.toBe(u1);
    expect(existsSync(u1)).toBe(false);
    // Fichier réécrit (taille différente) : nouvel assemblage aussi.
    writeFileSync(join(film, "a.txt"), "aaa");
    const u3 = await avecAssemblage(film, async (u) => u);
    expect(readFileSync(join(u3, "public", "a.txt"), "utf8")).toBe("aaa");
    // Rien n'a changé : réutilisé.
    expect(await avecAssemblage(film, async (u) => u)).toBe(u3);
    // Sorties du rendu, que le film ne lit pas : réutilisé aussi.
    writeFileSync(join(film, "film.mp4"), "mp4");
    writeFileSync(join(film, "rendu.json"), "{}");
    expect(await avecAssemblage(film, async (u) => u)).toBe(u3);
  });

  test("assemblage périmé encore utilisé : gardé jusqu'à la fin de son utilisation, puis supprimé sans délai", async () => {
    pourLesTests.definirAssembleur(faux);
    pourLesTests.definirGarde(10_000);
    const film = mkdtempSync(join(tmpdir(), "ms-assemblage-perime-"));
    let liberer = () => {};
    let u1 = "";
    const long = avecAssemblage(film, async (u) => { u1 = u; await new Promise<void>((r) => { liberer = r; }); });
    await Bun.sleep(10);
    writeFileSync(join(film, "b.txt"), "b");
    const u2 = await avecAssemblage(film, async (u) => u);
    expect(u2).not.toBe(u1);
    expect(existsSync(u1)).toBe(true);
    liberer();
    await long;
    await Bun.sleep(10);
    expect(existsSync(u1)).toBe(false);
    expect(existsSync(u2)).toBe(true);
  });

  test("ne supprime jamais un dossier qui n'est pas un assemblage du dossier temporaire", () => {
    const autre = mkdtempSync(join(tmpdir(), "ms-pas-un-bundle-"));
    expect(estDossierAssemblage(autre)).toBe(false);
    expect(estDossierAssemblage(join(RACINE, "films"))).toBe(false);
    expect(estDossierAssemblage("/remotion-webpack-bundle-x")).toBe(false);
    expect(estDossierAssemblage(join(tmpdir(), "remotion-webpack-bundle-abc"))).toBe(true);
  });
});

describe("de bout en bout (processus fils, dossier temporaire à lui)", () => {
  test("après un rendu et un contrôle de mise en page, aucun assemblage ni dossier du moteur ne reste", () => {
    const tmp = mkdtempSync(join(tmpdir(), "ms-assemblage-tmp-"));
    const film = filmCourt(join(mkdtempSync(join(tmpdir(), "ms-assemblage-film-")), "film"));
    const env = { ...process.env, TMPDIR: tmp, CLAUDE_CONFIG_DIR: process.env.CLAUDE_CONFIG_DIR ?? "" };
    for (const args of [["rendre", film], ["lint", film]]) {
      const r = Bun.spawnSync(["bun", join(RACINE, "scripts/ms.ts"), ...args], { cwd: RACINE, env, stdout: "pipe", stderr: "pipe" });
      expect([args[0], r.exitCode, r.stdout.toString().slice(-300) + r.stderr.toString().slice(-300)]).toEqual([args[0], 0, expect.any(String)]);
    }
    expect(existsSync(join(film, "film.mp4"))).toBe(true);
    const restes = readdirSync(tmp).filter((n) => /^remotion-webpack-bundle-|^remotion-v\d/.test(n));
    expect(restes).toEqual([]);
    mkdirSync(tmp, { recursive: true });
  }, 1_200_000);
});

// Suite complète du 9 au 13/12 : des assemblages bloqués 180 s sans rien dire de la cause. Le message nomme désormais
// les autres rendus ou séries de tests de la machine et dit si le service esbuild du processus vit encore.
describe("assemblage bloqué : message qui dit pourquoi", () => {
  const ps = [
    "  100     1 /opt/bun test tests",
    "  200   100 /x/node_modules/@esbuild/darwin-arm64/bin/esbuild --service=0.28.1 --ping",
    "  300     1 bun scripts/ms.ts rendre films/demo",
    "  400     1 /Applications/Brave Browser.app/Contents/MacOS/Brave",
    "  500   100 /opt/vite preview --port 4321",
  ].join("\n");
  test("autre série et autre rendu nommés, esbuild du processus vivant", () => {
    const m = expliquerBlocage(ps, 100);
    expect(m).toContain("300 bun scripts/ms.ts rendre films/demo");
    expect(m).not.toContain("100 /opt/bun test");
    expect(m).not.toContain("Brave");
    expect(m).toContain("Service esbuild de ce processus vivant.");
  });
  test("seul sur la machine, esbuild disparu : dit que l'assemblage ne peut plus finir ici", () => {
    const m = expliquerBlocage(ps.split("\n").filter((l) => !/esbuild|ms\.ts/.test(l)).join("\n"), 100);
    expect(m).toContain("Aucun autre rendu ni série de tests sur la machine.");
    expect(m).toContain("Service esbuild de ce processus absent");
  });
});

// 23/12 : sans cache, sur un Mac chargé, webpack calcule plus de 180 s à 91 % ; il était déclaré bloqué.
describe("assemblage lent ou bloqué", () => {
  test("après 180 s, un processus qui calcule encore continue ; un processus à l'arrêt est abandonné", () => {
    expect(assemblageBloque(180_000, 40_000)).toBe(false);
    expect(assemblageBloque(360_000, 10_000)).toBe(false);
    expect(assemblageBloque(180_000, 500)).toBe(true);
  });
  test("au bout de 10 min, abandonné même s'il calcule", () => {
    expect(assemblageBloque(600_000, 170_000)).toBe(true);
  });
});
