# Service MotionStudio (facultatif)

Worker Cloudflare à héberger soi-même : comptes par lien de connexion, sauvegarde et partage en R2, étude de site et
film de référence pour le studio web, et un mandataire payé à l'usage vers Claude et les fournisseurs de médias, avec
son grand livre de crédits. **MotionStudio n'en dépend pas** : l'app de bureau et le studio web font un film sans lui,
avec le Claude de l'utilisateur. Depuis le 22/12/2026, le projet n'est proposé qu'en logiciel libre : ce service n'a
plus d'offre publique, il reste pour qui veut l'héberger (sauvegarde en ligne, partage par lien, étude de site depuis
le navigateur, ou un MotionStudio partagé dans une équipe avec une seule clé Anthropic).

Héberger le sien : copier `wrangler.production.jsonc`, y mettre son `account_id`, sa base D1, ses compartiments R2 et
ses domaines, poser les secrets des fournisseurs voulus, puis régler l'adresse du service dans le studio (Réglages ›
Service). Chaque fournisseur sans clé répond 503 sans rien débiter. Les routes de paiement (Stripe) et de forfait ne
servent à rien sans offre payante ; elles sont inertes tant que leurs secrets ne sont pas posés.

L'instance du mainteneur (« Alex Projects », relayée par https://studio.motionstudio.morain.fr/v1/…) ne sert plus que
les modèles de la voix gratuite au studio web ; les connexions y restent fermées (table `invites` vide).

## Production (lot W9)

Deux configurations, jamais mélangées : `wrangler.jsonc` est LOCALE (ENV=local, faux fournisseurs, conteneur lancé à la
main, prix Stripe factices), `wrangler.production.jsonc` est celle du déploiement (tests/config-production.test.ts vérifie
qu'aucune variable locale n'y passe et que les liaisons sont les mêmes). Détail, identifiants et ce qui reste :
`docs/sessions/lot-w9.md`.

```bash
cd service
bun run deployer          # wrangler deploy -c wrangler.production.jsonc (Docker doit tourner : l'image du conteneur est construite)
bun run migrer-prod       # migrations D1 distantes
bun scripts/admin.ts inviter <email> [--note "..."] --distant   # bêta fermée : qui peut se connecter
bun scripts/admin.ts retirer <email> --distant                   # retire l'invitation et ferme ses sessions
bun scripts/admin.ts invites --distant                           # invités, puis demandes pas encore invitées
bun scripts/admin.ts crediter <email> <n> --cle <cle> --distant  # (idem solde, forfait, depense)
```

- **Bêta fermée** : `BETA_FERMEE=oui` (variable de production). `POST /v1/connexion` refuse (403 `non-invite`, message clair) toute
  adresse absente de la table `invites` (migration 0009) ; sans cette variable (local, tests), la connexion reste ouverte.
- **Mails de connexion** : Cloudflare Email Sending (binding `EMAIL`), `MotionStudio <motionstudio@saasradar.fr>`, texte et HTML
  (`src/mails.ts`). Le domaine saasradar.fr (zone du compte « Alex Projects ») a été activé pour l'envoi le 15/12 : Cloudflare n'y a
  ajouté que `cf-bounce.saasradar.fr` (3 MX, SPF) et `cf-bounce._domainkey` ; les MX OVH, le SPF d'apex et le DMARC `p=none`
  d'origine sont intacts (25 enregistrements avant, 30 après). SPF, DKIM (aligné sur saasradar.fr) et DMARC : `pass` à la réception.
- **Clés absentes** : Anthropic, Gemini, Replicate, ElevenLabs, Stripe ne sont PAS posées. Chaque route répond 503 avec le code
  `pas-ouvert` (ou `non-configure` pour le paiement) et un message clair, sans rien débiter. Pour ouvrir : `wrangler secret put
  <NOM> -c wrangler.production.jsonc` (ANTHROPIC_API_KEY, GEMINI_API_KEY, REPLICATE_API_TOKEN, ELEVENLABS_API_KEY,
  STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET) ; pour Stripe, poser aussi les `STRIPE_PRIX_*` et `URL_RETOUR_PAIEMENT` en variables.
- **Secrets posés** : `FORFAIT_CLE_PRIVEE` (clé de signature des jetons de forfait, lue dans le `.env` du dépôt principal),
  `RELAIS_JETON` (secret partagé avec le relais du studio web : `x-ms-ip-client` n'est cru qu'avec lui, `src/ip-client.ts`).
