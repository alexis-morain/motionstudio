// Plafond de dépense du modèle d'IA, par film (projet.json « plafondModele », sinon MS_PLAFOND_FILM, sinon la préférence de l'utilisateur, sinon 2 USD ; 0 = sans
// plafond). Vérifié AVANT chaque appel payé à l'appel : une seule enveloppe autour de l'interface Claude, posée par
// choisirClaude (moteur) et claudeDuStudio (studio web). Une branche payée à l'appel se reconnaît à sa méthode `prevoir`
// (clé Anthropic, fournisseur en ligne) ; les autres (Claude Code, ChatGPT, MCP, service, Ollama, LM Studio) passent telles
// quelles. Le cumul ne compte que les lignes de couts.json qui portent `appelPaye`, l'identifiant posé ici. Pur : ni disque
// ni process.env.
import type { Couts, LigneCout } from "../couts-commun";
import { construirePrompt, imagesDe, type Route } from "../prompts";
import { preferences } from "../preferences-commun";
import { estimerJetonsEntree } from "./routes";
import { ErreurClaude, type Claude } from "./types";

export const PLAFOND_MODELE_DEFAUT = 2;

const invalide = (ou: string, v: unknown) => new ErreurClaude(
  `plafond du modèle d'IA invalide dans ${ou} : « ${typeof v === "string" ? v : JSON.stringify(v)} ». Mets un montant en dollars, 0 pour aucun plafond.`,
  { definitive: true, code: "plafond-invalide" });

const projetIllisible = () => new ErreurClaude("projet.json illisible : le plafond de dépense du film ne peut pas être lu", { definitive: true, code: "plafond-invalide" });

/** Plafond d'un film en USD ; 0 : sans plafond. Une valeur illisible ou négative est une erreur, jamais « sans plafond ». */
export function lirePlafond(projet: unknown, env?: string): number {
  const v = (projet as { plafondModele?: unknown } | null | undefined)?.plafondModele;
  if (v !== undefined) {
    if (typeof v !== "number" || !Number.isFinite(v) || v < 0) throw invalide("projet.json (plafondModele)", v);
    return v;
  }
  const e = env?.trim();
  if (!e) return preferences().plafonds?.modele ?? PLAFOND_MODELE_DEFAUT;
  if (!/^\d+(\.\d+)?$/.test(e)) throw invalide("MS_PLAFOND_FILM", e);
  return Number(e);
}

/** Contenu de projet.json (null : pas de projet). Abîmé, il ne fait pas oublier le plafond qu'il portait : erreur. */
export function lirePlafondTexte(projet: string | null, env?: string): number {
  if (projet === null) return lirePlafond(null, env);
  let p: unknown;
  try { p = JSON.parse(projet); }
  catch { throw projetIllisible(); }
  return lirePlafond(p, env);
}

const comptees = (c: Couts) => c.postes.filter((p) => p.appelPaye && p.devise === "USD");
/** Dépense du film en appels payés à l'appel, en USD. */
export const depenseModele = (c: Couts): number => comptees(c).reduce((s, p) => s + p.cout, 0);

/** Ce que le studio montre du plafond d'un film ; plafond null : réglage illisible, `erreur` le dit. */
export type EtatPlafond = { depense: number; inconnus: number; plafond: number | null; defaut: number | null; propre: boolean; erreur?: string };
export function etatPlafond(projet: string | null, couts: Couts, env?: string): EtatPlafond {
  const lire = (f: () => number) => { try { return { v: f() }; } catch (e) { return { v: null, erreur: (e as Error).message }; } };
  const { v: plafond, erreur } = lire(() => lirePlafondTexte(projet, env));
  let propre = false;
  try { propre = (JSON.parse(projet ?? "{}") as { plafondModele?: unknown } | null)?.plafondModele !== undefined; } catch { /* dit par `erreur` */ }
  // inconnus : appels payés dont le prix manque, la dépense est alors un minimum.
  return { depense: depenseModele(couts), inconnus: comptees(couts).filter((p) => p.coutConnu === false).length, plafond, defaut: lire(() => lirePlafond(null, env)).v, propre, ...(erreur ? { erreur } : {}) };
}

/** projet.json avec son nouveau plafond ; null : retour au plafond par défaut. Valeur invalide ou fichier illisible : erreur. */
export function reglerPlafond(projet: string | null, valeur: unknown): string {
  if (valeur !== null) lirePlafond({ plafondModele: valeur === undefined ? "" : valeur }); // absente : refusée, pas « défaut »
  let p: Record<string, unknown>;
  try { p = JSON.parse(projet ?? "{}"); } catch { throw projetIllisible(); }
  const { plafondModele: _, ...reste } = p;
  return JSON.stringify(valeur === null ? reste : { ...reste, plafondModele: valeur }, null, 2);
}

// Appels d'un film que ce processus (ou cette page) a lancés et que couts.json ne porte pas encore : réservés à leur coût
// estimé, puis comptés à leur coût réel jusqu'à ce que leur ligne soit lue dans le fichier.
type Suivi = { appels: Map<string, number>; averti: boolean; verrou: Promise<unknown> };
const nouveau = (): Suivi => ({ appels: new Map(), averti: false, verrou: Promise.resolve() });
const suivis = new Map<string, Suivi>();

/** Appels notés ailleurs que dans le film qui les a lancés (doublage : dans la copie) : ils n'y comptent plus. */
export function oublierAppels(lignes: { appelPaye?: string }[]): void {
  for (const { appelPaye } of lignes) if (appelPaye) for (const s of suivis.values()) s.appels.delete(appelPaye);
}

