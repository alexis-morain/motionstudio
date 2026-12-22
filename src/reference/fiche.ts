// Fiche de référence : Claude lit les images clés et décrit la structure ; la fiche devient une consigne de storyboard.
import type { PlanImage } from "./coupes";
// Branche Claude chargée à l'appel seulement : le prompt du storyboard (src/prompts) importe ce fichier, et doit se
// bâtir pour un navigateur (studio web, lot W7) sans tirer le disque.
import type { AppelTexte, Claude } from "../claude";
export { promptFiche } from "../prompts/fiche";

export const TRANSITIONS = ["rideau", "glissement", "gauche", "droite", "haut", "bas", "zoom-avant", "zoom-arriere"] as const;

export type FichePlan = { debut: number; fin: number; description: string; transition?: string };
export type Fiche = { accroche: string; plans: FichePlan[]; rythme: string; reste: string[]; remplace: string[] };

const sec = (n: number) => `${(Math.round(n * 10) / 10).toString().replace(".", ",")} s`;

// La fiche par la branche Claude du projet (locale : images lues par Read ; clé ou Worker : images jointes).
export async function analyserReference(plans: PlanImage[], appel?: Claude | AppelTexte, dossier?: string): Promise<Fiche> {
  const { appelerEtNoter, choisirClaude, commeClaude } = await import("../claude");
  const claude = commeClaude(appel ?? choisirClaude(dossier));
  return extraireFiche(await appelerEtNoter(claude, "fiche", { plans }, { dossier, quoi: "fiche du film de référence" }));
}

// Pure : trouve et valide l'objet JSON dans la réponse de Claude.
export function extraireFiche(texte: string): Fiche {
  const a = texte.indexOf("{"), b = texte.lastIndexOf("}");
  if (a < 0 || b <= a) throw new Error("la réponse ne contient pas de fiche JSON");
  let o: any;
  try { o = JSON.parse(texte.slice(a, b + 1)); } catch { throw new Error("fiche JSON illisible"); }
  if (!Array.isArray(o.plans) || o.plans.length === 0) throw new Error("fiche sans plans");
  const liste = (v: unknown) => (Array.isArray(v) ? v.map(String) : []);
  return {
    accroche: String(o.accroche ?? ""),
    plans: o.plans.map((p: any) => ({
      debut: Number(p.debut) || 0, fin: Number(p.fin) || 0, description: String(p.description ?? ""),
      ...(p.transition ? { transition: String(p.transition) } : {}),
    })),
    rythme: String(o.rythme ?? ""), reste: liste(o.reste), remplace: liste(o.remplace),
  };
}

// Pure : la fiche en reference.md.
export function ficheEnMarkdown(f: Fiche): string {
  const plans = f.plans.map((p, i) =>
    `${i + 1}. ${sec(p.debut)} → ${sec(p.fin)} (${sec(p.fin - p.debut)}) : ${p.description}${p.transition ? ` — transition : ${p.transition}` : ""}`).join("\n");
  const puces = (l: string[]) => (l.length ? l.map((x) => `- ${x}`).join("\n") : "- (rien)");
  return `# Fiche de référence

## Accroche
${f.accroche}

## Plans
${plans}

## Rythme
${f.rythme}

## Ce qui reste (structure, rythme)
${puces(f.reste)}

## Ce qui se remplace (marque, textes, images)
${puces(f.remplace)}
`;
}

// Pure : consigne à ajouter au prompt du storyboard. Seules les transitions du moteur sont citées.
export function consigneStoryboard(f: Fiche): string {
  const lignes = f.plans.map((p, i) => {
    const t = p.transition && (TRANSITIONS as readonly string[]).includes(p.transition) ? `, transition d'entrée de la scène suivante : ${p.transition}` : "";
    return `${i + 1}. durée cible ${sec(p.fin - p.debut)} : ${p.description}${t}`;
  }).join("\n");
  return `FILM DE RÉFÉRENCE : reprends sa structure avec la marque du projet.
Accroche de la référence : ${f.accroche}
Fais ${f.plans.length} scènes, dans cet ordre, avec ces durées cibles (à ±20 %) :
${lignes}
Rythme : ${f.rythme}
Garde : ${f.reste.join(" ; ") || "la structure et le rythme"}.
Remplace par le contenu du projet : ${f.remplace.join(" ; ") || "marque, textes, images"}.
Transitions admises : ${TRANSITIONS.join(", ")}.`;
}