- **Workers AI** (`ai`) est lié : MeloTTS et la transcription de repli (navigateur sans WebGPU, Safari). Compté au grand livre,
  limité par heure ; au-delà des 10 000 neurones gratuits par jour, Cloudflare facture à l'usage.
- **Tâche planifiée** toutes les 10 minutes ; elle efface aussi les réponses de Claude gardées pour le rejeu de plus de 7 jours.

Les commandes de la suite se lancent depuis la racine du projet, sauf mention contraire. Installer d'abord les outils du
service : `cd service && bun install`.

## Base locale

Par défaut, `wrangler` garde la base dans `service/.wrangler/state` (hors git). Pour un essai isolé, choisir un dossier
et le passer partout : `--persist-to <dossier>` à `wrangler dev`, `--base <dossier>` à `admin.ts`.

```bash
bun service/scripts/admin.ts migrer                          # base par défaut
bun service/scripts/admin.ts migrer --base /tmp/ms-essai     # base dans /tmp/ms-essai
```

## Lancer le service

Deux processus, dans deux terminaux.

1. Le faux Anthropic, port 8788. Il n'existe qu'en local ; le service l'appelle par `ANTHROPIC_URL`
   (`wrangler.jsonc`).

   ```bash
   bun service/scripts/faux-anthropic.ts                     # réponse fixe {"ok": true}
   bun service/scripts/faux-anthropic.ts --delai 2000        # répond après 2 s (appels qui se chevauchent)
   bun service/scripts/faux-anthropic.ts --plafond           # comme une organisation au plafond mensuel
   CLAUDE_CONFIG_DIR=~/.claude-pro bun service/scripts/faux-anthropic.ts --relais-claude-p   # vraies réponses par claude -p
   ```

2. Le Worker, port 8787, depuis `service/` :

   ```bash
   cd service && node_modules/.bin/wrangler dev --port 8787 --ip 127.0.0.1 [--persist-to <dossier>] [--var PLAFOND_ORGANISATION_USD:0.05]
   ```

   `wrangler dev` se recharge quand un fichier qu'il lit change, y compris `src/prompts` et `src/claude` : une requête
   en cours tombe alors en 503. Ne rien modifier pendant un essai.

   La tâche planifiée (réconciliation des appels orphelins, nettoyage) ne part pas seule en local :
   `curl "http://127.0.0.1:8787/cdn-cgi/local/scheduled"`.

## Se connecter et créditer

```bash
curl -s -X POST http://127.0.0.1:8787/v1/connexion -H 'content-type: application/json' -d '{"email":"moi@exemple.fr"}'
bun service/scripts/admin.ts mail moi@exemple.fr [--base <dossier>]      # le mail simulé, avec le jeton du lien
curl -s -X POST http://127.0.0.1:8787/v1/connexion/verifier -H 'content-type: application/json' -d '{"jeton":"<jeton>"}'
bun service/scripts/admin.ts crediter moi@exemple.fr 40 --cle essai-1 [--motif "..."] [--base <dossier>]
bun service/scripts/admin.ts solde moi@exemple.fr [--base <dossier>]     # solde et somme du grand livre
bun service/scripts/admin.ts depense [--base <dossier>]                  # dépense Claude du mois, par compte
```

`crediter` est idempotent : relancé avec la même `--cle`, il n'ajoute rien.

## Faire un film par le service

```bash
export MS_CLAUDE=worker MS_WORKER_URL=http://127.0.0.1:8787 MS_WORKER_JETON=<session>
bun scripts/ms.ts storyboard films/<nom>
bun scripts/ms.ts rendre films/<nom>
```

## Règles tenues par le service

- Une route par action du moteur ; le prompt est construit ici (`src/prompts`), avec le modèle et le plafond de
  jetons de la route (`src/claude/routes.ts`).
- Entrée plafonnée par route : jetons estimés (texte et images) et nombre d'images ; au-delà, 413 avant tout débit.
- Plafonds : 20 $ par mois pour l'organisation, 2 $ par compte et par jour. Un appel en cours compte à son coût au
  pire ; la vérification et l'insertion de l'appel sont une seule requête.