export type EtatFilm = { plafond: number; couts: Couts; autres?: number }; // autres : appels en cours dans d'autres processus
export type SourcePlafond = {
  film?: string; // clé du film (dossier, ou nom du projet web) ; absent : appels suivis pour ce seul Claude
  lire: () => { plafond: number; couts: Couts } | Promise<{ plafond: number; couts: Couts }>;
  // Moteur : contrôle et réservation d'un seul tenant pour tous les processus. `controle` rend le montant à réserver.
  partage?: { reserver: (id: string, controle: (lu: EtatFilm) => number) => void; regler: (id: string, cout: number | null) => void };
  journal: (m: string) => void;
  // Une réponse facturée mais inutilisable (vide) : aucun appelant ne la voit, sa ligne est notée ici.
  noter?: (l: Omit<LigneCout, "date">) => void | Promise<void>;
};

const RELEVER = "Relève-le dans le studio (Dépenses du film) ou par « plafondModele » dans projet.json.";
const usd = (v: number) => `${(v > 0 && v < 0.01 ? v.toFixed(4) : v.toFixed(2)).replace(".", ",")} $`;

export function avecPlafond(claude: Claude, source: SourcePlafond): Claude {
  const prevoir = claude.prevoir;
  if (!prevoir) return claude;
  let suivi = source.film === undefined ? nouveau() : suivis.get(source.film);
  if (!suivi) suivis.set(source.film!, (suivi = nouveau()));
  const s = suivi;

  // Lecture, contrôle et réservation d'un seul tenant par film : deux appels lancés ensemble se voient l'un l'autre.
  const reserver = (id: string, estime: number | null, modele: string): Promise<void> => {
    const controle = ({ plafond, couts, autres = 0 }: EtatFilm): number => {
      for (const p of comptees(couts)) s.appels.delete(p.appelPaye!);
      const depense = depenseModele(couts) + autres + [...s.appels.values()].reduce((a, b) => a + b, 0);
      if (estime === null) {
        // Appel impossible à estimer : on s'arrête dès que les coûts connus atteignent le plafond.
        if (plafond > 0 && depense >= plafond - 1e-9) {
          throw new ErreurClaude(`plafond de dépense du film atteint : ${usd(depense)} dépensés ou en cours, prix de ${modele} inconnu, plafond de ${usd(plafond)}. ${RELEVER}`,
            { definitive: true, code: "plafond-film" });
        }
        if (plafond > 0 && !s.averti) {
          s.averti = true;
          source.journal(`  avertissement : prix de ${modele} inconnu, le plafond de dépense du film ne compte que les coûts annoncés par le fournisseur`);
        }
        s.appels.set(id, 0);
        return 0;
      }
      // Tolérance de 1e-9, comme les autres plafonds (couts-commun.ts).
      if (plafond > 0 && depense + estime > plafond + 1e-9) {
        throw new ErreurClaude(`plafond de dépense du film atteint : ${usd(depense)} dépensés ou en cours, appel estimé à ${usd(estime)} au plus, plafond de ${usd(plafond)}. ${RELEVER}`,
          { definitive: true, code: "plafond-film" });
      }
      s.appels.set(id, estime);
      return estime;
    };
    const suite = s.verrou.then(async () => {
      if (source.partage) source.partage.reserver(id, controle);
      else controle(await source.lire());
    });
    s.verrou = suite.catch(() => {});
    return suite;
  };

  const regler = (id: string, cout: number | null) => {
    if (cout === null) s.appels.delete(id);
    else s.appels.set(id, cout);
    source.partage?.regler(id, cout);
  };

  return {
    ...claude,
    async appeler(route, donnees, o) {
      const p = await prevoir(route, o?.modele);
      const entree = estimerJetonsEntree(construirePrompt(route, donnees, "jointes"), imagesDe(route, donnees).length);
      const id = crypto.randomUUID();
      const estime = p.cout(entree);
      await reserver(id, estime, p.modele);
      try {
        const recu = await claude.appeler(route, donnees, o);
        // Aucun jeton annoncé : le fournisseur ne dit pas sa consommation, l'appel est compté à son coût au plus.
        const muet = !!estime && recu.cout === 0 && !(recu.jetons.entree + recu.jetons.sortie + (recu.jetons.cacheLecture ?? 0));
        const r = muet ? { ...recu, cout: estime } : recu;
        regler(id, r.cout);
        return { ...r, appelPaye: id };
      } catch (e) {
        const x = e instanceof ErreurClaude ? e : undefined;
        // Réponse perdue après l'envoi : peut-être facturée, comptée à son coût au plus.
        const f = x?.facture ?? (x?.perdue ? { modele: p.modele, jetons: { entree, sortie: 0 }, cout: estime ?? 0, ...(estime === null ? { coutConnu: false } : {}), fournisseur: "réponse perdue" } : undefined);
        if (!f) { regler(id, null); throw e; }
        regler(id, f.cout);
        await source.noter?.(ligneFacturee(route, f, id, x?.facture ? "réponse vide" : "réponse perdue, coût au plus"));
        throw e;
      }
    },
  };
}

const ligneFacturee = (route: Route, f: NonNullable<ErreurClaude["facture"]>, id: string, quoi: string): Omit<LigneCout, "date"> => ({
  quoi: `${route} (${quoi})`, poste: "claude", route, fournisseur: f.fournisseur, modele: f.modele, jetons: f.jetons, cout: f.cout,
  ...(f.coutConnu === false ? { coutConnu: false } : {}), appelPaye: id, devise: "USD",
});
