-- Envois en R2 (lot 1.5) : films partagés par lien (90 jours) et dossiers de travail envoyés (30 jours). L'objet vit
-- dans le compartiment PARTAGES sous envois/<id>/… ; la ligne dit à qui il est, jusqu'à quand, et s'il a été retiré.
-- `filigrane` : le compte était au forfait gratuit à l'envoi (la page de partage ajoute alors sa mention).
CREATE TABLE envois (
  id TEXT PRIMARY KEY,
  compte TEXT NOT NULL REFERENCES comptes(id),
  type TEXT NOT NULL CHECK (type IN ('rendu', 'dossier')),
  titre TEXT NOT NULL DEFAULT '',
  octets INTEGER NOT NULL,
  empreinte TEXT NOT NULL,
  filigrane INTEGER NOT NULL DEFAULT 0,
  cree TEXT NOT NULL,
  expire TEXT NOT NULL,
  retire TEXT,
  purge TEXT
);
CREATE INDEX envois_compte ON envois (compte, type, expire);
CREATE INDEX envois_expire ON envois (purge, expire);

-- Place occupée par les envois d'un compte (rendus et dossiers), tenue comme celle des sauvegardes : réservée par une
-- mise à jour conditionnelle avant l'écriture, rendue au retrait, à la purge et sur échec (retour du checker, point 5).
CREATE TABLE place_partages (
  compte TEXT PRIMARY KEY,
  octets INTEGER NOT NULL DEFAULT 0 CHECK (octets >= 0)
);
