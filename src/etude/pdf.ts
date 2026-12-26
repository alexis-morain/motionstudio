// Texte d'un PDF (lot C4), lu dans la page par pdf.js : le fichier ne quitte pas l'ordinateur. Pur : pdf.js est passé par
// l'appelant (ui/src/lire-pdf.ts dans la page, la version « legacy » dans les tests).
import { ARTICLE_MAX, nettoyerTexte } from "./article";

type Morceau = { str?: string; hasEOL?: boolean };
type Page = { getTextContent: () => Promise<{ items: Morceau[] }>; cleanup: () => unknown };
export type Pdfjs = { getDocument: (o: { data: Uint8Array; verbosity: number }) => { promise: Promise<{ numPages: number; getPage: (n: number) => Promise<Page> }>; destroy: () => Promise<void> } };
export type TextePdf = { texte: string; pages: number; coupe: boolean };

// Les lignes d'un PDF sont celles de la mise en page : on les recolle, en gardant un paragraphe par page.
const recoller = (t: string) => t.replace(/(\p{L})-\n(?=\p{Ll})/gu, "$1").replace(/\s*\n\s*/g, " ");

export async function texteDuPdf(pdfjs: Pdfjs, octets: Uint8Array): Promise<TextePdf> {
  const tache = pdfjs.getDocument({ data: octets, verbosity: 0 });
  try {
    let doc: Awaited<typeof tache.promise>;
    try { doc = await tache.promise; } catch (e) {
      throw new Error((e as Error)?.name === "PasswordException" ? "ce PDF est protégé par un mot de passe" : "PDF illisible : fichier abîmé, ou autre chose qu'un PDF");
    }
    let texte = "", n = 0;
    while (n < doc.numPages && texte.length <= ARTICLE_MAX) {
      const page = await doc.getPage(++n);
      const { items } = await page.getTextContent();
      const lu = nettoyerTexte(recoller(items.map((x) => (x.str ?? "") + (x.hasEOL ? "\n" : "")).join("")));
      if (lu) texte += (texte ? "\n\n" : "") + lu;
      page.cleanup();
    }
    if (!texte) throw new Error("ce PDF ne contient pas de texte (c'est sans doute un scan) : colle le texte à la place");
    return { texte: texte.slice(0, ARTICLE_MAX).trim(), pages: doc.numPages, coupe: n < doc.numPages || texte.length > ARTICLE_MAX };
  } finally { await tache.destroy(); }
}
