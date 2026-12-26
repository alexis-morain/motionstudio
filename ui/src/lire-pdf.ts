// Texte d'un fichier choisi dans « Nouveau film » (lot C4). pdf.js (1,8 Mo) n'est chargé qu'au premier PDF.
import { ARTICLE_MAX, nettoyerTexte } from "../../src/etude/article";
import { texteDuPdf, type Pdfjs, type TextePdf } from "../../src/etude/pdf";

const TAILLE_MAX = 50 * 1024 * 1024;

export async function lireFichierTexte(f: File): Promise<TextePdf> {
  if (f.size > TAILLE_MAX) throw new Error("fichier trop lourd : 50 Mo au plus");
  if (!/\.pdf$/i.test(f.name) && f.type !== "application/pdf") {
    const texte = nettoyerTexte(await f.text());
    return { texte: texte.slice(0, ARTICLE_MAX), pages: 0, coupe: texte.length > ARTICLE_MAX };
  }
  const [pdfjs, { default: Travailleur }] = await Promise.all([import("pdfjs-dist/legacy/build/pdf.mjs"), import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker")]);
  const travailleur = new Travailleur();
  try {
    pdfjs.GlobalWorkerOptions.workerPort = travailleur;
    return await texteDuPdf(pdfjs as unknown as Pdfjs, new Uint8Array(await f.arrayBuffer()));
  } finally { travailleur.terminate(); }
}
