// Protocole entre l'aperçu du studio et le cadre (iframe) où tourne une scène libre (lot 0.4). Le cadre est une
// iframe `sandbox="allow-scripts"` sans `allow-same-origin` : origine opaque, ni accès à la page du studio, ni
// cookies, ni API (qui demande un jeton) ; sa page porte une CSP sans aucune connexion. Le studio lui envoie la scène
// et l'image à montrer, il répond quand l'image est faite. Pur : partagé par la page du studio, le cadre et l'API.
import type { Scene } from "../film/schema";

export const CHEMIN_CADRE = "/bac-a-sable/";
export const SCRIPT_CADRE = "/bac-a-sable/scene.js";
// Délai sans réponse du cadre après une image demandée : la scène est dite bloquée (boucle infinie).
export const DELAI_CADRE_MS = 4000;

type Libre = Extract<Scene, { type: "libre" }>;
export type Police = { famille: string; poids: string; donnees: ArrayBuffer };
export type SceneCadre = {
  s: Libre; largeur: number; hauteur: number; fps: number; images: number;
  // Contextes du film : DA (charte, famille de police), cadre de la scène, adresse des médias (« \u0000 » = chemin).
  da: Record<string, unknown>; cadre: Record<string, unknown>; modeleMedia: string; polices: Police[];
};
export type VersCadre = { ms: "scene"; scene: SceneCadre } | { ms: "image"; image: number };
export type DuCadre = { ms: "pret" } | { ms: "image-faite"; image: number } | { ms: "erreur"; erreur: string };

const objet = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);

// Message reçu du cadre : n'importe quoi peut arriver (le code de la scène peut poster ce qu'il veut) ; seuls ces
// trois messages passent, réduits à leurs champs, l'erreur tronquée. Le studio n'en fait qu'un affichage.
export function lireDuCadre(x: unknown): DuCadre | null {
  if (!objet(x)) return null;
  if (x.ms === "pret") return { ms: "pret" };
  if (x.ms === "image-faite" && Number.isInteger(x.image)) return { ms: "image-faite", image: x.image as number };
  if (x.ms === "erreur" && typeof x.erreur === "string") return { ms: "erreur", erreur: x.erreur.slice(0, 600) };
  return null;
}

// Message reçu par le cadre, du studio seulement (le cadre vérifie `event.source === parent`).
export function lireVersCadre(x: unknown): VersCadre | null {
  if (!objet(x)) return null;
  if (x.ms === "image" && Number.isInteger(x.image)) return { ms: "image", image: x.image as number };
  if (x.ms === "scene" && objet(x.scene) && objet(x.scene.s) && typeof x.scene.modeleMedia === "string") return { ms: "scene", scene: x.scene as SceneCadre };
  return null;
}

// En-têtes de la page du cadre : CSP sans connexion (fetch, XHR, WebSocket), scripts du cadre seulement (plus
// `new Function` du compilateur), images et médias du studio seulement (les polices arrivent en données), et
// `sandbox allow-scripts` aussi dans l'en-tête : la page reste sans origine même ouverte seule.
export function politiqueCadre(origine: string): string {
  return [
    "default-src 'none'",
    `script-src ${origine}${SCRIPT_CADRE} 'unsafe-eval'`,
    "style-src 'unsafe-inline'",
    `img-src ${origine}/media/ data: blob:`,
    `media-src ${origine}/media/ data: blob:`,
    "font-src data: blob:",
    "connect-src 'none'",
    "worker-src 'none'",
    "frame-src 'none'",
    "child-src 'none'",
    "object-src 'none'",
    "manifest-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "sandbox allow-scripts",
  ].join("; ");
}

export const PAGE_CADRE = `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><title>Scène libre</title>
<style>html,body{margin:0;padding:0;overflow:hidden;background:transparent}</style></head>
<body><div id="scene"></div><script src="${SCRIPT_CADRE}"></script></body></html>
`;
