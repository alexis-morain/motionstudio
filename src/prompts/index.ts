// Prompts du moteur, par route. Module pur (ni disque, ni Bun, ni réseau) : le moteur l'importe pour les branches
// « locale » et « clé personnelle », le service Cloudflare (service/) l'importe pour construire lui-même le prompt en
// mode crédits, à partir des données structurées que l'app lui envoie. Une route = une action du moteur.
import type { Langue } from "../langue/langue";
import type { Film } from "../film/schema";
import { promptBibliotheque, type DonneesBibliotheque } from "./bibliotheque";
import { promptCharte, promptDirections, type DonneesCharte, type DonneesDirections } from "./charte";
import { promptTraduction } from "./doublage";
import { promptFiche, type DonneesFiche } from "./fiche";
import { consigneRelecture, promptLibre, type DonneesLibre, type DonneesRelecture, type ModeImages } from "./libre";
import { promptPost, type DonneesPost } from "./post";
import { promptRetouche, type DonneesRetouche } from "./retouche";
import { promptStoryboard, type DonneesStoryboard } from "./storyboard";
import { sansLangueInvalide } from "./langue-interface";

export type DonneesDoublage = { film: Film; source: Langue; cible: Langue; refus?: string };

export type DonneesRoutes = {
  storyboard: DonneesStoryboard;
  retouche: DonneesRetouche;
  libre: DonneesLibre;
  relecture: DonneesRelecture;
  doublage: DonneesDoublage;
  charte: DonneesCharte;
  directions: DonneesDirections;
  fiche: DonneesFiche;
  bibliotheque: DonneesBibliotheque;
  post: DonneesPost;
};
export type Route = keyof DonneesRoutes;
export const ROUTES_CLAUDE = ["storyboard", "retouche", "libre", "relecture", "doublage", "charte", "directions", "fiche", "bibliotheque", "post"] as const satisfies readonly Route[];

export type { DonneesBibliotheque, DonneesCharte, DonneesFiche, DonneesLibre, DonneesPost, DonneesRelecture, DonneesRetouche, DonneesStoryboard, ModeImages };

export function construirePrompt<R extends Route>(route: R, donnees: DonneesRoutes[R], mode: ModeImages = "lecture"): string {
  // Langue de l'interface validée ici, pour le moteur comme pour le service (données venues de l'app) : fr ou en, sinon retirée.
  const d = sansLangueInvalide(donnees) as DonneesRoutes[Route];
  switch (route) {
    case "storyboard": return promptStoryboard(d as DonneesStoryboard);
    case "retouche": return promptRetouche(d as DonneesRetouche);
    case "libre": return promptLibre(d as DonneesLibre);
    case "relecture": { const r = d as DonneesRelecture; return consigneRelecture(r.images, r.intention, mode, r.langueInterface); }
    case "doublage": { const r = d as DonneesDoublage; return promptTraduction(r.film, r.source, r.cible, r.refus); }
    case "charte": return promptCharte(d as DonneesCharte);
    case "directions": return promptDirections(d as DonneesDirections);
    case "fiche": return promptFiche((d as DonneesFiche).plans, mode, (d as DonneesFiche).langueInterface);
    case "bibliotheque": return promptBibliotheque(d as DonneesBibliotheque);
    case "post": return promptPost(d as DonneesPost);
  }
  throw new Error(`route Claude inconnue : ${String(route)}`);
}

// Images que la route montre à Claude, dans l'ordre du prompt : chemins sur le disque du client.
export function imagesDe<R extends Route>(route: R, donnees: DonneesRoutes[R]): string[] {
  if (route === "relecture") return (donnees as DonneesRelecture).images.map((i) => i.chemin);
  if (route === "fiche") return (donnees as DonneesFiche).plans.map((p) => p.image);
  return [];
}
