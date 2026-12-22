-- Demandes d'invitation à la bêta, posées par le formulaire de la page publique (POST /v1/beta).
-- Une ligne par adresse (en minuscules) : une nouvelle demande met à jour la précédente.
CREATE TABLE beta (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  systeme TEXT NOT NULL CHECK (systeme IN ('mac', 'windows')),
  usage TEXT NOT NULL DEFAULT '',
  langue TEXT NOT NULL CHECK (langue IN ('fr', 'en')),
  ip TEXT NOT NULL DEFAULT '',
  cree TEXT NOT NULL,
  mis_a_jour TEXT NOT NULL,
  demandes INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX beta_ip_cree ON beta (ip, cree);
