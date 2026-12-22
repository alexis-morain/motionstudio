// Langue de l'interface du studio (lot 1.4), local et web. Réglage gardé dans le navigateur (« ms-langue » : fr, en ou
// auto), sinon la langue du système. `tx()` donne les textes de la langue courante ; changer de langue remonte l'app
// (App.tsx, clé sur la langue), sans bibliothèque d'i18n. Les messages du moteur se traduisent à l'affichage (moteur.ts).
import { useEffect, useState } from "react";
import { choisirLangue, dateRelative, formaterDate, formaterMontant, formaterNombre, lireReglageLangue, type LangueInterface, type ReglageLangue } from "../../../src/i18n/langue";
import { traduireCredit, traduireLigneJournal, traduireMessage, traduireTravail } from "../../../src/i18n/moteur";
import { en } from "./en";
import { fr, type Textes } from "./fr";

const CLE = "ms-langue";

export function reglageLangue(): ReglageLangue {
  try { return lireReglageLangue(localStorage.getItem(CLE)); } catch { return "auto"; }
}

const languesSysteme = () => (typeof navigator === "undefined" ? [] : navigator.languages?.length ? navigator.languages : [navigator.language]);
let courante: LangueInterface = choisirLangue(reglageLangue(), languesSysteme());
const ecouteurs = new Set<(l: LangueInterface) => void>();
if (typeof document !== "undefined") document.documentElement.lang = courante;

export const langue = () => courante;
export const tx = (): Textes => (courante === "en" ? en : fr);

export function poserReglageLangue(r: ReglageLangue) {
  try { if (r === "auto") localStorage.removeItem(CLE); else localStorage.setItem(CLE, r); } catch { /* stockage refusé : pour cette page seulement */ }
  courante = choisirLangue(r, languesSysteme());
  document.documentElement.lang = courante;
  for (const f of ecouteurs) f(courante);
}

/** Langue courante, suivie : le composant se redessine quand elle change. */
export function useLangue(): LangueInterface {
  const [l, setL] = useState(courante);
  useEffect(() => { ecouteurs.add(setL); return () => { ecouteurs.delete(setL); }; }, []);
  return l;
}

// Formats et messages dans la langue courante.
export const nombre = (n: number, decimales?: number) => formaterNombre(n, courante, decimales);
export const secondes = (n: number) => formaterNombre(n, courante, 1);
export const montant = (n: number, devise: string) => formaterMontant(n, devise, courante);
export const dateCourte = (d: Date | string | number) => formaterDate(d, courante);
export const ilYa = (ms: number) => dateRelative(ms, courante);
export const message = (m: string) => traduireMessage(m, courante);
export const travail = (t: string) => traduireTravail(t, courante);
export const ligneJournal = (l: string) => traduireLigneJournal(l, courante);
export const credit = (c: string) => traduireCredit(c, courante);
export type { LangueInterface, ReglageLangue, Textes };
