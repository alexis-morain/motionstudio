// Trois directions visuelles à comparer (lot B2), à la demande seulement. Un seul appel pour les trois, un second au
// plus pour remplacer les refusées. Rien n'est écrit dans le storyboard : le choix se fait à l'écran.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { appelerEtNoter, choisirClaude, commeClaude, estDefinitive, type AppelTexte, type Claude } from "../claude";
import { proposition, validerCharte } from "../etude/charte-validation";
import { contraste } from "../etude/couleurs";
import type { DA } from "../film/schema";
import { couperPhrase } from "../progres";
import { preparerFilm } from "../rendu/preparer";
import { sourcesDuFilm } from "./demande";
import { appliquerStyle, styleDe, type Direction, type Directions, type Style } from "./directions-pur";
import { controleParDefaut, extraireJson, type ControleMiseEnPage } from "./generer";

const FICHIER = "directions.json";
const NOMBRE = 3;
const APPELS = 2;

type Telecharger = (famille: string, dossier: string) => Promise<{ police: DA["police"]; source: string }>;
const telechargerParDefaut: Telecharger = async (f, d) => (await import("../etude/etudier")).telechargerPolice(f === "Figtree" ? "" : f, [], d);

const forme = proposition.omit({ ton: true }).extend({ nom: z.string().trim().min(2).max(40), raison: z.string().trim().min(5).max(160) });

export function lireDirections(dossier: string): Directions | null {
  const f = join(dossier, FICHIER);
  if (!existsSync(f)) return null;
  try {
    const v = JSON.parse(readFileSync(f, "utf8"));
    return Array.isArray(v?.choix) && v.avant ? v : null;
  } catch { return null; }
}

/** Style complet d'une proposition, ou une erreur qui dit pourquoi elle ne convient pas. */
async function enDirection(brut: unknown, da: DA, dossier: string, telecharger: Telecharger): Promise<Direction> {
  const { nom, raison, police: famille, ...couleurs } = forme.parse(brut);
  const { erreurs } = validerCharte({ ...couleurs, police: famille, ton: raison });
  if (couleurs.texteSecondaire && contraste(couleurs.texteSecondaire, couleurs.fond) < 4.5) erreurs.push("texte secondaire peu lisible sur le fond (contraste 4,5 au moins)");
  if (erreurs.length) throw new Error(`« ${nom} » : ${erreurs.join(" ; ")}`);
  let police = da.police;
  if (famille !== da.police?.famille) {
    const r = await telecharger(famille, dossier);
    if (r.source === "repli" && famille !== "Figtree") throw new Error(`« ${nom} » : police « ${famille} » absente de Google Fonts, ou trop commune`);
    police = r.police;
  }
  // Un logo sans pastille est lisible sur le fond actuel : il l'emporte avec lui quand le nouveau fond en est loin.
  const logoFond = da.logo ? (da.logoFond ?? (contraste(da.fond, couleurs.fond) > 1.5 ? da.fond : null)) : da.logoFond;
  return { nom, raison, style: { ...couleurs, police, logoFond } as Style };
}

const jumelles = (a: Style, b: Style) => a.fond === b.fond && a.accent === b.accent;

export async function proposerDirections(dossier: string, options: { appel?: Claude | AppelTexte; controle?: ControleMiseEnPage; telecharger?: Telecharger } = {}): Promise<Directions> {
  const { film: f } = preparerFilm(JSON.parse(readFileSync(join(dossier, "storyboard.json"), "utf8")));
  const controle = options.controle ?? controleParDefaut;
  const sources = sourcesDuFilm(dossier);
  const claude = commeClaude(options.appel ?? choisirClaude(dossier));
  const avant = styleDe(f.da);
  const { police, logoFond: _, ...actuelle } = avant;
  const choix: Direction[] = [];
  const passees = lireDirections(dossier)?.choix ?? []; // « 3 autres » : ne pas redonner celles d'avant
  const lint = join(dossier, "lint.json");
  let connus: Set<string> | null = null; // défauts du film tel qu'il est : ils ne tiennent pas au style proposé
  let lintDuFilm: string | null = null;
  let derniers: string[] = [];
  try {
    for (let n = 1; n <= APPELS && choix.length < NOMBRE; n++) {
      console.log(`directions visuelles : appel ${n}/${APPELS}…`);
      const refus: string[] = [];
      try {
        const deja = [...passees, ...choix].map((d) => `${d.nom} : fond ${d.style.fond}, accent ${d.style.accent}, police ${d.style.police?.famille}`);
        const texte = await appelerEtNoter(claude, "directions",
          { sources, nombre: NOMBRE - choix.length, deja, actuelle: JSON.stringify({ ...actuelle, police: police?.famille }), ...(derniers.length ? { refus: derniers.join("\n") } : {}) },
          { dossier, quoi: `directions visuelles (appel ${n})` });
        const brut = extraireJson(texte) as { directions?: unknown };
        if (!Array.isArray(brut.directions)) throw new Error("la réponse doit être un objet { \"directions\": [...] }");
        for (const x of brut.directions) {
          if (choix.length >= NOMBRE) break;
          try {
            const d = await enDirection(x, f.da, dossier, options.telecharger ?? telechargerParDefaut);
            if ([avant, ...[...passees, ...choix].map((c) => c.style)].some((s) => jumelles(s, d.style))) throw new Error(`« ${d.nom} » : direction déjà proposée`);
            if (!connus) {
              connus = new Set(await controle(dossier, f));
              lintDuFilm = existsSync(lint) ? readFileSync(lint, "utf8") : null;
            }
            const defauts = (await controle(dossier, { ...f, da: appliquerStyle(f.da, d.style) })).filter((m) => !connus!.has(m));
            if (defauts.length) throw new Error(`« ${d.nom} » : mise en page, ${defauts.join(" ; ")}`);
            choix.push(d);
          } catch (e) { refus.push(e instanceof z.ZodError ? z.prettifyError(e) : String((e as Error)?.message ?? e)); }
        }
      } catch (e) {
        if (estDefinitive(e)) { if (choix.length) break; throw e; }
        refus.push(String((e as Error)?.message ?? e));
      }
      derniers = refus;
      for (const r of refus) console.log(`  direction refusée : ${couperPhrase(r, 400)}`);
    }
  } finally {
    if (lintDuFilm !== null) writeFileSync(lint, lintDuFilm); // le contrôle du film, pas celui du dernier essai
  }
  if (!choix.length) throw new Error(`aucune direction valable : ${derniers.join(" ; ") || "réponse vide"}`);
  const r: Directions = { date: new Date().toISOString(), avant, choix };
  writeFileSync(join(dossier, FICHIER), JSON.stringify(r, null, 2));
  console.log(`${choix.length} direction${choix.length > 1 ? "s" : ""} à comparer`);
  return r;
}
