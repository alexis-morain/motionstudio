// Validation de la charte proposée pour un projet sans site (lot 2.3), pure (lot W7) : partagée par le moteur
// (charte-sujet.ts) et le studio web.
import { z } from "zod";
import { da } from "../film/schema";
import { contraste } from "./couleurs";

export const proposition = da.pick({ fond: true, texte: true, accent: true, surface: true, bordure: true, texteSecondaire: true, rayon: true, ombre: true, palette: true })
  .extend({ police: z.string().trim().min(2).max(40).describe("Nom exact d'une police de Google Fonts"), ton: z.string().trim().min(5).max(200) });
export type PropositionCharte = z.infer<typeof proposition>;

export function validerCharte(brut: unknown): { charte?: PropositionCharte; erreurs: string[] } {
  const r = proposition.safeParse(brut);
  if (!r.success) return { erreurs: [z.prettifyError(r.error)] };
  const c = r.data;
  const erreurs: string[] = [];
  if (contraste(c.texte, c.fond) < 7) erreurs.push(`contraste texte/fond de ${contraste(c.texte, c.fond).toFixed(1)}, 7 au moins`);
  if (contraste(c.accent, c.fond) < 2.5) erreurs.push(`accent trop proche du fond (contraste ${contraste(c.accent, c.fond).toFixed(1)}, 2,5 au moins)`);
  if (c.surface && contraste(c.texte, c.surface) < 7) erreurs.push("texte peu lisible sur la surface des cartes (contraste 7 au moins)");
  return { charte: c, erreurs };
}

