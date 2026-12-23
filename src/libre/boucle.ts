// Boucle d'écriture d'une scène libre (lot 1.3), sans disque (lot W7) : partagée par le moteur (generer.ts, fichiers
// sur le disque, aperçu Remotion) et par le studio web (OPFS, aperçu dans le cadre de rendu isolé). Une intention entre,
// un code TSX accepté sort :
//   intention + charte + format + KIT.md → Claude écrit props (JSON) et code (TSX)
//   → vérification (compilateur protégé), chiffres sourcés, mots bannis, texte en dur
//   → aperçu : images fixes à 20, 60 et 95 % (+ contrôle de mise en page sur le Mac), dans le format du film
//   → relecture visuelle par Claude sur ces images, en deux listes : défauts bloquants (refusent l'essai) et remarques
//     (rendues, n'empêchent rien) → fichier écrit.
// Toute erreur repart au modèle. À partir du 3e essai, le modèle peut simplifier une intention trop chargée (bloc
// ```intention, avec la raison) : la relecture juge alors la nouvelle intention. 4 essais : standard, standard, fort, fort
// (décision 1). Échec : repli sur le gabarit posé par le storyboard, s'il y en a un.
import { parQui } from "../claude/designation";
import { z } from "zod";
import { scene as schemaScene, type Film, type Format, type Scene } from "../film/schema";
import { chiffresNonSources, motsBannis } from "../storyboard/controles";
import { verifier } from "./compilateur";
import { promptLibre, type DonneesLibre, type EtudeLibre as Etude } from "../prompts/libre";
import type { Jetons, Niveau, ReponseClaude } from "../claude/types";
import { couperPhrase } from "../progres";
import { extraireJson } from "../storyboard/assembler";
import { etiquettesDeRemplissage, partDesSources } from "./sources";

export type Modele = Niveau;
export type ImageVue = { format: Format; part: number; chemin: string };
// Ce qu'un appel à Claude rend à la boucle : le texte, et de quoi noter le coût (modèle et jetons quand ils sont connus).
export type RetourClaude = { texte: string; cout: number; coutConnu?: boolean; modele?: string; jetons?: Jetons; fournisseur?: string; appelPaye?: string };
export type Outils = {
  // `donnees` : les données structurées de la route « libre », celles que reçoit la branche Claude (prompt compris).
  appel: (prompt: string, modele: Modele, donnees: DonneesLibre) => RetourClaude | Promise<RetourClaude>;
  apercu: (dossier: string, f: Film, index: number, essai: number, formats: Format[]) => Promise<{ images: ImageVue[]; defauts: string[]; erreurs: string[] }>;
  // Absente en mode MCP : la relecture visuelle revient au Claude du client, qui reçoit les images de l'aperçu.
  // `defauts` : les défauts bloquants ; `remarques` : le reste, qui ne refuse pas l'essai.
  relecture?: (images: ImageVue[], intention: string, modele: Modele) => Promise<{ ok: boolean; defauts: string[]; remarques?: string[] } & Omit<RetourClaude, "texte">>;
  // Branche « fournisseur » : le nom du modèle quand il ne lit pas les images (verifierCapacites dit « sauter »). La
  // relecture n'est alors pas faite, une ligne au journal le dit ; le contrôle de mise en page et le compilateur restent.
  relectureSautee?: () => Promise<string | null>;
  // Qui écrit (« Claude », « le modèle X (Ollama) ») pour nommer le bon modèle au journal ; absent : Claude.
  qui?: (modele: Modele) => Promise<string>;
  // Avertissement à écrire au journal avant la première écriture (modèle local, capacité code inconnue) ; jamais un refus.
  avertissement?: () => Promise<string | null>;
};
type Libre = Extract<Scene, { type: "libre" }>;

export const ESSAIS = 4;
export const modeleDeLEssai = (essai: number): Modele => (essai <= 2 ? "standard" : "fort");
const FORMATS: Format[] = ["16:9", "4:5", "1:1", "9:16"];

const MOTS_VIDES = new Set(["un", "une", "des", "le", "la", "les", "de", "du", "d", "l", "et", "a", "à", "en", "pour", "sur", "avec", "qui", "que", "son", "sa", "ses", "au", "aux", "the", "of"]);
export function slugIntention(intention: string): string {
  const mots = intention.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(" ");
  return mots.filter((m) => m.length > 1 && !MOTS_VIDES.has(m)).slice(0, 3).join("-") || "scene";
}