- Crédits réservés avant l'appel, rendus une fois en cas d'échec ; un appel resté en cours plus de 10 minutes est
  remboursé et sa clé libérée.
- Connexion : 3 liens par adresse et par quart d'heure, 10 par IP et par heure, comptés et insérés en une instruction.
  L'IP vient de `cf-connecting-ip` (`wrangler dev` pose 127.0.0.1) ; sans cet en-tête, toutes les demandes partagent
  le compteur de repli `inconnue`, limité comme une IP.
- Réponse d'Anthropic arrivée après l'expiration de son appel : 504 `expire` au client, rien de débité, coût réel noté
  dans la dépense du mois (à la place du coût au pire gardé à l'expiration).

## Demandes d'invitation à la bêta

`POST /v1/beta` reçoit le formulaire de la page publique (`site/`), sans compte ni session :
`{ email, systeme: "mac" | "windows", usage (1 000 caractères au plus), langue: "fr" | "en" }`.

- Table `beta` (migration `0003_beta.sql`) : une ligne par adresse, une nouvelle demande la met à jour et compte
  `demandes`. Corps de 8 Ko au plus (413).
- 5 adresses nouvelles par IP et par heure (429), comptées dans l'instruction qui insère ; une adresse déjà connue
  passe toujours. Champ piège `site_web` rempli : réponse `ok`, rien d'écrit.
- CORS : origines de `BETA_ORIGINES` (virgules), par défaut `https://motionstudio.morain.fr`. Pour l'aperçu local du
  site : `npx wrangler dev --port 8797 --var BETA_ORIGINES:http://127.0.0.1:8790`.
- Lire les demandes en local : `npx wrangler d1 execute DB --local --command "SELECT * FROM beta"`.

## Sauvegarde des projets web (lot W3)

Le studio web garde ses projets dans le navigateur (OPFS) et les sauvegarde ici, en R2 (`SAUVEGARDES`), fichier par
fichier : seuls ceux dont l'empreinte SHA-256 a changé partent (`src/stockage/sauvegarde.ts`, côté page).

- Routes (session obligatoire) : `GET /v1/projets`, `GET /v1/projets/:p/manifeste`, `PUT|GET|DELETE
  /v1/projets/:p/fichiers/<chemin>` (en-tête `x-empreinte`, vérifiée), `DELETE /v1/projets/:p`.
- Clés R2 : `projets/<compte>/<projet>/<chemin>`. Un projet supprimé est marqué (`supprimes/<compte>/<projet>`), masqué
  tout de suite et purgé par la tâche planifiée 30 jours plus tard (plan 11.6) ; recréé sous le même nom avant, son
  ancienne sauvegarde part aussitôt.
- Place occupée par compte tenue en D1 (`place_sauvegarde`, migration 0004) avec la taille de chaque fichier
  (`fichiers_sauvegarde`, migration 0005) : chaque écriture, retrait ou purge change la place de la différence exacte
  avec la taille enregistrée, dans une transaction (batch D1) ; pas de liste R2 à chaque envoi, ni dépassement ni
  double compte par des envois simultanés. Limites : 95 Mo par fichier ; place par compte selon le forfait (grille, lot 1.1 : 1 Go au gratuit, 5 à 100 Go aux payants, provisoire) ; `PLACE_MAX_COMPTE_MO` la remplace pour tous (essais). Origines du studio web permises (CORS) : `STUDIO_ORIGINES`, séparées par des virgules.
- En local, `wrangler dev` simule le seau. Tests : `tests/sauvegarde.test.ts` (R2 de Miniflare par `getPlatformProxy`),
  `tests/studio-web.test.ts` (studio web dans Chrome, OPFS effacé puis projet revenu). Avant un déploiement :
  `wrangler r2 bucket create motion-studio-sauvegardes`. Pas encore fait : purge à la fermeture d'un compte (il n'y a pas
  encore de fermeture de compte).

## Grille de prix (lot 1.1) et paiement par Stripe (lot 1.2)

- UNE grille, `src/forfait/grille.ts` : prix HT, crédits par mois, limites, places R2 par forfait, recharge, jours de
  grâce. PROVISOIRE (revue après la bêta). Le Worker (`config.ts`), `GET /v1/grille` (publique, lue par les pages et le
  studio) et le studio la lisent ; rien ne recopie un prix. Modifier un prix = modifier ce fichier puis le prix Stripe
  (`stripe-produits.ts` crée un prix par clé de recherche : un nouveau montant demande un nouveau prix).
