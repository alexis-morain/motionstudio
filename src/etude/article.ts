// Article collé ou PDF comme point de départ d'un film (lot C4). Pur : partagé par le studio local et le studio web. Le
// texte entre dans etude.json (« article ») et dans texteSource, qui sert déjà de source à tous les contrôles de chiffres.
export type Article = { nom: string; texte: string };

/** Même borne que le texte relevé sur un site (releve.ts) : environ 5 000 jetons par essai de storyboard. */
export const ARTICLE_MAX = 20_000;
const ARTICLE_MIN = 40;

export const nettoyerTexte = (t: string) =>
  t.replace(/\r\n?/g, "\n").replace(/[^\S\n]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();

export function lireArticle(brut: unknown): Article | null {
  if (!brut || typeof brut !== "object") return null;
  const { nom, texte } = brut as Record<string, unknown>;
  const propre = nettoyerTexte(typeof texte === "string" ? texte : "").slice(0, ARTICLE_MAX).trim();
  if (propre.length < ARTICLE_MIN) throw new Error("article trop court : colle au moins une ou deux phrases");
  return { nom: typeof nom === "string" ? nom.trim().slice(0, 120) : "", texte: propre };
}

/** Sujet donné au choix de la charte : le brief et le début de l'article suffisent. */
export const sujetDeLEtude = (e: { texteSource: string; article?: Article | null }) => (e.article ? e.texteSource.slice(0, 3000) : e.texteSource);
