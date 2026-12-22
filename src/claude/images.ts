// Images d'une route lues sur le disque du client, prêtes à joindre à un message (clé personnelle, Worker).
import { readFileSync } from "node:fs";
import { extname } from "node:path";
import { imagesDe, type DonneesRoutes, type Route } from "../prompts";
import type { ImageJointe } from "./messages";

const TYPES: Record<string, ImageJointe["type"]> = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif" };

export function imagesJointes<R extends Route>(route: R, donnees: DonneesRoutes[R]): ImageJointe[] {
  return imagesDe(route, donnees).map((chemin) => {
    const type = TYPES[extname(chemin).toLowerCase()];
    if (!type) throw new Error(`image ${chemin} : format non pris en charge (png, jpg, webp, gif)`);
    return { type, base64: readFileSync(chemin).toString("base64") };
  });
}
