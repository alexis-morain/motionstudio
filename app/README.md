# MotionStudio, l'app de bureau (lot 0.3)

Coquille Electron autour du studio (`ui/`) et du moteur. Identifiant d'app : `fr.morain.motionstudio`. Mac arm64
d'abord, Windows x64 préparé (configuration écrite, non construite : il faut une machine Windows ou le flux
`windows-latest` du lot 0.0).

## Ce que fait l'app

- Le processus principal (`principal/main.ts`) lance le moteur (runtime Bun embarqué + moteur regroupé `scripts/ms.js`)
  en `ms ui --port 0`, lit l'adresse `MS_STUDIO=http://127.0.0.1:<port>` et ouvre la fenêtre du studio dessus. Jeton
  de l'API tiré à chaque lancement (lot 0.4). Plus de navigateur externe ni de lanceur AppleScript.
- Sécurité de la fenêtre (`securite.ts`, lot 0.4) branchée : sans Node, en bac à sable, cadres isolés dans leur
  processus, toute requête hors du studio local refusée, aucune permission, liens `https` ouverts dans le navigateur
  du système. Le studio n'a aucun pont vers le processus principal ; seules les pages de l'app (`pages/`) en ont un,
  par une liste fermée d'appels (`principal/preload.ts`), et le processus principal vérifie leur origine.
- Rendu (décision W-9) : le studio lance `ms rendre` comme avant ; dans l'app, le moteur choisit le moteur web
  (`MS_MOTEUR_RENDU=web`, `MS_NAVIGATEUR=electron`), sert la page de rendu (`ui/rendu`) sur la boucle locale et demande
  à l'app, par un pont à jeton (`principal/pont.ts`), de l'ouvrir dans une fenêtre cachée de l'app (Chromium
  d'Electron, sans ralentissement en arrière-plan, session à part qui ne laisse sortir que la page et la télémétrie de
  licence de Remotion). Le film revient au moteur, qui écrit `film.mp4`, `rendu.json`, planche et vignette. Si le rendu
  web échoue, le moteur serveur (`@remotion/renderer`) prend le relais (« secours : rendu par le moteur serveur »).
- Données dans `app.getPath("userData")` (Mac : `~/Library/Application Support/MotionStudio`) : `films/`, `marques/`,
  `bibliotheque/`, `modeles/` (whisper), `moteur/` (dossier de travail : Chrome de Remotion, cache webpack),
  `reglages.json`, secrets chiffrés (`cle.chiffre`, `session.chiffre`), `journaux/app.log`.
- Premier lancement : le chrome-headless-shell de Remotion (140 Mo) se télécharge avec sa progression, depuis une
  archive épinglée par plateforme (adresse et SHA-256 dans `src/installer.ts`, vérifiés avant décompression ; HTTPS
  imposé jusqu'au bout des redirections ; reprise par Range). Pas d'`ensureBrowser` de Remotion, qui ne vérifie rien. Il sert le
  moteur serveur, le contrôle de mise en page, les aperçus des scènes libres et l'étude des sites (Playwright le pilote
  aussi : un seul Chrome). Sans lui (hors ligne), le studio s'ouvre et rend les films par le moteur web.
- Réglages (menu MotionStudio > Réglages…, Cmd+,) : modèle d'IA (abonnement Claude, « Fonctionne avec Claude Code »,
  abonnement ChatGPT, clé API d'un fournisseur ou modèle local, MCP ; Claude Code par
  défaut s'il est détecté), une clé par fournisseur et les jetons ChatGPT gardés par `safeStorage` (Trousseau macOS, DPAPI Windows),
  jamais envoyée au service (une clé devenue illisible après une reconstruction de l'app est signalée « à
  ressaisir ») ; section « Service (facultatif) » (vide par défaut) ; modèle whisper (466 Mo) téléchargé au premier
  besoin, SHA-256 vérifié.