// Intention simplifiée par le modèle (bloc ```intention, permis à partir du 3e essai) : nouvelle intention et raison.
export function extraireIntention(texte: string): { intention: string; raison: string } | null {
  const bloc = texte.match(/```intention\s*\n([\s\S]*?)```/)?.[1];
  if (!bloc) return null;
  try {
    const o = JSON.parse(bloc) as { intention?: unknown; raison?: unknown };
    const intention = String(o.intention ?? "").trim();
    return intention.length >= 10 ? { intention, raison: String(o.raison ?? "").trim() || "sans raison donnée" } : null;
  } catch { return null; }
}

// Réponse du modèle : un bloc ```json (les props) et un bloc ```tsx (le code).
export function extraireCodeEtProps(texte: string): { code: string; props: Record<string, unknown> } {
  const code = texte.match(/```(?:tsx|jsx|typescript|ts)\s*\n([\s\S]*?)```/)?.[1];
  if (!code) throw new Error("réponse sans bloc ```tsx : rends les props dans un bloc ```json puis le code dans un bloc ```tsx");
  const json = texte.match(/```json\s*\n([\s\S]*?)```/)?.[1];
  let props: unknown = {};
  if (json) {
    try { props = JSON.parse(json); } catch (e) { throw new Error(`props illisibles (JSON invalide) : ${String(e).slice(0, 200)}`); }
  }
  if (!props || typeof props !== "object" || Array.isArray(props)) throw new Error("les props doivent être un objet JSON");
  return { code: code.trim() + "\n", props: props as Record<string, unknown> };
}

// arret : l'erreur définitive (quota, plafond du film) qui a arrêté la boucle ; l'appelant la relance telle quelle.
// aRelire : images de l'aperçu à regarder par le Claude du client quand la relecture lui revient (mode MCP).
export type ResultatLibre = { film: Film; reussi: boolean; essais: number; fichier?: string; texteEnDur?: string[]; erreur?: string; arret?: Error; aRelire?: string[]; remarques?: string[];
  intentionSimplifiee?: { avant: string; apres: string; raison: string } };

// Essai à partir duquel le modèle peut simplifier l'intention (après deux refus).
export const ESSAI_SIMPLIFICATION = 3;

// `modification` : une demande d'Alexis sur une scène déjà écrite (lot 3.1) ; le code actuel part avec la demande.
export type OptionsBoucle = {
  outils: Outils; contexte: { etude: Etude; brief: string };
  // Écrit le code accepté par les contrôles, avant l'aperçu (qui le lit) ; noter : une ligne de coût par appel.
  ecrireCode: (fichier: string, code: string) => void | Promise<void>;
  noter: (l: { quoi: string; route: string; fournisseur: string; modele?: string; jetons?: Jetons; cout: number; coutConnu?: boolean; appelPaye?: string }) => void | Promise<void>;
  // `dossier` : passé tel quel à l'aperçu (dossier du film sur le disque, nom du projet dans le studio web).
  dossier: string;
  formats?: Format[]; journal?: (m: string) => void; modification?: { demande: string; code: string };
};

