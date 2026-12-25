// Sponsors du projet, affichés sur la page Crédits du studio. La liste vient de GitHub Sponsors, sponsors publics
// seulement, écrite par `bun scripts/sponsors.ts` : le studio n'interroge jamais GitHub, il montre ce fichier.
import liste from "./sponsors.json";
import { z } from "zod";

export const sponsor = z.object({
  nom: z.string().min(1).max(80),
  lien: z.string().regex(/^https:\/\/github\.com\/[A-Za-z0-9-]+$/),
});
export type Sponsor = z.infer<typeof sponsor>;

export const SPONSORS: Sponsor[] = z.array(sponsor).parse(liste);

type Reponse = { data?: { user?: { sponsorshipsAsMaintainer?: { nodes?: ({ privacyLevel?: string; sponsorEntity?: { login?: string; name?: string | null } | null } | null)[] } } } };
/** Réponse de l'API GitHub vers la liste : un sponsor privé n'y entre jamais, même si l'API le renvoie. */
export function depuisGitHub(r: Reponse): Sponsor[] {
  const noeuds = r.data?.user?.sponsorshipsAsMaintainer?.nodes;
  if (!noeuds) throw new Error("réponse de GitHub sans liste de sponsors");
  return noeuds.flatMap((n) => (n?.privacyLevel === "PUBLIC" && n.sponsorEntity?.login
    ? [sponsor.parse({ nom: (n.sponsorEntity.name || n.sponsorEntity.login).slice(0, 80), lien: `https://github.com/${n.sponsorEntity.login}` })] : []));
}