- Claude Code (`app/principal/claude-code.ts`, bloc `app/pages/claude-code.js` commun aux réglages et au premier
  lancement) : trois états, absent, à connecter, prêt. S'il n'y a aucun `claude` sur l'ordinateur, « Installer »
  télécharge l'archive npm d'Anthropic (environ 170 Mo, 340 Mo sur le disque, SHA-512 épinglé dans `src/installer.ts`)
  dans `moteur/claude-code/<version>/`. « Se connecter » lance `claude auth login` de ce programme non modifié, avec un
  abonnement Claude ou un compte Console : la page est celle d'Anthropic, l'app ne lit ni ne garde aucun jeton.
  `construire.ts` retire du moteur livré les paquets de plateforme du SDK (Claude Code n'est pas redistribué) et
  `@anthropic-ai/sdk`, inutile à l'exécution. Changer de version : `VERSION_CLAUDE_CODE`, le SDK de `package.json` et
  les empreintes ensemble (un test les compare à `bun.lock`).
- Fusibles d'Electron posés à l'empaquetage (`electronFuses`) : pas de `ELECTRON_RUN_AS_NODE`, de `NODE_OPTIONS` ni
  de `--inspect` sur l'app installée, `app.asar` seul et vérifié par son empreinte, cookies chiffrés
  (`tests/app-fusibles.test.ts` les lit et essaie `ELECTRON_RUN_AS_NODE`). Reste ouvert : le port de débogage de
  Chromium (`--remote-debugging-port`), qu'un programme local pourrait passer en lançant l'app ; le parcours s'en sert.
- Fenêtre cachée de rendu : mêmes gardes que celle du studio (navigation de la page et des cadres limitée à la page de
  rendu, aucune fenêtre, aucune permission), refus notés dans le journal de l'app.

## Version publique, libre

- L'app est TOUJOURS une version publique (bac à sable des scènes libres, essais refusés) : `construire.ts` pose
  `__MS_APP_PUBLIQUE__` dans le moteur regroupé, l'interface et la page de rendu, sans aucune clé. Le projet est libre
  (AGPL-3.0-or-later) : ni filigrane, ni limite, ni compte, ni forfait. `app.json` du moteur ne porte plus de forfait.
- Le moteur construit est sondé (`scripts/sonde-publique.ts`) : il doit rester public quoi que dise l'environnement.
- Tests : `tests/app-libre-construit.test.ts` (moteur livré : public, sans commande `forfait`, rendu en 1080p sans
  filigrane), `tests/app-empaquetage.test.ts`, parcours.

## Voix gratuite et écran sous Windows (lot 0.6)

- **Voix** : la voix off par défaut est la voix du Mac sur Mac, la **voix gratuite** sous Windows (`say` n'y existe pas ;
  `voixParDefaut`, `/api/voix`). La voix gratuite est Piper (WASM) dans la fenêtre du studio : le studio demande au moteur
  ce qu'il y a à dire (`GET /api/films/<film>/voix-a-dire`), synthétise, dépose chaque WAV (`PUT /api/films/<film>/voix/<clé>.wav`),
  puis lance le travail « voix » du moteur (durées, mots des sous-titres par whisper-cli). Sur Mac, elle est aussi choisissable.
- **Modèles** (63 Mo chacun) : servis par le moteur local sous `/voix/<fichier>`, cherchés dans `<données>/modeles/voix` puis
  dans `modeles-voix/` du dépôt ; sinon téléchargés au premier besoin depuis `MS_VOIX_SOURCE` (par défaut
  `$MS_WORKER_URL/v1/voix-modeles`, route publique du service) et vérifiés (taille, SHA-256 de `src/voix/modeles-piper.json`).
- **Écran** : `ms ecran` sous Windows demande à l'app (pont, `POST /ecran`) de filmer l'écran principal et de journaliser les
  clics (uiohook-napi, coordonnées ramenées en points par `screen.screenToDipPoint`) ; le moteur convertit en MP4 (images clés
  tous les 0,5 s) et écrit le journal de zoom. uiohook-napi n'est livré que dans l'app Windows (`electron-builder.config.cjs`).
- Licences et crédits : `LICENCES-TIERCES.md` (livré avec l'app) ; espeak-ng (GPL-3.0) à faire relire avant l'ouverture publique.

## Moteur : pourquoi pas `bun build --compile`

Essayé le 8/12 : le binaire compilé tourne une fois signé ad hoc (la signature de Bun 1.3.13 est refusée par macOS 27
sans `codesign --force --sign -`), mais il ne trouve pas sur le disque les paquets qu'il ne peut pas embarquer :
Playwright, `@remotion/renderer` (compositeur natif) et `@remotion/bundler` (webpack lit les sources en fichiers)
répondent « Cannot find package » à l'import, y compris avec un `node_modules` à côté. Le moteur est donc regroupé et
minifié par `bun build --target bun` (notre code, prompts compris, dans `scripts/ms.js` et `scripts/mcp.js`) et lancé
par le runtime Bun embarqué (même poids qu'un binaire compilé), avec les dépendances de production à côté. Seules les
sources de la composition (`src/index.ts` et son graphe, sans `src/prompts` ni `src/claude`) partent en clair : le
moteur serveur les assemble au rendu.

## Programmes : embarqués, sauf le modèle whisper

| Programme | Où | Poids | Raison |
| --- | --- | --- | --- |
| Bun 1.3.13 | embarqué | 60 Mo | lance le moteur |
| ffmpeg, ffprobe 9.1 (statiques) | embarqués | 2 × 67 Mo | utiles dès le premier film (voix, planche, vignette, son) ; signés avec l'app pour Gatekeeper et SmartScreen |
| yt-dlp 2026.12.06 | embarqué | 37 Mo | film de référence par lien ; signé avec l'app |
| whisper-cli (whisper.cpp v1.9.6) | embarqué, compilé à l'empaquetage | 8 Mo | pas de binaire Mac publié ; statique, Metal embarqué |
| chrome-headless-shell 158 | téléchargé au premier lancement, SHA-256 épinglé | 140 Mo | gros, et rangé hors de l'app signée |
| modèle whisper `small` | téléchargé au premier besoin, SHA-256 épinglé | 466 Mo | seulement pour les sous-titres et la face caméra |

Sources et empreintes : `binaires.json` (SHA-256 vérifié à chaque empaquetage ; une entrée `null` bloque l'empaquetage
jusqu'à `--epingler` sur une machine de confiance). Licences : ffmpeg est sous GPL (version statique de
martin-riedl.de, sources : git.martin-riedl.de/ffmpeg/build-script et ffmpeg.org) ; à livrer avec l'app dans les pages
légales du lot 2.2 avec l'adresse des sources.

## Construire et installer sur ce Mac

```bash
bun install && (cd app && bun install)
cd app && bun construire.ts # app/dist + app/construit/darwin-arm64/moteur (version publique, sans clé)
# Signée Developer ID, notarisée et agrafée (Mac d'Alexis : identité et profil notarytool déjà dans le trousseau) :
export CSC_NAME="Alexis Morain (27VZJ5H6Q9)" APPLE_KEYCHAIN_PROFILE=colophon-notarytool
bunx electron-builder --mac dmg --arm64 --config electron-builder.config.cjs   # app signée, notarisée, agrafée
bun notariser-dmg.ts sortie/MotionStudio-0.3.0-arm64.dmg                      # DMG signé, notarisé, agrafé
```

Installer : ouvrir le DMG, glisser MotionStudio dans Applications, l'ouvrir. Signée et notarisée, l'app passe
Gatekeeper sans clic droit, même hors ligne (tickets agrafés à l'app et au DMG).

Sans `CSC_NAME` (ou `CSC_LINK`), la même commande sort une app signée ad hoc : au premier lancement, **clic droit
(ou Ctrl-clic) sur MotionStudio dans Applications > Ouvrir**, puis **Ouvrir** ; si macOS ne le propose pas : Réglages
Système > Confidentialité et sécurité > **Ouvrir quand même**.

Depuis le dépôt, sans empaqueter : `bun app/construire.ts --principal && app/node_modules/.bin/electron app`.

## Tests

- Logique (dans `bun test tests`) : `tests/chemins.test.ts`, `tests/installer.test.ts`, `tests/choix-moteur.test.ts`,
  `tests/app-principal.test.ts`, `tests/app-empaquetage.test.ts`, `tests/app-securite.test.ts`.
- Parcours Electron, lancé par Node, branché par le port de débogage de Chromium (`connectOverCDP`) : l'app
  installée n'accepte plus `--inspect` (fusibles), donc plus `_electron.launch`. Les réglages s'ouvrent au démarrage
  (`MS_OUVRIR_REGLAGES=1`). Cinq étapes : studio, galerie, rendu de ref-phase1, scènes piégées (navigation, nouvelle
  fenêtre, requêtes par le DOM) rendues par la fenêtre de l'app sans rien laisser sortir, réglages. `node --test app/parcours/` (app depuis le dépôt) ou
  `MS_APP_EXE=/Applications/MotionStudio.app/Contents/MacOS/MotionStudio node --test app/parcours/` (app installée).
  Sous Bun, Playwright ne se connecte pas à l'inspecteur d'Electron (même une app vide expire, essayé le 8/12) ; rangé hors
  de `tests/` pour que `bun test tests` ne le ramasse pas. Copie de
  `films/ref-phase1` dans un dossier de données temporaire, studio, galerie, rendu dans la fenêtre de l'app, SSIM
  contre le rendu serveur.

## Signature, notarisation, Windows

Tout passe par des variables d'environnement lues par `electron-builder.config.cjs` ; sans elles, l'app est signée ad
hoc (Mac) ou pas signée (Windows).

- **Mac, Developer ID**, l'une des deux sources du certificat : `CSC_NAME` (identité déjà dans le trousseau : sur le
  Mac d'Alexis, `Alexis Morain (27VZJ5H6Q9)`), ou `CSC_LINK` et `CSC_KEY_PASSWORD` (certificat .p12, pour une
  machine de construction). Active la signature de l'app et de chaque programme embarqué (liste `mac.binaries`,
  modules natifs compris), le runtime renforcé et le seul droit `allow-jit` (`ressources/droits.mac.plist`, avec la
  mesure qui le justifie).
- **Notarisation et agrafage**, l'une des trois : `APPLE_KEYCHAIN_PROFILE` (profil notarytool du trousseau : sur le Mac
  d'Alexis, `colophon-notarytool` ; `APPLE_KEYCHAIN` si le profil est dans un autre trousseau), `APPLE_API_KEY` (chemin
  du .p8), `APPLE_API_KEY_ID`, `APPLE_API_ISSUER` (clé App Store Connect), ou `APPLE_ID`,
  `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID`. electron-builder notarise et agrafe l'app ;
  `bun notariser-dmg.ts <dmg>` fait de même pour le DMG (profil du trousseau).
- **Windows, Azure Artifact Signing** : `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`,
  `MS_AZURE_ENDPOINT`, `MS_AZURE_COMPTE`, `MS_AZURE_PROFIL`, `MS_AZURE_EDITEUR`. Signe l'installeur, l'app et chaque
  `.exe` embarqué (`signExts`).
- **Windows, bêta : installeur NON SIGNÉ** (décision d'Alexis du 8/12 : quelques testeurs, signature Azure avant
  l'ouverture publique). Sans les variables Azure, la construction sort quand même un installeur NSIS x64, non signé, et
  le dit dans son journal. **À prévenir chaque testeur** : Windows affiche « Windows a protégé votre ordinateur »
  (SmartScreen) ; cliquer **Informations complémentaires > Exécuter quand même**. Certains antivirus peuvent mettre
  `bun.exe` ou `ffmpeg.exe` en quarantaine : les autoriser pour l'app. Ne pas diffuser cet installeur au-delà des
  testeurs.
- **Windows, construction** : flux `.github/workflows/windows.yml` (`windows-latest`, lancé à la main ou à chaque
  poussée sur master) : tests du moteur, puis `bun construire.ts --plateforme win32-x64` (Bun, ffmpeg 9.1 de Gyan,
  yt-dlp épinglés ; whisper-cli compilé par MSVC depuis la source épinglée ; bruitages produits par le ffmpeg épinglé,
  musiques téléchargées) et `electron-builder --win nsis --x64`, artefact `MotionStudio-windows-x64-non-signe`
  (14 jours). Lot 0.6 (non vérifié sur un vrai Windows) : voix par défaut = voix gratuite (Piper dans la fenêtre), enregistrement
  d'écran par l'app (desktopCapturer et MediaRecorder dans une fenêtre cachée) avec le journal des clics d'uiohook-napi.
  Voir la section suivante et `docs/sessions/lot-0-6-piper.md`.
- **Mise à jour** : `MS_MAJ_URL` (R2 compatible S3, fournisseur « generic ») ; `electron-updater` à brancher avec.
