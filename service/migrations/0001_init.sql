-- Service Motion-Studio (lot 0.2) : comptes, connexion par lien, sessions, grand livre des crédits, appels à Claude.
-- Le solde ne descend jamais sous zéro : contrainte CHECK et débit conditionnel (UPDATE ... WHERE solde >= ?).

CREATE TABLE comptes (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  solde INTEGER NOT NULL DEFAULT 0 CHECK (solde >= 0),
  cree TEXT NOT NULL
);

-- Liens de connexion envoyés par mail : seul le condensé SHA-256 du jeton est gardé, usage unique.
CREATE TABLE liens (
  condense TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  expire TEXT NOT NULL,
  utilise INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE sessions (
  condense TEXT PRIMARY KEY,
  compte TEXT NOT NULL REFERENCES comptes(id),
  expire TEXT NOT NULL,
  cree TEXT NOT NULL
);

-- Grand livre : chaque mouvement de crédits, une ligne. Un même appel (clé d'idempotence) ne réserve et ne rembourse
-- qu'une fois : contrainte d'unicité sur (compte, cle, type).
CREATE TABLE mouvements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  compte TEXT NOT NULL REFERENCES comptes(id),
  cle TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('ajout', 'reserve', 'remboursement')),
  credits INTEGER NOT NULL,
  motif TEXT NOT NULL DEFAULT '',
  date TEXT NOT NULL,
  UNIQUE (compte, cle, type)
);

-- Appels à Claude : état, coût réel en dollars, réponse gardée pour rejouer un appel déjà fait (même clé).
CREATE TABLE appels (
  compte TEXT NOT NULL REFERENCES comptes(id),
  cle TEXT NOT NULL,
  route TEXT NOT NULL,
  etat TEXT NOT NULL CHECK (etat IN ('en_cours', 'fait', 'echec')),
  credits INTEGER NOT NULL,
  modele TEXT,
  jetons_entree INTEGER NOT NULL DEFAULT 0,
  jetons_sortie INTEGER NOT NULL DEFAULT 0,
  cache_lecture INTEGER NOT NULL DEFAULT 0,
  cache_ecriture INTEGER NOT NULL DEFAULT 0,
  cout_usd REAL NOT NULL DEFAULT 0,
  reponse TEXT,
  erreur TEXT,
  date TEXT NOT NULL,
  PRIMARY KEY (compte, cle)
);
CREATE INDEX appels_date ON appels (date);

-- Mails envoyés en local (envoi simulé) : lus par `bun service/scripts/admin.ts mail <email>`.
CREATE TABLE mails (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  a TEXT NOT NULL,
  objet TEXT NOT NULL,
  corps TEXT NOT NULL,
  date TEXT NOT NULL
);