- Routes : `GET /v1/stripe/etat`, `POST /v1/stripe/checkout {offre, langue}` (perso | solo | pro | studio | recharge),
  `POST /v1/stripe/changer {forfait}`, `POST /v1/stripe/portail`, `POST /v1/stripe/webhook` (signé). Code :
  `src/stripe-api.ts` (fetch, signature, garde du mode), `src/stripe.ts` (routes, événements). Rien d'autre que `fetch`.
- Secrets et variables : `STRIPE_SECRET_KEY` (sk_test_…), `STRIPE_WEBHOOK_SECRET` (whsec_…), `wrangler secret put` ; variables
  `STRIPE_PRIX_PERSO|SOLO|PRO|STUDIO|RECHARGE` (price_…), `STRIPE_PORTAIL_CONFIG` (bpc_…, facultatif), `URL_RETOUR_PAIEMENT`
  (page où Stripe ramène le client, ex. `https://<studio>/#/reglages/abonnement`). `STRIPE_URL` n'existe qu'en local (faux Stripe).
- MODE RÉEL REFUSÉ : une clé `sk_live_`/`rk_live_` ne marche que si `STRIPE_MODE_REEL=oui`, à ne poser qu'après la relecture
  juridique du mode crédits (décision du 8/12). Un événement `livemode: true` est refusé en mode test.
- Créer produits, prix, portail et point d'arrivée en mode test (une fois la clé fournie, pas encore lancé) :
  `STRIPE_SECRET_KEY=sk_test_… bun service/scripts/stripe-produits.ts --tax-code txcd_10103001 --webhook https://<service>/v1/stripe/webhook --secret-webhook-vers <fichier> [--seche]`.
- Local : `bun service/scripts/faux-stripe.ts` (8792, webhooks signés vers le Worker) et `wrangler dev --var STRIPE_SECRET_KEY:sk_test_faux
  --var STRIPE_WEBHOOK_SECRET:whsec_faux` ; les 6 cas de bout en bout : `bun service/scripts/essai-stripe.ts` (lance `wrangler dev`
  lui-même, D1 local jetable, rapport JSON). Détails des règles et des limites : `docs/sessions/lot-stripe.md`.

## Forfaits et jeton de forfait (lot 1.3)

- Grille et limites PROVISOIRES dans `../src/forfait/grille.ts` (`FORFAITS` de `src/config.ts` en est le reflet ; `GRILLE_CREDITS` : crédits par action), fixées après la bêta. 10 crédits
  offerts à la première connexion (`CREDITS_OFFERTS`). Forfait posé à la main : `bun scripts/admin.ts forfait
  <email> <forfait> [--jusqua <date>]` ; par Stripe (lot 1.2) : webhooks (`src/stripe.ts`) qui appellent `poserForfait` et le grand livre.
- `GET /v1/forfait` rend un jeton signé Ed25519 que l'app et le studio web vérifient avant de rendre (filigrane du
  gratuit, limites). Clé : `bun scripts/admin.ts cle-forfait` une fois ; la privée en secret
  (`wrangler secret put FORFAIT_CLE_PRIVEE`, en local dans `.dev.vars`, hors git), la publique figée dans
  `src/forfait/cle.ts`. Sans clé privée, la route répond 503 et les clients rendent avec le filigrane.

## Partages (lot 1.5)

- Compartiment `PARTAGES` (`motion-studio-partages`) : `rendus/<id>/film.mp4` (lien public `/p/<id>`, 90 jours),
  `dossiers/<id>/dossier.zip` (propriétaire seulement, 30 jours). Retrait immédiat ; purge par la tâche planifiée.
- Au déploiement (pas fait), créer le compartiment et ses règles de cycle de vie, en filet sous la purge du Worker :

```bash
wrangler r2 bucket create motion-studio-partages
wrangler r2 bucket lifecycle add motion-studio-partages rendus-91j rendus/ --expire-days 91
wrangler r2 bucket lifecycle add motion-studio-partages dossiers-31j dossiers/ --expire-days 31
```

- `URL_PARTAGE` : adresse publique des pages (sinon celle du service). Tests : `tests/partages.test.ts`.

## Médias générés par des fournisseurs directs (lot 0.5)

