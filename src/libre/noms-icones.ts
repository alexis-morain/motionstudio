// Noms des pictos du kit, sans React : le schéma du film les valide (scène « étapes »).
export const NOMS_ICONES = [
  "recherche", "maison", "utilisateur", "equipe", "reglages", "cloche", "calendrier", "horloge", "message", "mail", "coeur", "etoile", "coche", "croix", "plus", "fleche", "graphique", "courbe", "dossier", "document", "fichier", "panier", "cadenas", "eclair", "globe", "lieu", "lien", "telechargement", "lecture", "telephone", "ia",
] as const;
export type NomIcone = (typeof NOMS_ICONES)[number];
