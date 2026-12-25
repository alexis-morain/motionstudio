// Coûts d'un film : couts.json dans son dossier. Chaque appel payant (musique, images, Claude, voix) y écrit sa ligne,
// pour connaître le prix de revient d'un film ; les postes générés ont un plafond, vérifié AVANT l'appel. Partie pure
// (schéma, plafonds) dans couts-commun.ts, partagée avec le studio web. Plusieurs processus peuvent travailler sur le même
// film (studio, MCP, terminal) : lecture et écriture se font sous un verrou, et les appels payés en cours sont réservés
// dans un fichier à côté, pour que chaque processus compte aussi ceux des autres.
import "./preferences"; // plafonds réglés par l'utilisateur
import { Database } from "bun:sqlite";
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ajouterPoste, lireCoutsTexte, type Couts, type LigneCout } from "./couts-commun";

export { ajouterPoste, cumul, peutDepenser, PLAFONDS, plafondDuPoste, POSTES, verifierPlafond, type Couts, type LigneCout, type Poste } from "./couts-commun";

const VERROU = ".couts.sqlite";
const EN_COURS = ".couts-en-cours.json";
/** Fichier de travail des coûts (verrou, appels en cours, écriture inachevée) : ne suit jamais une copie du film. */
export const estTravailDesCouts = (nom: string): boolean => /^\.couts[.-]|^couts\.json\..*\.tmp$/.test(nom);

export function lireCouts(dossier: string): Couts {
  const f = join(dossier, "couts.json");
  return lireCoutsTexte(existsSync(f) ? readFileSync(f, "utf8") : null);
}

// Écrit à côté puis renommé : un lecteur ne voit jamais un fichier à moitié écrit.
function ecrire(fichier: string, contenu: unknown): void {
  const tmp = `${fichier}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(contenu, null, 2));
  renameSync(tmp, fichier);
}

export function ecrireCouts(dossier: string, c: Couts): void {
  ecrire(join(dossier, "couts.json"), c);
}

const ATTENTE_MS = 30_000;

/**
 * Exécute `f` seul à toucher aux coûts de ce film, tous processus confondus. `f` est synchrone et court. Le verrou est celui
 * de SQLite sur un fichier vide : le système le lève si le processus meurt, il n'y a donc jamais de verrou périmé à reprendre
 * (le reprendre à la main perdait des lignes quand deux processus le faisaient ensemble).
 */
function sousVerrou<T>(dossier: string, f: () => T): T {
  const db = new Database(join(dossier, VERROU), { create: true });
  try {
    db.run(`PRAGMA busy_timeout = ${ATTENTE_MS}`);
    try { db.run("BEGIN EXCLUSIVE"); } catch (e) {
      if (!/SQLITE_BUSY/.test(String((e as { code?: unknown }).code ?? ""))) throw e;
      throw new Error(`coûts du film verrouillés par un autre processus depuis ${ATTENTE_MS / 1000} s : réessaie`);
    }
    try { return f(); } finally { db.run("ROLLBACK"); }
  } finally { db.close(); }
}

type EnCours = Record<string, { cout: number; pid: number }>;
function lireEnCours(dossier: string): EnCours {
  try { return JSON.parse(readFileSync(join(dossier, EN_COURS), "utf8")) as EnCours; } catch { return {}; }
}
function ecrireEnCours(dossier: string, e: EnCours): void {
  const f = join(dossier, EN_COURS);
  if (Object.keys(e).length) ecrire(f, e);
  else rmSync(f, { force: true });
}
const vivant = (pid: number) => { try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === "EPERM"; } };

/** Ajoute des lignes à couts.json sans perdre celles d'un autre processus ; leurs réservations sont levées. */
export function noterCouts(dossier: string, ...lignes: Omit<LigneCout, "date">[]): void {
  if (!lignes.length) return;
  sousVerrou(dossier, () => {
    ecrireCouts(dossier, lignes.reduce((c, l) => ajouterPoste(c, l), lireCouts(dossier)));
    const e = lireEnCours(dossier);
    const notes = lignes.filter((l) => l.appelPaye && l.appelPaye in e);
    if (!notes.length) return;
    for (const l of notes) delete e[l.appelPaye!];
    ecrireEnCours(dossier, e);
  });
}

/**
 * Réserve un appel payé avant son envoi. `controle` reçoit les coûts notés et ce que les AUTRES processus ont en cours ; il
 * rend le montant à réserver, ou lève l'erreur de plafond (rien n'est alors réservé).
 */
export function reserverAppel(dossier: string, id: string, controle: (couts: Couts, autres: number) => number): void {
  sousVerrou(dossier, () => {
    const couts = lireCouts(dossier);
    const notes = new Set(couts.postes.map((p) => p.appelPaye));
    const e = Object.fromEntries(Object.entries(lireEnCours(dossier)).filter(([k, v]) => !notes.has(k) && vivant(v.pid)));
    const autres = Object.values(e).filter((v) => v.pid !== process.pid).reduce((s, v) => s + v.cout, 0);
    e[id] = { cout: controle(couts, autres), pid: process.pid };
    ecrireEnCours(dossier, e);
  });
}

/** Coût réel d'un appel réservé, en attendant sa ligne ; null : rien n'est dû, ou l'appel est noté ailleurs. */
export function reglerAppel(dossier: string, id: string, cout: number | null): void {
  if (!existsSync(join(dossier, EN_COURS))) return;
  sousVerrou(dossier, () => {
    const e = lireEnCours(dossier);
    if (!(id in e)) return;
    if (cout === null) delete e[id];
    else e[id].cout = cout;
    ecrireEnCours(dossier, e);
  });
}
