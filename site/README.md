# Page publique de MotionStudio

Page de présentation, français (`/`) et anglais (`/en/`), servie par un Worker Cloudflare de fichiers statiques
(`motionstudio-site`) sur `motionstudio.morain.fr`. Depuis le 22/12, elle présente MotionStudio comme un logiciel libre et gratuit : plus de prix ni de
formulaire d'invitation, une section finale à trois liens (studio web, téléchargement de l'app, code source) et la page de
confidentialité (`/confidentialite/`, `/en/privacy/`, texte dans `src/i18n`, clé `confidentialite`). Les adresses du dépôt,
des téléchargements et du studio sont dans `src/i18n/liens.ts`.

Astro 7 (sortie statique dans `dist/`), `motion` (entrées, barre de rendu), `gsap` + ScrollTrigger (couture du hero,
changement de couleur d'en-tête par chapitre), `lenis` (défilement). Pas de React, pas de Tailwind, CSS écrit à la main.
Direction : « Type and nothing else » (`.taste-skill/direction.json`, graine 1558821776), papier `#f4f3f0`, encre
`#141414`, accent `#ff5b2e`, encre submergée `#7a2410`, Big Shoulders 800 + Public Sans 400/600 auto-hébergées.

## Structure

| Chemin | Rôle |
| --- | --- |
| `src/pages/index.astro`, `src/pages/en/index.astro`, `src/pages/404.astro` | Les trois pages ; FR et EN rendent le même `Page.astro` avec leur dictionnaire. |
| `src/i18n/fr.ts`, `src/i18n/en.ts` | Tout le texte, un fichier par langue (EN a la forme de FR, typé), et les storyboards réels des exemples. `typo.ts` pose apostrophes courbes et espaces insécables du français à la construction. Un texte changé dans l'une se change dans l'autre. |
| `src/content/docs/<fr\|en>/<id>.md`, `src/docs/plan.ts` | La documentation (`/docs/`, `/en/docs/`) : une page Markdown par langue, ordre et adresses dans le plan. Ajouter une page = le plan + deux fichiers ; `tests/site-docs.test.ts` contrôle le tout. |
| `src/layouts/Docs.astro`, `src/styles/docs.css`, `src/scripts/docs.ts` | Mise en page, styles et recherche de la doc. Vignettes des scènes : `scripts/vignettes-docs.py`. |
| `src/components/` | Un composant par section : `Header`, `Hero`, `Film`, `Champ`, `Barre`, `Phrase`, `Demos`, `Choix`, `Fonctions`, `Prix`, `Faq`, `Fin`, `Pied`. |
| `src/styles/global.css` | Tout le CSS (jetons, chapitres, sections, téléphone, mode réduit). |
| `src/scripts/main.ts` | Le seul script : Lenis, couture du hero, couleur d'en-tête, entrées, film du haut, champ géant, barre de rendu, liste de fonctions, démos. |
| `public/` | Copié tel quel dans `dist/` : `medias/` (films, affiches, bande des scènes), `polices/` (woff2 + licences OFL), `og.jpg`, `favicon.svg`, `robots.txt`, `sitemap.xml`. |
| `worker.js` | Ne sert que `/medias/*` : rend les plages d'octets (206) que Safari exige pour lire une vidéo, à partir des fichiers de `dist/`. |
| `wrangler.jsonc` | Worker `motionstudio-site`, `assets.directory` = `./dist`, domaine `motionstudio.morain.fr`, offre gratuite, sans D1. |
| `scripts/medias.sh` | Refait `public/medias/` depuis `films/` (ffmpeg seulement). `zsh site/scripts/medias.sh exemples` ne refait que les deux films du champ géant (`exemple-ferrand`, `exemple-morain`). |
| `scripts/captures-app.mjs` | Captures de la section `Choix` (`public/medias/app/`) dans la vraie app installée, FR et EN, vrai modèle, données à part ; à convertir ensuite en WebP avec `cwebp`. |
| `scripts/captures.ts` | Captures à 1440, 1024 et 390 px dans `captures/` (page entière, premier écran, 9:16, mode réduit), contrôle de contraste, titres, poids : `captures/rapport.json`. |

`node_modules/`, `dist/`, `.astro/`, `.wrangler/` et `.taste-skill/` sont hors git.

## Construire, prévisualiser, vérifier, déployer

Depuis `site/` (premier lancement : `bun install`) :

```bash
bun run build                                              # construit dist/ (FR, EN, 404)
bun run dev                                                # Astro seul, rechargement à chaud (pas de plages d'octets)
../service/node_modules/.bin/wrangler dev --port 8790      # aperçu fidèle de dist/ avec worker.js : http://127.0.0.1:8790 et /en/
../service/node_modules/.bin/wrangler deploy --dry-run     # contrôle de la configuration, sans rien envoyer
../service/node_modules/.bin/wrangler deploy               # mise en ligne (compte « MORAIN Account »), après relecture
```

Toujours reconstruire avant `wrangler dev` ou `deploy` : le Worker sert `dist/`, pas les sources. Wrangler vient du
service (4.171.1, même version partout).

Contrôle de la page (skill `design-taste-frontend`), depuis `site/dist` pour que les chemins en `/` se résolvent :

```bash
node ~/Documents/08_IA/00_Skills/design-taste-frontend/scripts/lint.mjs src
cd dist && node ~/Documents/08_IA/00_Skills/design-taste-frontend/scripts/inspect.mjs index.html --out ../.taste-skill/inspect
```

Depuis la racine du dépôt, aperçu lancé :

```bash
zsh site/scripts/medias.sh            # refaire les médias (films/ requis)
bun site/scripts/captures.ts          # captures et rapport
```

## Comportement

- **Hero** : deux champs, couture à mi-hauteur. Au défilement, le champ orange monte (ScrollTrigger, transform seulement)
  jusqu'à submerger les deux lignes. Le titre n'existe qu'une fois (h1) ; sous la couture, une fenêtre qui monte avec
  le champ repeint les mêmes lettres en `#7a2410` (texte d'un pseudo-élément).
- **Couleur par chapitre** : chaque section porte `data-chapitre` (papier, encre, accent) ; l'en-tête fixe prend le fond et
  l'encre du chapitre sous lui, 300 ms. Jamais de fond recoloré au milieu d'une section.
- **Film du haut** : trois versions (16:9, 9:16, English), bande des sept scènes cliquable, jouée seulement quand visible.
- **Champ géant** : champ prérempli avec `saasradar.fr`. Trois exemples aux vrais storyboards (`saasradar.fr`,
  `Un ébéniste à Tours, chêne et noyer` = atelier Ferrand, `morain.fr`), chacun avec son film ; une ligne du storyboard
  amène le film à sa scène. Toute autre saisie : « Celui-là, tu le tournes toi-même » et un bouton vers la section
  finale. Jamais de storyboard inventé. Les exemples ne suivent pas la langue
  (leurs films sont en français) ; seul `saasradar.fr` a une version anglaise.
- **Fonctions** : liste de commandes filtrable au clavier, flèches, et touche affichée = ligne choisie.
- **Section finale** (`#commencer`) : trois liens, studio web, téléchargement (dernière version publiée sur GitHub), code source.
- **Réduire les animations** : plus de Lenis, ni de couture, ni d'entrées, ni de lecture automatique (commandes natives sur
  les vidéos), tout le contenu visible. Sans JavaScript, la page est complète et statique.
- Les entrées partent de 25 % d'opacité (jamais invisible) : un défilement qui saute ne laisse pas de trou.

## Contenu

Tous les films montrés sont de vrais rendus de MotionStudio : `ref-phase3` (et ses versions 9:16 et anglaise) en haut
de page et dans le champ géant, `ref-phase1` (scène libre et graphique), `usage-saasradar-voix` (voix off « Thomas »,
musique « Wallpaper » de Kevin MacLeod, CC BY 4.0, créditée sur la page), `ref-phase2` (atelier Ferrand, inventé pour
l'essai, dit sur la page), `test-zoom` (visite filmée) et `morain` (morain.fr, le site d'Alexis, extrait sans son).
Aucun client, aucune date promise. Polices : Big Shoulders et Public Sans, licence SIL OFL (textes dans
`public/polices/`).
