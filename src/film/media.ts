import { createContext, useContext } from "react";
import { staticFile } from "remotion";

// Résolution des fichiers d'un film (captures, polices, logo, vidéos, musique).
// Au rendu : staticFile (le dossier du film est le public/). Dans l'aperçu du studio : une URL du serveur local.
export const MediaContexte = createContext<(chemin: string) => string>(staticFile);
export const useMedia = () => useContext(MediaContexte);
