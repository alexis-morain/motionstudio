// Textes natifs de l'app (menus, titres, boîtes de dialogue) en anglais, par leur texte français. Les pages ont le leur
// (app/pages/textes.js).
export const EN: Record<string, string> = {
  "Réglages de MotionStudio": "MotionStudio settings", "À propos de MotionStudio": "About MotionStudio", "Réglages…": "Settings…",
  "Masquer MotionStudio": "Hide MotionStudio", "Masquer les autres": "Hide Others", "Quitter MotionStudio": "Quit MotionStudio",
  "Fichier": "File", "Quitter": "Quit", "Édition": "Edit", "Annuler": "Cancel", "Rétablir": "Redo", "Couper": "Cut", "Copier": "Copy",
  "Coller": "Paste", "Tout sélectionner": "Select All", "Présentation": "View", "Recharger": "Reload", "Plein écran": "Full Screen",
  "Outils de développement": "Developer Tools", "Fenêtre": "Window", "MotionStudio ne démarre pas": "MotionStudio can't start", "Journal": "Log",
  "Copier aussi tes films dans ce dossier ?": "Copy your films to this folder too?",
  "Les originaux restent où ils sont. Sans copie, tes films actuels n'apparaissent plus dans le studio tant que tu n'es pas revenu à l'ancien dossier.":
    "The originals stay where they are. Without a copy, your current films no longer show in the studio until you switch back to the old folder.",
  "Copier mes films": "Copy my films", "Changer sans copier": "Switch without copying",
};
export const texteApp = (texte: string, langue: "fr" | "en"): string => (langue === "en" ? EN[texte] ?? texte : texte);
