// Pack de lancement (lot C1) : extrait GIF, une image par scène et texte du post, tirés du film rendu.
import { beforeAll, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { programme } from "../src/chemins";
import { construirePrompt } from "../src/prompts";
import { ecrirePost, extraitGif, fichiersDuPack, lirePack, preparerPack } from "../src/rendu/pack";

const da = { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f", police: null, logo: null };
const scenes = [
  { type: "ouverture", duree: 2, nom: "Atelier" },
  { type: "accroche", duree: 3, lignes: ["Portes ouvertes."] },
  { type: "fin", duree: 5, marque: "Atelier", phrase: "Du bois, sur mesure.", cta: "Visitez atelier.fr" },
];
let d = "";
beforeAll(() => {
  d = mkdtempSync(join(tmpdir(), "ms-pack-"));
  writeFileSync(join(d, "storyboard.json"), JSON.stringify({ da, scenes }));
  writeFileSync(join(d, "etude.json"), JSON.stringify({ url: "https://atelier.fr", texteSource: "Menuiserie, 12 chantiers par an." }));
  Bun.spawnSync([programme("ffmpeg"), "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc=size=320x180:rate=30:duration=9.3", "-pix_fmt", "yuv420p", join(d, "film.mp4")]);
});
const f = { scenes } as never;

describe("extrait GIF", () => {
  test("part de l'accroche, après l'ouverture, et dure 6 s ; un film plus court est pris en entier", () => {
    const { debut, duree } = extraitGif(f);
    expect(debut).toBeGreaterThan(1.5);
    expect(debut).toBeLessThan(2.1);
    expect(duree).toBe(6);
    expect(extraitGif({ scenes: [scenes[1]] } as never)).toEqual({ debut: 0, duree: 3 });
  });
  test("ne dépasse jamais la fin du film", () => {
    const x = extraitGif({ scenes: [scenes[0], { ...scenes[2], duree: 5 }] } as never);
    expect(x.debut + x.duree).toBeLessThanOrEqual(7);
  });
});

describe("texte du post", () => {
  test("le prompt porte les textes du film et du site, et l'adresse", () => {
    const p = construirePrompt("post", { textes: ["Portes ouvertes."], sources: "12 chantiers", url: "https://atelier.fr" });
    for (const x of ["Portes ouvertes.", "12 chantiers", "https://atelier.fr"]) expect(p).toContain(x);
  });
  test("chiffre inventé : redemandé une fois avec la raison", async () => {
    const vus: string[] = [];
    const post = await ecrirePost(d, (p) => { vus.push(p); return JSON.stringify({ post: vus.length === 1 ? "40 chantiers cette année." : "12 chantiers par an.\n\nhttps://atelier.fr" }); });
    expect(post).toBe("12 chantiers par an.\n\nhttps://atelier.fr");
    expect(vus[1]).toContain("40");
  });
});

describe("pack", () => {
  test("GIF, une image par scène et post ; périmé quand le film est rendu de nouveau", async () => {
    await preparerPack(d, { appel: () => JSON.stringify({ post: "Portes ouvertes." }) });
    const p = lirePack(d)!;
    expect(p.images).toEqual(["pack/images/scene-1.png", "pack/images/scene-2.png", "pack/images/scene-3.png"]);
    expect(p).toMatchObject({ gif: "pack/extrait.gif", post: "Portes ouvertes.", perime: false });
    mkdirSync(join(d, "exports"), { recursive: true });
    writeFileSync(join(d, "exports/film-9x16.mp4"), "x");
    writeFileSync(join(d, "exports/scene-1.mp4"), "x");
    expect(fichiersDuPack(d).map((x) => x.nom)).toEqual(["film.mp4", "formats/film-9x16.mp4", "extrait.gif", "images/scene-1.png", "images/scene-2.png", "images/scene-3.png", "post.txt"]);
    expect(readFileSync(join(d, "pack/extrait.gif")).subarray(0, 4).toString()).toBe("GIF8");
    const demain = new Date(Date.now() + 86400_000);
    utimesSync(join(d, "film.mp4"), demain, demain);
    expect(lirePack(d)!.perime).toBe(true);
  });
  test("modèle absent : les images restent, le post manque et la raison est gardée", async () => {
    await preparerPack(d, { appel: () => { throw new Error("aucun modèle"); } });
    const p = lirePack(d)!;
    expect(p.post).toBeNull();
    expect(p.raisonPost).toContain("aucun modèle");
    expect(p.images).toHaveLength(3);
  });
  test("sans film rendu : refus, rien n'est créé", async () => {
    const v = mkdtempSync(join(tmpdir(), "ms-pack-"));
    writeFileSync(join(v, "storyboard.json"), JSON.stringify({ da, scenes }));
    await expect(preparerPack(v)).rejects.toThrow(/rendre le film/);
    expect(existsSync(join(v, "pack"))).toBe(false);
    expect(lirePack(v)).toBeNull();
  });
  test("le film rendu fait foi, pas le storyboard retouché depuis", async () => {
    mkdirSync(join(d, "rendus/v1"), { recursive: true });
    writeFileSync(join(d, "rendus/v1/storyboard.json"), JSON.stringify({ da, scenes }));
    writeFileSync(join(d, "storyboard.json"), JSON.stringify({ da, scenes: scenes.slice(1) }));
    await preparerPack(d, { appel: () => JSON.stringify({ post: "x." }) });
    expect(lirePack(d)!.images).toHaveLength(3);
  });
});
