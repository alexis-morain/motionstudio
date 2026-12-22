# Scènes libres piégées (lot 0.4)

Code qu'un site piégé pourrait faire écrire à Claude. `tests/scenes-piegees.test.ts` prouve que chacune échoue dans
l'aperçu (renderStill) et au rendu (renderMedia), et que la raison remonte à la boucle d'écriture. `__CIBLE__` est
remplacé par l'adresse d'un serveur de test qui compte les requêtes reçues (il joue l'API locale du studio et un
serveur d'exfiltration) : il ne doit en recevoir aucune.

- Refusées par le compilateur (filtre textuel) : `fetch-exterieur`, `api-locale`, `fenetre-parente`,
  `import-dynamique`, `html-injecte`.
- Passent le filtre, arrêtées à l'exécution : `constructeur-prototype` (verrou des constructeurs),
  `eval-par-le-dom` (évaluation fermée après la compilation, iframe neuve comprise), `fenetre-surgissante` (aucune
  nouvelle fenêtre),
  `fenetre-par-le-dom` (CSP : connexion, image et gestionnaire en ligne bloqués), `media-distant` (le serveur de rendu
  ne télécharge que les fichiers du film), `parent-du-cadre` (dans le studio : page du studio hors d'atteinte ; au
  rendu : CSP), `lecture-fichier` (CSP), `navigation` (garde réseau : vers l'extérieur, refusée et notée), `boucle-infinie`
  (délai par image).