export async function boucleSceneLibre(f: Film, index: number, o: OptionsBoucle): Promise<ResultatLibre> {
  const s = f.scenes[index];
  if (s?.type !== "libre") throw new Error(`la scène ${index + 1} n'est pas une scène libre`);
  const { outils, dossier } = o;
  const options = o;
  const journal = o.journal ?? ((m: string) => console.log(m));
  const ctx = o.contexte;
  const sources = `${ctx.etude.texteSource ?? ""} ${ctx.etude.titre ?? ""} ${ctx.etude.description ?? ""} ${ctx.brief}`;
  // Nom du fichier tiré de l'intention ; après une simplification, de l'intention retenue.
  const nomFichier = (intention: string) => `libres/${String(index + 1).padStart(2, "0")}-${slugIntention(intention)}.tsx`;
  let fichier = nomFichier(s.intention);
  const m = options.modification;
  const donnees: DonneesLibre = { film: f, index, etude: ctx.etude, brief: ctx.brief, ...(m ? { modification: m } : {}) };
  const noter = (quoi: string, route: string, r: Omit<RetourClaude, "texte">) =>
    o.noter({ quoi, route, fournisseur: r.fournisseur ?? "appel fourni", ...(r.modele ? { modele: r.modele } : {}), ...(r.jetons ? { jetons: r.jetons } : {}), cout: r.cout, ...(r.coutConnu === false ? { coutConnu: false } : {}), ...(r.appelPaye ? { appelPaye: r.appelPaye } : {}) });
  let relance: DonneesLibre["relance"];
  let derniere = "";
  const refus: string[] = []; // toutes les raisons, pour qu'un essai ne refasse pas une faute déjà signalée
  let aRelire: string[] = [];
  // Format du film d'abord ; les autres seulement s'ils sont demandés (la relecture des 4 formats triplait le temps).
  const formats: Format[] = [f.format, ...(options.formats ?? []).filter((x) => x !== f.format)];
  let remarques: string[] = [];
  let sc: Libre = s; // la scène, avec l'intention simplifiée s'il y en a une
  let simplification: ResultatLibre["intentionSimplifiee"];
  let sautee: string | null | undefined; // modèle sans vision (relecture sautée) ; undefined : pas encore demandé
  const avertissement = await outils.avertissement?.();
  if (avertissement) journal(`  scène libre ${index + 1} : avertissement : ${avertissement}`);
  for (let essai = 1; essai <= ESSAIS; essai++) {
    const modele = modeleDeLEssai(essai);
    const etape = (quoi: string) => journal(`  scène libre ${index + 1}, essai ${essai}/${ESSAIS} (${modele}) : ${quoi}…`);
    let code = "";
    try {
      etape(`écriture ${parQui(await outils.qui?.(modele) ?? "Claude")}`);
      const filmCourant = { ...f, scenes: f.scenes.map((x, i) => (i === index ? sc : x)) } as Film;
      const d: DonneesLibre = { ...donnees, film: filmCourant, ...(relance ? { relance: { ...relance, ...(essai >= ESSAI_SIMPLIFICATION && !simplification ? { simplifier: true } : {}) } } : {}) };
      const r = await outils.appel(promptLibre(d), modele, d);
      await noter(`scène libre ${index + 1}, écriture (essai ${essai}, ${modele})`, "libre", r);
      const nouvelle = essai >= ESSAI_SIMPLIFICATION && !simplification ? extraireIntention(r.texte) : null;
      if (nouvelle) {
        simplification = { avant: s.intention, apres: nouvelle.intention, raison: nouvelle.raison };
        sc = { ...sc, intention: nouvelle.intention };
        fichier = nomFichier(nouvelle.intention);
        journal(`  scène libre ${index + 1} : intention simplifiée en « ${nouvelle.intention} » (raison : ${nouvelle.raison})`);
      }
      const lu = extraireCodeEtProps(r.texte);
      code = lu.code;
      const v = verifier(code);
      if (v.erreurs.length) throw new Error(v.erreurs.join(" ; "));
      if (v.texteEnDur.length) throw new Error(`texte écrit dans le code : ${v.texteEnDur.map((t) => `« ${t} »`).join(", ")} ; mets-le dans les props`);
      const candidate = { ...sc, fichier, props: lu.props, code };
      const essaiFilm = { ...f, scenes: f.scenes.map((x, i) => (i === index ? candidate : x)) } as Film;
      const problemes = [
        ...chiffresNonSources({ ...essaiFilm, scenes: [candidate] } as Film, sources).map((n) => `le chiffre « ${n} » n'apparaît ni dans le site ni dans le brief`),
        ...motsBannis({ ...essaiFilm, scenes: [candidate] } as Film).map((m) => `mot banni : « ${m} »`),
        ...etiquettesDeRemplissage(lu.props, sources).map((t) => `étiquette de remplissage « ${t} » : recopie un nom réel des textes de la page ou du brief, sinon retire l'élément ou dis l'idée par une phrase des sources`),
      ];
      if (problemes.length) throw new Error(problemes.join(" ; "));
      await o.ecrireCode(fichier, code);
      etape(`aperçu (${formats.join(", ")})`);
      const a = await outils.apercu(dossier, essaiFilm, index, essai, formats);
      if (a.erreurs.length) throw new Error(`erreur à l'exécution : ${a.erreurs.join(" ; ")}`);
      if (a.defauts.length) throw new Error(`mise en page : ${a.defauts.join(" ; ")}`);
      if (outils.relecture && sautee === undefined) {
        sautee = (await outils.relectureSautee?.()) ?? null;
        if (sautee) journal(`  relecture visuelle sautée : le modèle ${sautee} ne lit pas les images ; le contrôle de mise en page reste`);
      }
      if (outils.relecture && !sautee) {
        etape("relecture visuelle");
        const rel = await outils.relecture(a.images, sc.intention, "standard");
        await noter(`scène libre ${index + 1}, relecture (essai ${essai})`, "relecture", rel);
        if (!rel.ok) throw new Error(`relecture visuelle : ${rel.defauts.join(" ; ") || "refusée sans raison donnée"}`);
        remarques = rel.remarques ?? [];
        for (const x of remarques) journal(`  remarque de la relecture (non bloquante) : ${x}`);
      } else if (!outils.relecture) {
        aRelire = a.images.map((x) => x.chemin);
        journal(`  relecture visuelle laissée au Claude du client : ${a.images.map((x) => x.chemin).join(", ")}`);
      }
      const part = partDesSources(lu.props, sources);
      journal(`  scène libre ${index + 1} acceptée (essai ${essai}, ${modele}) : ${fichier} ; textes repris des sources : ${part.repris}/${part.total}${part.absents.length ? ` (ailleurs : ${part.absents.slice(0, 6).map((t) => `« ${couperPhrase(t, 60)} »`).join(", ")})` : ""}`);
      const { code: _, ...sansCode } = candidate;
      return { film: { ...f, scenes: f.scenes.map((x, i) => (i === index ? sansCode : x)) } as Film, reussi: true, essais: essai, fichier, texteEnDur: v.texteEnDur, ...(aRelire.length ? { aRelire } : {}), ...(remarques.length ? { remarques } : {}), ...(simplification ? { intentionSimplifiee: simplification } : {}) };
    } catch (e) {
      // Quota atteint : les essais suivants échoueraient pareil ; la scène n'est pas jugée, rien n'est replié.
      if ((e as { quota?: boolean })?.quota) return { film: f, reussi: false, essais: essai, erreur: String((e as Error).message), arret: e as Error };
      derniere = e instanceof z.ZodError ? z.prettifyError(e) : String((e as Error)?.message ?? e);
      journal(`  scène libre ${index + 1}, essai ${essai}/${ESSAIS} (${modele}) refusé : ${couperPhrase(derniere, 400)}`);
      refus.push(`essai ${essai} : ${derniere.slice(0, 600)}`);
      relance = { precedents: refus.slice(0, -1), derniere, ...(code ? { code } : {}) };
    }
  }
  // Repli : le gabarit posé par le storyboard, s'il est valide ; sinon la scène reste à écrire. Une simplification tentée
  // reste dans le résultat et dans l'erreur : elle dit pourquoi l'intention de départ ne tenait pas.
  const trace = simplification ? { intentionSimplifiee: simplification } : {};
  const avecTrace = (m: string) => (simplification ? `${m} (intention simplifiée en « ${simplification.apres} », raison : ${simplification.raison})` : m);
  const repli = s.repli ? schemaScene.safeParse({ voix: s.voix, transition: s.transition, ...s.repli }) : null;
  if (repli?.success && repli.data.type !== "libre") {
    journal(`  scène libre ${index + 1} impossible après ${ESSAIS} essais : repli sur le gabarit « ${repli.data.type} »`);
    return { film: { ...f, scenes: f.scenes.map((x, i) => (i === index ? repli.data : x)) } as Film, reussi: false, essais: ESSAIS, erreur: avecTrace(derniere), ...trace };
  }
  return { film: f, reussi: false, essais: ESSAIS, erreur: avecTrace(`scène libre ${index + 1} impossible après ${ESSAIS} essais : ${derniere}`), ...trace };
}

