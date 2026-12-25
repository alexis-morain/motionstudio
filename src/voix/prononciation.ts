// Lexique de prononciation (premier usage, défaut 5) : « SaaS » lu « SAS », « freelances » lu « frilances » par
// Thomas. Le fichier `prononciation.txt` (une entrée par ligne, « mot = lecture ») est appliqué au seul texte envoyé à la
// synthèse ; sous-titres et storyboard gardent le texte écrit.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { RACINE } from "../chemins";
import "../preferences"; // prononciations de l'utilisateur
import { avecPrononciations, lireLexique, type Lexique } from "./prononciation-pure";

export * from "./prononciation-pure";
export const FICHIER_LEXIQUE = join(RACINE, "src/voix/prononciation.txt");

export const lexiqueFourni = (fichier = FICHIER_LEXIQUE): Lexique => (existsSync(fichier) ? lireLexique(readFileSync(fichier, "utf8")) : []);

/** Lexique appliqué aux voix : celui de l'utilisateur (Réglages › Voix), puis celui fourni. */
export const lexiqueParDefaut = (fichier = FICHIER_LEXIQUE): Lexique => avecPrononciations(lexiqueFourni(fichier));
