-- Retour du checker (8/12) : un appel en cours compte dans les plafonds à son coût au pire (cout_reserve_usd), et la
-- connexion est limitée par adresse et par IP (date de création et IP de chaque lien).
ALTER TABLE appels ADD COLUMN cout_reserve_usd REAL NOT NULL DEFAULT 0;
CREATE INDEX appels_compte_date ON appels (compte, date);
CREATE INDEX appels_etat_date ON appels (etat, date);

ALTER TABLE liens ADD COLUMN cree TEXT NOT NULL DEFAULT '';
ALTER TABLE liens ADD COLUMN ip TEXT NOT NULL DEFAULT '';
CREATE INDEX liens_email_cree ON liens (email, cree);
CREATE INDEX liens_ip_cree ON liens (ip, cree);
CREATE INDEX sessions_expire ON sessions (expire);
