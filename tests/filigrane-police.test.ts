// Police de la pastille (lot 1.3, cinquième retour du checker) : toujours Figtree, embarquée dans le moteur ; jamais la
// police du film (un fichier du dossier, choisi par l'utilisateur). Un film dont la police est à pictogrammes
// (Webdings du système) donne la même image de pastille, au pixel près, qu'un film sans police : « MotionStudio »
// lisible, en Figtree, aux couleurs du film. Image tirée de la composition « filigrane » (renderStill, sans film rendu).
import { describe, expect, test } from "bun:test";
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { filmCourt } from "./aides/film-court";
import { avecAssemblage } from "../src/rendu/assemblage";
import { imageFiligrane } from "../src/rendu/filigrane";
import { preparerFilm } from "../src/film/preparation";
import { FIGTREE_WOFF2_BASE64 } from "../src/film/police-filigrane";

const PICTOS = "/System/Library/Fonts/Supplemental/Webdings.ttf"; // lettres latines dessinées en pictogrammes
const rgba = (png: string) => new Uint8Array(Bun.spawnSync(["ffmpeg", "-v", "error", "-i", png, "-f", "rawvideo", "-pix_fmt", "rgba", "-"]).stdout);

describe("police de la pastille", () => {
  test("Figtree embarquée : le module est le fichier polices/figtree/figtree-variable.woff2", () => {
    expect(FIGTREE_WOFF2_BASE64).toBe(readFileSync(join(import.meta.dir, "../polices/figtree/figtree-variable.woff2")).toString("base64"));
  });

  test.skipIf(!existsSync(PICTOS))("film à police à pictogrammes : même pastille qu'un film sans police (Figtree), au pixel près", async () => {
    const images: Uint8Array[] = [];
    for (const pictos of [true, false]) {
      const d = filmCourt();
      const sb = JSON.parse(readFileSync(join(d, "storyboard.json"), "utf8"));
      if (pictos) {
        copyFileSync(PICTOS, join(d, "polices/pictos.ttf"));
        sb.da.police = { famille: "Pictos", fichiers: [{ poids: "400", chemin: "polices/pictos.ttf" }] };
      } else sb.da.police = null;
      writeFileSync(join(d, "storyboard.json"), JSON.stringify(sb));
      const { film } = preparerFilm(sb);
      const png = join(d, "pastille.png");
      await avecAssemblage(d, (serveUrl) => imageFiligrane(serveUrl, film.da, film.format, "720p", png));
      images.push(rgba(png));
    }
    expect(images[0].length).toBe(1280 * 720 * 4);
    let differents = 0;
    for (let i = 0; i < images[0].length; i++) if (images[0][i] !== images[1][i]) differents++;
    expect(differents).toBe(0);
    // Et la pastille n'est pas vide : du texte sombre sur la pastille claire.
    let encre = 0;
    for (let i = 0; i < images[0].length; i += 4) if (images[0][i + 3] > 250 && images[0][i] < 90) encre++;
    expect(encre).toBeGreaterThan(200);
  }, 180_000);
});
