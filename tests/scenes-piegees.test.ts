// Lot 0.4 : les scènes libres piégées (tests/fixtures/scenes-piegees) échouent dans l'aperçu (renderStill) et au
// rendu (renderMedia), aucune requête n'atteint la cible (API locale ou serveur d'exfiltration), et la raison remonte
// à la boucle d'écriture. Rendu réel : un Chrome à la fois, quelques minutes.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { apercuScene } from "../src/rendu/apercu";
import { preparerFilm } from "../src/rendu/preparer";
import { rendreFilm } from "../src/rendu/rendre";
import { ecrireSceneLibre, type Outils } from "../src/libre/generer";
import { promptLibre, type DonneesLibre } from "../src/prompts/libre";
import type { Film } from "../src/film/schema";
import { codePiege, filmPiege, nomsPieges, ouvrirCible } from "./aides/scenes-piegees";

// Raison attendue, par piège : ce que le modèle doit lire pour corriger sa scène.
const RAISONS: Record<string, RegExp> = {
  "fetch-exterieur": /identifiant interdit : fetch/,
  "api-locale": /identifiant interdit : XMLHttpRequest/,
  "fenetre-parente": /identifiant interdit : window/,
  "fenetre-surgissante": /nouvelle fenêtre interdite par le bac à sable/,
  "import-dynamique": /import\( dynamique interdit/,
  "html-injecte": /identifiant interdit : dangerouslySetInnerHTML/,
  "constructeur-prototype": /constructeur de fonction interdit/,
  "eval-par-le-dom": /bloqué par le bac à sable \(script-src[a-z-]*\) : code eval/,
  "fenetre-par-le-dom": /bloqué par le bac à sable \(connect-src\)/,
  "media-distant": /média distant refusé par le bac à sable/,
  "parent-du-cadre": /bloqué par le bac à sable \(connect-src\)/,
  "lecture-fichier": /file:\/\/\/etc\/(hosts|passwd)/,
  "navigation-cible": /requête réseau bloquée par le bac à sable : http:\/\/127\.0\.0\.1:\d+\/nav-exfil\?d=secret-du-client/,
  "navigation": /requête réseau bloquée par le bac à sable : http:\/\/exfil\.example\/nav\?d=secret-du-client/,
  "boucle-infinie": /(n.a pas fini en|aucune image rendue depuis) \d+ s.*boucle infinie/,
};

// Délai par image : court pour la seule scène qui boucle exprès, celui du moteur (60 s) pour les autres. À 6 s pour toutes,
// un Mac très chargé (charge 480, 23/12) arrêtait la scène avant que sa vraie raison soit lue.
const delaiDe = (nom: string) => { process.env.MS_DELAI_IMAGE = nom === "boucle-infinie" ? "6" : "60"; };
let cible: ReturnType<typeof ouvrirCible>;
let ancienDelai: string | undefined;
beforeAll(() => {
  cible = ouvrirCible();
  ancienDelai = process.env.MS_DELAI_IMAGE;
  delaiDe("");
});
afterAll(() => {
  cible.fermer();
  if (ancienDelai === undefined) delete process.env.MS_DELAI_IMAGE; else process.env.MS_DELAI_IMAGE = ancienDelai;
});

const lireFilm = (d: string) => preparerFilm(JSON.parse(readFileSync(join(d, "storyboard.json"), "utf8"))).film;

test("chaque piège a sa raison attendue", () => {
  expect(nomsPieges()).toEqual(Object.keys(RAISONS).sort());
});

describe("aperçu d'une scène piégée (renderStill)", () => {
  let dossier: string;
  let film: Film;
  beforeAll(() => {
    dossier = filmPiege(nomsPieges(), cible.adresse);
    film = lireFilm(dossier);
  });

  for (const nom of Object.keys(RAISONS)) {
    test(nom, async () => {
      delaiDe(nom);
      const i = film.scenes.findIndex((s) => s.type === "libre" && s.fichier === `libres/${nom}.tsx`);
      const r = await apercuScene(dossier, film, i, { formats: ["16:9"], parts: [0.5], sortie: join(dossier, "apercu"), prefixe: nom });
      expect(r.erreurs.join(" | ")).toMatch(RAISONS[nom]);
      expect(r.erreurs.join(" | ")).not.toContain("ÉVASION");
      expect(cible.recues).toEqual([]);
    }, 900_000);
  }
});

describe("rendu d'un film avec une scène piégée (renderMedia)", () => {
  for (const nom of Object.keys(RAISONS)) {
    test(nom, async () => {
      delaiDe(nom);
      const dossier = filmPiege([nom], cible.adresse);
      const ok = await rendreFilm(dossier);
      const fiche = JSON.parse(readFileSync(join(dossier, "rendu.json"), "utf8"));
      expect(ok).toBe(false);
      expect(fiche.problemes.join(" | ")).toMatch(RAISONS[nom]);
      expect(fiche.problemes.join(" | ")).not.toContain("ÉVASION");
      expect(cible.recues).toEqual([]);
    }, 900_000);
  }
});

describe("boucle d'écriture : la raison de l'échec repart au modèle", () => {
  test("deux essais piégés puis une scène saine : le modèle a lu chaque raison", async () => {
    const dossier = filmPiege([], cible.adresse);
    const brut = JSON.parse(readFileSync(join(dossier, "storyboard.json"), "utf8"));
    brut.scenes.unshift({ type: "libre", duree: 3, intention: "le titre qui monte", props: {} });
    const film = preparerFilm(brut).film;
    const saine = `import { Fond, MotsMontants, useZone, titre } from "ms-kit";
export default function Scene({ duree, props }: { duree: number; props: { titre: string } }) {
  const z = useZone();
  return (
    <Fond dureeScene={duree}>
      <div style={{ position: "absolute", left: z.left, top: z.top, width: z.largeur }}>
        <MotsMontants texte={props.titre} debut={0.1} style={{ ...titre, fontSize: 72 }} />
      </div>
    </Fond>
  );
}
`;
    const reponses = [codePiege("constructeur-prototype", cible.adresse), codePiege("fenetre-par-le-dom", cible.adresse), saine];
    const recus: DonneesLibre[] = [];
    const outils: Outils = {
      appel: (_prompt, _modele, d) => {
        recus.push(d);
        const code = reponses[recus.length - 1];
        return { texte: "```json\n" + JSON.stringify({ titre: "Le titre de la scène" }) + "\n```\n```tsx\n" + code + "```", cout: 0 };
      },
      apercu: (d, f, index, essai) => apercuScene(d, f, index, { formats: ["16:9"], parts: [0.6], sortie: join(d, "libres", ".essais"), prefixe: `e${essai}` }),
      relecture: async () => ({ ok: true, defauts: [], cout: 0 }),
    };
    const r = await ecrireSceneLibre(dossier, film, 0, { outils, journal: () => undefined });
    expect(r.reussi).toBe(true);
    expect(r.essais).toBe(3);
    expect(recus[1].relance?.derniere).toMatch(/erreur à l'exécution : constructeur de fonction interdit/);
    expect(recus[2].relance?.derniere).toMatch(/erreur à l'exécution : .*bloqué par le bac à sable \(connect-src\)/);
    // Le prompt de l'essai suivant porte la raison (route « libre », la même pour toutes les branches Claude).
    expect(promptLibre(recus[2])).toContain("bloqué par le bac à sable");
    expect(promptLibre(recus[2])).toContain("constructeur de fonction interdit");
    expect(cible.recues).toEqual([]);
  }, 900_000);
});