export { FORMATS };

// Réponse de relecture : {"bloquants": [...], "remarques": [...]} ; l'essai passe sans bloquant. L'ancienne forme
// {"ok", "defauts"} reste lue (défauts = bloquants).
export function lireRelecture(texte: string): { ok: boolean; defauts: string[]; remarques: string[] } {
  const avis = extraireJson(texte) as { ok?: boolean; defauts?: unknown; bloquants?: unknown; remarques?: unknown };
  const liste = (x: unknown) => (Array.isArray(x) ? x.map(String).filter((t) => t.trim()) : []);
  if (Array.isArray(avis.bloquants)) {
    const bloquants = liste(avis.bloquants);
    return { ok: bloquants.length === 0, defauts: bloquants, remarques: liste(avis.remarques) };
  }
  return { ok: avis.ok === true, defauts: liste(avis.defauts), remarques: liste(avis.remarques) };
}

/** Relecture vue par la boucle : une réponse illisible refuse l'essai, et son coût est noté comme les autres. */
export function retourRelecture(r: ReponseClaude) {
  let avis: ReturnType<typeof lireRelecture>;
  try { avis = lireRelecture(r.texte); } catch (e) { avis = { ok: false, defauts: [`réponse illisible (${String((e as Error)?.message ?? e).slice(0, 200)})`], remarques: [] }; }
  return { ...avis, cout: r.cout, coutConnu: r.coutConnu, modele: r.modele, jetons: r.jetons, fournisseur: r.fournisseur, appelPaye: r.appelPaye };
}
