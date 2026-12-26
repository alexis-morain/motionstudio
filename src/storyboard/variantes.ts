// Trois réécritures de l'accroche à comparer (lot B5). Un seul appel pour les trois (le contexte coûte plus que la
// réponse), un second au plus pour remplacer les refusées. Rien n'est écrit dans le storyboard : le choix se fait à l'écran.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { appelerEtNoter, choisirClaude, commeClaude, estDefinitive, type AppelTexte, type Claude } from "../claude";
import type { Scene } from "../film/schema";
import { couperPhrase } from "../progres";
import { preparerFilm } from "../rendu/preparer";
import { problemesDeScene, sourcesDuFilm } from "./demande";
import { garderFichiers } from "./fil-demandes";
import { controleParDefaut, extraireJson, type ControleMiseEnPage } from "./generer";
import { memesTextes, peutVarier, type Variantes } from "./variantes-pur";

const FICHIER = "variantes.json";
const NOMBRE = 3;
const APPELS = 2;

export function lireVariantes(dossier: string): Variantes | null {
  const f = join(dossier, FICHIER);
  if (!existsSync(f)) return null;
  try {
    const v = JSON.parse(readFileSync(f, "utf8"));
    return Array.isArray(v?.choix) && v.avant ? v : null;
  } catch { return null; }
}

export async function proposerVariantes(dossier: string, i: number, options: { appel?: Claude | AppelTexte; controle?: ControleMiseEnPage } = {}): Promise<Variantes> {
  const { film: f } = preparerFilm(JSON.parse(readFileSync(join(dossier, "storyboard.json"), "utf8")));
  const avant = f.scenes[i];
  if (!avant) throw new Error(`scène ${i + 1} hors du film (1 à ${f.scenes.length})`);
  if (!peutVarier(f.scenes, i)) throw new Error("les variantes se demandent sur l'accroche du film");
  const controle = options.controle ?? controleParDefaut;
  const sources = sourcesDuFilm(dossier);
  const claude = commeClaude(options.appel ?? choisirClaude(dossier));
  const choix: Scene[] = [];
  let derniers: string[] = [];
  for (let n = 1; n <= APPELS && choix.length < NOMBRE; n++) {
    console.log(`variantes de la scène ${i + 1} : appel ${n}/${APPELS}…`);
    const refus: string[] = [];
    try {
      const deja = choix.map((s) => JSON.stringify(s));
      const texte = await appelerEtNoter(claude, "retouche",
        { film: f, index: i, demande: "", sources, variantes: { nombre: NOMBRE - choix.length, deja }, ...(derniers.length ? { refus: derniers.join("\n") } : {}) },
        { dossier, quoi: `variantes de la scène ${i + 1} (appel ${n})` });
      const brut = extraireJson(texte) as { variantes?: unknown };
      if (!Array.isArray(brut.variantes)) throw new Error("la réponse doit être un objet { \"variantes\": [...] }");
      for (const x of brut.variantes as Record<string, unknown>[]) {
        if (choix.length >= NOMBRE) break;
        try {
          if (x?.type !== avant.type) throw new Error(`le type de la scène doit rester « ${avant.type} »`);
          const { film: g } = preparerFilm({ ...f, scenes: f.scenes.map((s, k) => (k === i ? garderFichiers(avant, x) : s)) });
          const s = g.scenes[i];
          if ([avant, ...choix].some((y) => memesTextes(y, s))) throw new Error("deux variantes identiques");
          const problemes = await problemesDeScene(dossier, g, i, sources, controle);
          if (problemes.length) throw new Error(problemes.join(" ; "));
          choix.push(s);
        } catch (e) { refus.push(e instanceof z.ZodError ? z.prettifyError(e) : String((e as Error)?.message ?? e)); }
      }
    } catch (e) {
      if (estDefinitive(e)) { if (choix.length) break; throw e; }
      refus.push(String((e as Error)?.message ?? e));
    }
    derniers = refus;
    for (const r of refus) console.log(`  variante refusée : ${couperPhrase(r, 400)}`);
  }
  if (!choix.length) throw new Error(`aucune variante valable : ${derniers.join(" ; ") || "réponse vide"}`);
  const v: Variantes = { scene: i + 1, date: new Date().toISOString(), avant, choix };
  writeFileSync(join(dossier, FICHIER), JSON.stringify(v, null, 2));
  console.log(`${choix.length} variante${choix.length > 1 ? "s" : ""} à comparer`);
  return v;
}
