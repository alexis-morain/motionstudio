-- Taille sauvegardée de chaque fichier (second retour du checker) : la place du compte change de la différence avec
-- la taille enregistrée, lue dans la même transaction ; deux envois simultanés du même fichier comptent une fois.
CREATE TABLE fichiers_sauvegarde (
  compte TEXT NOT NULL,
  cle TEXT NOT NULL, -- <projet>/<chemin>
  taille INTEGER NOT NULL CHECK (taille >= 0),
  PRIMARY KEY (compte, cle)
);
