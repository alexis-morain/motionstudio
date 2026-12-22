// Prompt de la fiche d'un film de référence (lot 5.6). Pur : partagé par le moteur et le service.
import type { PlanImage } from "../reference/coupes";
import { TRANSITIONS } from "../reference/fiche";
import type { ModeImages } from "./libre";
import { consigneLangue, langueValide, type AvecLangueInterface } from "./langue-interface";
import type { LangueInterface } from "../i18n/langue";

const sec = (n: number) => `${(Math.round(n * 10) / 10).toString().replace(".", ",")} s`;

export type DonneesFiche = { plans: PlanImage[] } & AvecLangueInterface;

export function promptFiche(plans: PlanImage[], mode: ModeImages = "lecture", langue?: LangueInterface): string {
  const liste = plans.map((p, i) => `- Plan ${i + 1} : ${sec(p.debut)} à ${sec(p.fin)} (${sec(p.fin - p.debut)}), image clé : ${mode === "lecture" ? p.image : `image ${i + 1} jointe`}`).join("\n");
  return `Tu analyses une vidéo de référence pour en reprendre la structure avec une autre marque.
${mode === "lecture" ? "Lis chaque image clé avec l'outil Read, puis décris la vidéo." : "Regarde chaque image clé jointe, puis décris la vidéo."}

Plans détectés (coupes automatiques) :
${liste}

Réponds par UN objet JSON, sans texte autour, de la forme :
{"accroche": "comment la vidéo accroche dans les premières secondes",
 "plans": [{"debut": 0, "fin": 2.5, "description": "ce qu'on voit et dit, une phrase", "transition": "transition vers le plan suivant"}],
 "rythme": "lecture du rythme (durée moyenne des plans, accélérations)",
 "reste": ["ce qu'on garde : structure, rythme, ordre..."],
 "remplace": ["ce qu'on remplace : marque, textes, images..."]}

Un élément de "plans" par plan détecté, dans l'ordre, avec les mêmes bornes en secondes.
"transition" prend UNE valeur parmi : ${TRANSITIONS.join(", ")} ; si la vidéo coupe sec, omets le champ.
${langueValide(langue) && langue !== "fr" ? `${consigneLangue(langue, "Écris les textes de la fiche").trim()} Style clair, sans formules creuses.` : "Français clair, sans formules creuses."}`;
}
