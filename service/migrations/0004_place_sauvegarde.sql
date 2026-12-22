-- Place de sauvegarde R2 occupée par compte (lot W3, retour du checker) : tenue à chaque écriture et retrait, par une
-- mise à jour conditionnelle (comme le grand livre), au lieu de lister tout le compte dans R2 à chaque envoi.
CREATE TABLE place_sauvegarde (
  compte TEXT PRIMARY KEY,
  octets INTEGER NOT NULL DEFAULT 0 CHECK (octets >= 0)
);
