// Coûts d'un film, partie pure (lot W7) : schéma de couts.json, ajout d'une ligne, plafonds. Partagée par le moteur
// (couts.ts, disque) et le studio web (src/stockage/couts.ts, OPFS).
import { z } from "zod";
import { preferences } from "./preferences-commun";

export const POSTES = ["musique", "images", "claude", "voix"] as const;
export type Poste = (typeof POSTES)[number];

const ligne = z.object({
  date: z.string(),
  quoi: z.string(),
  poste: z.enum(POSTES),
  fournisseur: z.string(),
  cout: z.number().min(0),
  // false : le coût n'est pas connu (pas de prix pour ce modèle) ; cout vaut alors 0 sans vouloir dire « gratuit ».
  coutConnu: z.boolean().optional(),
  // Appel payé à l'appel (clé API, fournisseur en ligne) : son identifiant, posé par claude/plafond.ts. Seules ces lignes
  // comptent dans le plafond du modèle ; absent : abonnement, modèle local, service, ou ligne d'avant ce champ.
  appelPaye: z.string().optional(),
  devise: z.string(),
  // Appels à Claude (lot 0.1 de l'app publique) : route, modèle et jetons comptés.
  route: z.string().optional(),
  modele: z.string().optional(),
  jetons: z.object({ entree: z.number(), sortie: z.number(), cacheLecture: z.number().optional(), cacheEcriture: z.number().optional() }).optional(),
});
// provenance : note d'une copie de film (ms copier), gardée d'une écriture à l'autre.
const couts = z.object({ postes: z.array(ligne), provenance: z.string().optional() });

export type LigneCout = z.infer<typeof ligne>;
export type Couts = z.infer<typeof couts>;

/** Plafonds par film, fixés par Alexis le 7/12. Les postes absents n'ont pas de plafond. */
export const PLAFONDS: Partial<Record<Poste, { max: number; devise: string }>> = {
  musique: { max: 0.25, devise: "USD" },
  images: { max: 0.5, devise: "EUR" },
};

/** Plafond d'un poste par film : celui réglé par l'utilisateur, sinon PLAFONDS ; null : sans plafond (réglé à 0, ou poste sans plafond). */
export function plafondDuPoste(poste: Poste): { max: number; devise: string } | null {
  const defaut = PLAFONDS[poste];
  if (!defaut) return null;
  const regle = preferences().plafonds?.[poste as "musique" | "images"];
  return regle === undefined ? defaut : regle === 0 ? null : { ...defaut, max: regle };
}

/** Contenu de couts.json lu ; fichier abîmé ou absent : aucune ligne (on repart de zéro plutôt que de bloquer un film). */
export function lireCoutsTexte(texte: string | null): Couts {
  if (texte === null) return { postes: [] };
  try {
    const r = couts.safeParse(JSON.parse(texte));
    return r.success ? r.data : { postes: [] };
  } catch {
    return { postes: [] };
  }
}

export function ajouterPoste(c: Couts, l: Omit<LigneCout, "date"> & { date?: string }): Couts {
  return { ...c, postes: [...c.postes, { ...l, date: l.date ?? new Date().toISOString() }] };
}

/** couts.json d'une copie ou d'un export de film : aucune ligne, la provenance dit ce que l'original avait dépensé. */
export function coutsDeCopie(origine: Couts, source: string, nature: "copie" | "export" = "copie"): Couts {
  const somme = (devise: string) => origine.postes.filter((p) => p.devise === devise).reduce((s, p) => s + p.cout, 0);
  const depenses = [...new Set(origine.postes.map((p) => p.devise))].map((d) => `${somme(d).toFixed(2).replace(".", ",")} ${d}`).join(" et ") || "aucune";
  // Copie d'une copie : la provenance de la source (son original et ses dépenses) reste au bout de la chaîne.
  const chaine = origine.provenance ? ` ; la source était elle-même ${origine.provenance.startsWith("export") ? "un" : "une"} ${origine.provenance}` : "";
  return { provenance: `${nature} de ${source} le ${new Date().toISOString().slice(0, 10)} ; dépenses de l'original (${depenses}) non recomptées ici${chaine}`, postes: [] };
}

export function cumul(c: Couts, poste: Poste): number {
  return c.postes.filter((p) => p.poste === poste).reduce((s, p) => s + p.cout, 0);
}

// Tolérance de 1e-9 : 3 × 0,08 + 0,01 doit valoir 0,25 malgré les flottants.
export function peutDepenser(c: Couts, poste: Poste, cout: number): boolean {
  const plafond = plafondDuPoste(poste);
  return !plafond || cumul(c, poste) + cout <= plafond.max + 1e-9;
}

export function verifierPlafond(c: Couts, poste: Poste, cout: number): void {
  if (peutDepenser(c, poste, cout)) return;
  const p = plafondDuPoste(poste)!;
  throw new Error(
    `plafond de ${p.max} ${p.devise} par film atteint pour « ${poste} » (déjà ${cumul(c, poste).toFixed(2)}, appel de ${cout.toFixed(2)})`,
  );
}