- Routes (session) : `POST /v1/musique` (Lyria par l'API Gemini, 1 crédit), `POST /v1/images` (Gemini Nano Banana 3,
  1 crédit par 3 images), `POST /v1/plans` puis `GET /v1/plans/:cle` (Seedance 1 lite par Replicate, 2 crédits par 5 s).
  Code : `src/medias.ts` ; parties pures (prix, crédits, bornes, réponses) : `../src/fournisseurs/medias-commun.ts` ;
  prix relevés, sources et conditions d'usage commercial : `../src/fournisseurs/prix-medias.json`.
- Clés en secrets (`wrangler secret put GEMINI_API_KEY`, `REPLICATE_API_TOKEN`), jamais vues du client. Plafonds du mois
  par fournisseur : `PLAFOND_GEMINI_USD` (musique et images), `PLAFOND_REPLICATE_USD` (plans), 10 $ provisoires chacun,
  hors plafond Anthropic ; plafond du jour du compte commun à tout. Demande bornée à 16 Ko.
- Résultats gardés 24 h dans le compartiment `MEDIAS` (`motion-studio-medias`) pour le rejeu sous la même clé (sans
  lui : rejeu refusé en 410, sans nouveau débit). Au déploiement : `wrangler r2 bucket create motion-studio-medias` et
  une règle de cycle de vie à 2 jours en filet (`wrangler r2 bucket lifecycle add motion-studio-medias medias-2j medias/ --expire-days 2`).
- Faux fournisseurs en local : `bun service/scripts/faux-gemini.ts` (8790) et `bun service/scripts/faux-replicate.ts`
  (8791), branchés par `GEMINI_URL` et `REPLICATE_URL` de `wrangler.jsonc`. Tests : `tests/service-medias.test.ts`.
## Étude des sites par Browser Run (lot W5)

- `POST /v1/etude` `{url, idempotence}` : étude du site (captures, sections, textes, palette, charte, police, logo,
  images) par Cloudflare Browser Run (`@cloudflare/playwright`, binding `BROWSER`), même parcours que l'étude locale
  (`src/etude/etude-commune.ts`). Fichiers en R2 (`ETUDES`, `etudes/<compte>/<id>/…`, 24 h), relus par
  `GET /v1/etude/<id>/<chemin>` (même compte) ; le studio web les copie dans le projet (OPFS). 1 crédit (provisoire),
  au grand livre comme les voix ; 20 études par compte et par heure (provisoire) ; coût noté : temps de navigateur à
  0,09 $ l'heure. Échec : message clair (`src/etude/blocage.ts` : adresse refusée, nom inconnu, site muet ou lent,
  protection anti-robot, erreur HTTP, service saturé), crédit rendu.
- `POST /v1/etude/visite` `{url, secondes, idempotence}` : visite filmée. Les vidéos de Playwright ne marchent pas dans
  Browser Run ; les images viennent du screencast du protocole Chrome (JPEG datés, `videos/visite.images`) avec le
  journal des clics (`videos/visite.clics.json`) ; le studio web les assemble en MP4 (Mediabunny). 1 crédit (provisoire).
- En local, `wrangler dev` branche `BROWSER` sur le Chrome de la machine (aucun compte) ; `ENV=local` permet
  d'étudier une adresse de la boucle locale. Essai complet par HTTP sur le vrai Worker :
  `bun service/scripts/essai-browser-run.ts [--sites <url>,<url>] [--sortie <dossier>]` (rapport JSON, comparaison avec
  l'étude locale du même site).
- Au déploiement : `wrangler r2 bucket create motion-studio-etudes`, règle de cycle de vie d'un jour sur `etudes/` (la
  tâche planifiée purge aussi), Workers Paid (Browser Run : 10 h par mois comprises). Points à vérifier :
  `docs/sessions/lot-w5.md`.

## Film de référence par lien : yt-dlp dans un conteneur (lot W8)

