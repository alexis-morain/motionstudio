-- Bêta fermée (lot W9) : adresses autorisées à se connecter. Gérée à la main (scripts/admin.ts inviter|retirer|invites).
-- Sans effet tant que BETA_FERMEE n'est pas « oui » (variable du déploiement ; en local, la connexion reste ouverte).
CREATE TABLE invites (
  email TEXT PRIMARY KEY,
  cree TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT ''
);
