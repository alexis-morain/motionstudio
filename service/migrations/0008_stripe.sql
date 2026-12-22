-- Stripe (lot 1.2). Quatre choses :
--  1. le grand livre apprend le mouvement « retrait » (crédits repris après un remboursement) ; SQLite ne modifie pas un
--     CHECK : la table est refaite à l'identique avec le type en plus (aucune clé étrangère ne la référence) ;
--  2. stripe_clients : client Stripe d'un compte (créé par le premier paiement, relu pour le portail et les recharges) ;
--  3. stripe_evenements : un événement Stripe n'est traité qu'une fois (identifiant d'événement) ;
--  4. stripe_paiements : ce qui a été crédité pour un paiement (facture ou recharge), pour reprendre les crédits d'un
--     remboursement au prorata, une seule fois par montant remboursé.

CREATE TABLE mouvements_neuf (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  compte TEXT NOT NULL REFERENCES comptes(id),
  cle TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('ajout', 'reserve', 'remboursement', 'retrait')),
  credits INTEGER NOT NULL,
  motif TEXT NOT NULL DEFAULT '',
  date TEXT NOT NULL,
  UNIQUE (compte, cle, type)
);
INSERT INTO mouvements_neuf (id, compte, cle, type, credits, motif, date) SELECT id, compte, cle, type, credits, motif, date FROM mouvements;
DROP TABLE mouvements;
ALTER TABLE mouvements_neuf RENAME TO mouvements;

CREATE TABLE stripe_clients (
  client TEXT PRIMARY KEY,
  compte TEXT NOT NULL REFERENCES comptes(id),
  date TEXT NOT NULL
);
CREATE INDEX stripe_clients_compte ON stripe_clients (compte);

-- etat : « en_cours » pendant le traitement, « fait » une fois terminé ; un échec supprime la ligne (Stripe réessaie).
CREATE TABLE stripe_evenements (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  etat TEXT NOT NULL CHECK (etat IN ('en_cours', 'fait')),
  recu TEXT NOT NULL
);

-- Un paiement crédité : `cle` = identifiant de la facture (in_…) ou de la session de recharge (cs_…). `intention` et
-- `charge` relient un remboursement (charge.refunded) à ce crédit ; `retire` = crédits déjà repris.
CREATE TABLE stripe_paiements (
  cle TEXT PRIMARY KEY,
  compte TEXT NOT NULL REFERENCES comptes(id),
  genre TEXT NOT NULL CHECK (genre IN ('abonnement', 'recharge')),
  credits INTEGER NOT NULL,
  montant INTEGER NOT NULL,
  client TEXT NOT NULL DEFAULT '',
  intention TEXT NOT NULL DEFAULT '',
  charge TEXT NOT NULL DEFAULT '',
  retire INTEGER NOT NULL DEFAULT 0,
  date TEXT NOT NULL
);
CREATE INDEX stripe_paiements_intention ON stripe_paiements (intention);
CREATE INDEX stripe_paiements_client ON stripe_paiements (client, montant);