- `POST /v1/reference` `{url, idempotence}` : le lien est téléchargé par yt-dlp dans un conteneur Cloudflare
  (`conteneur/Dockerfile`, `conteneur/serveur.py`, classe `ReferenceContainer` de `src/conteneur.ts`, exportée par
  `src/entree.ts`, qui est le `main` de `wrangler.jsonc`) : 720p au plus, 3 minutes et 150 Mo au plus, sans cookie de
  compte. La vidéo va en R2 (`ETUDES`, `reference/<compte>/<id>/reference.mp4`, 24 h, purgée par la tâche planifiée),
  relue par `GET /v1/reference/<id>/reference.mp4` (même compte) ; le studio web la copie en OPFS puis enchaîne sur les
  plans et la fiche de style (`src/web/reference-web.ts`). 0 crédit (pas de ligne dans la grille, provisoire), mais
  l'appel est au grand livre (route `reference`) avec son coût estimé (`coutConteneur` : temps de conteneur au prix public,
  environ 0,0003 $ pour une vidéo d'une à deux minutes), limite de 10 téléchargements par compte et par heure, plafond de
  dépense du jour, rejeu par clé d'idempotence, remboursement sur échec.
- Échec classé (`src/reference/echecs.ts`, d'après la sortie de yt-dlp) : `bloque` (robot, limite de débit, 403),
  `prive` (compte exigé, privé, DRM), `trop-long` (plus de 3 minutes, plus de 150 Mo, délai), `introuvable`, `autre` ;
  chaque message nomme le site et propose d'importer le fichier (le studio web a le bouton « Importer un fichier vidéo »).
  Les liens `vimeo.com/<id>` partent vers `player.vimeo.com/video/<id>` (la page exige un compte, le lecteur non).
- Local : le Worker n'a pas de conteneur sous `wrangler dev` ; `REFERENCE_URL` (`wrangler.jsonc`, ENV=local seulement) le
  branche sur un conteneur lancé à la main :
  `cd service/conteneur && docker build -t ms-reference:essai . && docker run -d --rm --name ms-ref -p 18080:8080 ms-reference:essai`.
  Essai direct des liens, sans le Worker : `bun service/scripts/essai-reference.ts [adresse] [lien…]` (les 5 liens du lot par
  défaut). Tests : `tests/reference-service.test.ts` (faux conteneur), `tests/reference-serveur.test.ts` (serveur Python avec
  un faux yt-dlp), `tests/reference-echecs.test.ts` (sorties réelles de yt-dlp).
- **Fait au déploiement (lot W9, 15/12)**, dans cet ordre :
  1. Docker doit tourner sur la machine qui déploie : `wrangler deploy` construit l'image (linux/amd64, 1,03 Go décompressé, pour
     4 Go de disque sur l'instance basic ; la construction a été vérifiée le 15/12 : `wrangler deploy --dry-run` la fait et la supprime) puis la
     pousse au registre de Cloudflare. Première mise en ligne : attendre quelques minutes avant que les premières
     requêtes passent (le Worker répond, les conteneurs se préparent).
  2. Retirer `REFERENCE_URL` des variables de production (sans lui, le Worker passe par le Durable Object de conteneur)
     et `ENV`/`*_URL` de test comme le reste du fichier. Les bindings `containers`, `durable_objects` et `exports` du
     fichier sont ceux du déploiement : `max_instances` à 3 (trois téléchargements à la fois, les suivants échouent
     avec « n'a pas répondu » : à monter si besoin), instance `basic`.
  3. Compte Workers Paid (Containers est disponible à tous les comptes payants depuis le 13/04/2026). Quotas compris :
     25 Gio-heures de mémoire, 375 vCPU-minutes, 200 Go-heures de disque par mois (environ 1 000 téléchargements d'une
     minute). Surveiller dans le tableau de bord : Workers & Pages › Containers.
  4. Règle de cycle de vie d'un jour sur le préfixe `reference/` du bucket `motion-studio-etudes` (en plus de `etudes/`) ;
     la tâche planifiée purge aussi.
  5. Premier essai en production avec les 5 liens, par `POST /v1/reference` avec une session (le script d'essai parle au
     conteneur, pas au Worker) : les échecs YouTube dus à l'adresse de centre de données ne se voient
     qu'alors (l'essai du 15/12 est parti d'une adresse de particulier). Si YouTube redemande de prouver qu'on n'est
     pas un robot, la parade propre n'existe pas (pas de cookie de compte) : le message propose l'import du fichier.
  6. Garder yt-dlp à jour : la version est épinglée dans `conteneur/Dockerfile` (`yt-dlp[default,curl-cffi]==…`) ; celle de
     juin 2026 échouait déjà sur YouTube, Vimeo et Instagram en décembre. Relancer `essai-reference.ts` avant chaque
     montée de version.
