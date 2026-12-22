-- Forfaits (lot 1.3) : forfait du compte, jusqu'à quand il vaut, d'où il vient. Sans abonnement : « decouverte ».
-- Un abonnement Stripe (lot 1.2) posera ces colonnes par poserForfait (service/src/forfaits.ts), clé = identifiant de
-- l'abonnement ; à son terme (forfait_jusqua passé), le compte redevient « decouverte ».
ALTER TABLE comptes ADD COLUMN forfait TEXT NOT NULL DEFAULT 'decouverte';
ALTER TABLE comptes ADD COLUMN forfait_jusqua TEXT;
ALTER TABLE comptes ADD COLUMN forfait_source TEXT NOT NULL DEFAULT '';
ALTER TABLE comptes ADD COLUMN forfait_reference TEXT NOT NULL DEFAULT '';

-- Changements de forfait, un par ligne (trace pour le support et les litiges Stripe).
CREATE TABLE historique_forfaits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  compte TEXT NOT NULL REFERENCES comptes(id),
  forfait TEXT NOT NULL,
  jusqua TEXT,
  source TEXT NOT NULL,
  reference TEXT NOT NULL DEFAULT '',
  date TEXT NOT NULL
);
CREATE INDEX historique_forfaits_compte ON historique_forfaits (compte, date);

-- Crédits offerts une fois par adresse canonique (minuscules, sans +alias, sans points Gmail) : un alias de la même
-- boîte n'ouvre pas une seconde offre (retour du checker, point 6).
CREATE TABLE offres (
  adresse TEXT PRIMARY KEY,
  compte TEXT NOT NULL REFERENCES comptes(id),
  date TEXT NOT NULL
);

-- Appareils d'un compte (retour du checker, point 3) : clé publique Ed25519 tirée par l'installation, portée par le
-- jeton de forfait. Nombre borné par compte ; un appareil sans nouvelle depuis 30 jours ne compte plus.
CREATE TABLE appareils (
  compte TEXT NOT NULL REFERENCES comptes(id),
  cle TEXT NOT NULL,
  cree TEXT NOT NULL,
  vu TEXT NOT NULL,
  PRIMARY KEY (compte, cle)
);
CREATE INDEX appareils_compte_vu ON appareils (compte, vu);
