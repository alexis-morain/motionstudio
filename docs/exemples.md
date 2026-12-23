# Films d'exemple

Six films faits par MotionStudio le 23/12/2026 pour la galerie du studio (`#/exemples`) et la section « Exemples » du site.
Chaque commande est passée par `bun scripts/exemple.ts lancer`, qui la minute et la note dans `exemples/<slug>/journal.json` ;
`bun scripts/exemple.ts preuve <slug>` en tire `preuve.json` avec `couts.json` et `rendu.json` du film. Ce fichier est refait par
`bun scripts/exemple.ts doc`.

Conditions : MacBook d'Alexis (Apple Silicon), modèle par Claude Code (`MS_CLAUDE=cli-client`, abonnement Max, donc 0 € réel),
caches chauds (Chrome de rendu et navigateur d'étude déjà téléchargés, environ 230 Mo au tout premier film). Le temps compte
le calcul de la machine et les retouches demandées au modèle, pas le temps de relecture humaine. L'équivalent API est le coût
que Claude Code annonce pour chaque appel, au prix public de l'API.

| Film | Modèle | Format | Source | Durée | Fait en | Essais | Appels | Équivalent API | État | Aperçu |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| [MotionStudio](#lancement-motionstudio) | lancement | 16:9 | motionstudio.morain.fr | 28,5 s | 1 min 41 | 1 | 3 | 0,38 $ | retouché (3) | 1,52 Mo |
| [Booklibre](#social-booklibre) | social | 9:16 | booklibre.app | 18,4 s | 49 s | 1 | 1 | 0,17 $ | brut | 1,30 Mo |
| [SaaS Radar](#explainer-saasradar) | explainer | 16:9 | saasradar.fr | 49,6 s | 1 min 51 | 1 | 1 | 0,20 $ | brut | 3,00 Mo |
| [morain.fr](#entreprise-morain) | entreprise | 16:9 | morain.fr | 38,1 s | 1 min 53 | 1 | 2 | 0,28 $ | retouché (1) | 2,38 Mo |
| [Atelier Vasseur](#temoignage-atelier) | temoignage | 4:5 | brief (marque fictive) | 28,3 s | 1 min 46 | 1 | 4 | 0,58 $ | retouché (2) | 1,19 Mo |
| [Brasserie de la Fermette](#annonce-portes-ouvertes) | annonce | 1:1 | brief (marque fictive) | 18,6 s | 1 min 39 | 2 | 5 | 0,74 $ | retouché (1) | 0,70 Mo |

Poids des aperçus livrés (720p, H.264 CRF 28, et poster) : 10,1 Mo pour 6 films.

## Détail

### MotionStudio

<a id="lancement-motionstudio"></a>

Le film de lancement de MotionStudio, tiré de son propre site : captures réelles, couleurs et police relevées sur la page, accroche et fin sur fond orange, musique et bruitages.

- Fonctions montrées : captures du site, charte relevée sur le site, temps forts, musique du catalogue, bruitages.
- Étapes : étude et storyboard 26,1 s ; rendu 27,5 s ; retouche 11,6 s ; retouche 10,5 s ; rendu 25,0 s. Total 1 min 41.
- Modèle : 3 appel(s), storyboard en 1 essai(s), 2 retouche(s) demandée(s). Fournisseur : Claude Code de l'utilisateur (facturé à l'utilisateur).
- Coût réel : 0,00 $. Équivalent API : 0,38 $.
- Rendu : non mesuré, film de 28,5 s. Contrôle de mise en page : aucun défaut.
- Retouches : Scène 6 : « Avec ton Claude » remplacé par « Avec ton modèle d’IA », demandé en une phrase (ms demande), parce que le site étudié ne parlait encore que de Claude. Scène 3 : « Storyboard par Claude » remplacé par « Storyboard par ton IA », même raison (ms demande). Une apostrophe droite remplacée par une apostrophe courbe dans storyboard.json, à la main.

```bash
bun scripts/ms.ts film https://motionstudio.morain.fr films/ex-lancement-motionstudio --modele lancement --brief "Lancement de MotionStudio : logiciel libre et gratuit qui fait un film de lancement à partir d'un site, sur ta machine, avec ton modèle d'IA."
bun scripts/ms.ts rendre films/ex-lancement-motionstudio --musique wallpaper --bruitages
bun scripts/ms.ts demande films/ex-lancement-motionstudio 6 "Le produit accepte maintenant plusieurs modèles d'IA, pas seulement Claude. Remplace le titre « Avec ton Claude » par « Avec ton modèle d'IA » et son détail par « Claude, OpenAI, Ollama… sans compte ». Ne change rien d'autre."
bun scripts/ms.ts demande films/ex-lancement-motionstudio 3 "Remplace « Storyboard par Claude » par « Storyboard par ton IA ». Ne change rien d'autre."
bun scripts/ms.ts rendre films/ex-lancement-motionstudio --musique wallpaper --bruitages
```

### Booklibre

<a id="social-booklibre"></a>

Un post vertical de 18 s tiré de booklibre.app, en anglais comme le site : une accroche chiffrée, les vraies photos de l’app, le chiffre de la page qui monte, puis l’adresse.

- Fonctions montrées : format vertical, accroche dès la première seconde, musique du catalogue, film en anglais, langue du site, film de 18,4 s pour 15 s demandées, signalé par le moteur.
- Étapes : étude et storyboard 28,2 s ; rendu 21,1 s. Total 49 s.
- Modèle : 1 appel(s), storyboard en 1 essai(s). Fournisseur : Claude Code de l'utilisateur (facturé à l'utilisateur).
- Coût réel : 0,00 $. Équivalent API : 0,17 $.
- Rendu : non mesuré, film de 18,4 s. Contrôle de mise en page : aucun défaut.
- Retouches : aucune, film tel que sorti du moteur.

```bash
bun scripts/ms.ts film https://booklibre.app films/ex-social-booklibre --modele social --format 9:16 --duree 15 --brief "Post vertical pour faire connaître Booklibre, une seule idée."
bun scripts/ms.ts rendre films/ex-social-booklibre --musique wallpaper --bruitages
```

### SaaS Radar

<a id="explainer-saasradar"></a>

Un explainer de 50 s tiré de saasradar.fr : voix off du Mac, sous-titres calés au mot, un graphique dont les trois chiffres sont ceux de la page, le parcours en quatre étapes et la fin sur le logo.

- Fonctions montrées : voix off du Mac, sous-titres, graphique sourcé, musique du catalogue, film de 49,6 s pour 45 s demandées, signalé par le moteur.
- Étapes : étude et storyboard 61,0 s ; rendu 50,3 s. Total 1 min 51.
- Modèle : 1 appel(s), storyboard en 1 essai(s). Fournisseur : Claude Code de l'utilisateur (facturé à l'utilisateur).
- Coût réel : 0,00 $. Équivalent API : 0,20 $.
- Rendu : non mesuré, film de 49,6 s. Contrôle de mise en page : aucun défaut.
- Retouches : aucune, film tel que sorti du moteur.

```bash
bun scripts/ms.ts film https://saasradar.fr films/ex-explainer-saasradar --modele explainer --duree 45 --voix mac:Thomas --brief "Explainer de SaaS Radar : comment un indépendant trouve le bon logiciel pour son activité, avec des avis en français."
bun scripts/ms.ts rendre films/ex-explainer-saasradar --musique inspired --sous-titres --bruitages
```

### morain.fr

<a id="entreprise-morain"></a>

La présentation d’un freelance tirée de morain.fr : ses deux services, un chiffre et un avis client repris de la page, la photo et les couleurs du site, l’appel à réserver.

- Fonctions montrées : charte relevée sur le site, captures du site, musique du catalogue, citation d’un client recopiée du site, film de 38,1 s pour 30 s demandées, signalé par le moteur.
- Étapes : étude et storyboard 31,3 s ; rendu 34,4 s ; retouche 12,1 s ; rendu 35,0 s. Total 1 min 53.
- Modèle : 2 appel(s), storyboard en 1 essai(s), 1 retouche(s) demandée(s). Fournisseur : Claude Code de l'utilisateur (facturé à l'utilisateur).
- Coût réel : 0,00 $. Équivalent API : 0,28 $.
- Rendu : non mesuré, film de 38,1 s. Contrôle de mise en page : aucun défaut.
- Retouches : Scène 6 : le nom de l’auteur de l’avis, présent sur le site mais oublié par le storyboard, ajouté en une phrase (ms demande).

```bash
bun scripts/ms.ts film https://morain.fr films/ex-entreprise-morain --modele entreprise --duree 30 --brief "Présentation d'Alexis Morain, freelance : ce qu'il fait, pour qui, une preuve, comment le contacter."
bun scripts/ms.ts rendre films/ex-entreprise-morain --musique daily-beetle --bruitages
bun scripts/ms.ts demande films/ex-entreprise-morain 6 "Ajoute l'auteur de la citation, tel qu'il est sur le site : Kamel Zouaoui, Fondateur & CEO, Prêt de Confiance. Ne change pas le texte de la citation."
bun scripts/ms.ts rendre films/ex-entreprise-morain --musique daily-beetle --bruitages
```

### Atelier Vasseur

<a id="temoignage-atelier"></a>

Un témoignage en 4:5 parti d’un brief de quelques lignes, sans site : la charte bois et la police choisies d’après le sujet, la citation de la cliente mot pour mot, une scène libre où une bibliothèque se monte au trait, écrite en code par le modèle.

- Fonctions montrées : sans site, depuis un brief, charte d’après le sujet, citation mot pour mot, scène libre, film de 28,3 s pour une cible de 15 à 25 s, signalé par le moteur.
- Étapes : storyboard depuis le brief 27,9 s ; scène libre 36,1 s ; rendu 19,4 s ; rendu 22,3 s. Total 1 min 46.
- Modèle : 4 appel(s), storyboard en 1 essai(s), scène libre en 1 essai(s). Fournisseur : Claude Code de l'utilisateur (facturé à l'utilisateur).
- Coût réel : 0,00 $. Équivalent API : 0,58 $.
- Rendu : non mesuré, film de 28,3 s. Contrôle de mise en page : aucun défaut.
- Retouches : Scène libre ajoutée en une phrase (ms libre --inserer) : c’est une demande, pas une correction. Rendu refait après une correction du moteur : le grand guillemet de la citation mordait la première ligne avec la police Fraunces ; il est désormais dessiné.

```bash
bun scripts/ms.ts film --sans-site films/ex-temoignage-atelier --modele temoignage --format 4:5 --titre "Atelier Vasseur" --brief "Atelier Vasseur, ébéniste à Angers : bibliothèques, cuisines et escaliers sur mesure en chêne et en noyer (marque inventée pour l'exemple). Témoignage de Claire Martin, cliente à Angers, à citer mot pour mot : « Il a refait toute notre bibliothèque en chêne en trois semaines. Tout tombe juste, au millimètre. On l'a déjà recommandé deux fois. » Preuves : devis sous 48 h, 120 chantiers depuis 2015. Fin : Atelier Vasseur, Angers, devis sous 48 h."
bun scripts/ms.ts libre films/ex-temoignage-atelier 3 "Une bibliothèque en chêne se monte au trait, sans texte : les montants puis les étagères se posent une à une, de bas en haut, dans les couleurs de la charte, comme un plan d'ébéniste qui prend forme." --inserer
bun scripts/ms.ts rendre films/ex-temoignage-atelier --musique inspired --bruitages
bun scripts/ms.ts rendre films/ex-temoignage-atelier --musique inspired --bruitages
```

### Brasserie de la Fermette

<a id="annonce-portes-ouvertes"></a>

Une annonce carrée partie d’un brief de quatre lignes : la date sur une page de calendrier écrite en code par le modèle, le programme de la journée, puis l’entrée libre et l’inscription. Toutes les données viennent du brief.

- Fonctions montrées : sans site, depuis un brief, date et lieu du brief, musique du catalogue, bruitages, scène libre, storyboard refusé une fois par le moteur (trop long), réécrit seul, film de 18,6 s pour 15 s demandées, signalé par le moteur.
- Étapes : storyboard depuis le brief 32,4 s ; rendu 12,9 s ; scène libre 40,1 s ; rendu 13,6 s. Total 1 min 39.
- Modèle : 5 appel(s), storyboard en 2 essai(s), scène libre en 1 essai(s). Fournisseur : Claude Code de l'utilisateur (facturé à l'utilisateur).
- Coût réel : 0,00 $. Équivalent API : 0,74 $.
- Rendu : non mesuré, film de 18,6 s. Contrôle de mise en page : aucun défaut.
- Retouches : Accroche remplacée par une scène libre en une phrase (ms libre) : le premier jet ne montrait que du texte, petit dans le format carré, et coupait « 13 / mars ».

```bash
bun scripts/ms.ts film --sans-site films/ex-annonce-portes-ouvertes --modele annonce --format 1:1 --duree 15 --titre "Brasserie de la Fermette" --brief "Brasserie de la Fermette, brasserie artisanale près de Laval (marque inventée pour l'exemple). Portes ouvertes le samedi 13 mars 2027, de 10 h à 18 h. Visite des cuves à 11 h et à 15 h, dégustation des trois bières de printemps, entrée libre. Inscription pour la visite à l'accueil de la brasserie."
bun scripts/ms.ts rendre films/ex-annonce-portes-ouvertes --musique daily-beetle --bruitages
bun scripts/ms.ts libre films/ex-annonce-portes-ouvertes 2 "Une grande page de calendrier détachable occupe le cadre : « Samedi » en haut, « 13 » énorme au centre, « mars » dessous, puis « Portes ouvertes » qui s'imprime en bas comme un tampon ; la page tombe en place d'un léger mouvement, dans les couleurs de la charte."
bun scripts/ms.ts rendre films/ex-annonce-portes-ouvertes --musique daily-beetle --bruitages
```

## Conditions de mesure, à savoir

Le 23/12, sur ce Mac, le Chrome Headless Shell 158 que Remotion télécharge ne déclenchait plus `requestAnimationFrame` :
rendu, contrôle de mise en page et 5 tests de `tests/lint.test.ts` échouaient sur « Waiting for root component to load »,
dans ce dépôt comme dans le dépôt principal. Les six films ont été faits avec `MS_CHROME` pointé sur le headless shell 149
de Playwright (`~/Library/Caches/ms-playwright/chromium_headless_shell-1228/…`). Un premier passage du film de lancement,
qui a téléchargé Chrome et vu son contrôle de mise en page échouer, a été écarté et refait : il n'est pas compté.

## Pour que les exemples tournent sur le site public (proposition, rien n'est fait)

- Tel quel, ça tient : `bun run build` du site copie les aperçus dans `public/medias/exemples/` (10 Mo en tout, le plus gros
  fichier fait 3 Mo, sous la limite de 25 Mio par fichier des assets Workers) et `worker.js` sert déjà `/medias/*` par plages
  pour Safari. Le studio web les embarque aussi (dossier public commun `ui/public/`). Il suffit de construire et déployer.
- Si la galerie grossit (plus d'une dizaine de films, ou des versions 1080p) : un bucket R2 `motionstudio-medias` sur le
  compte « MORAIN Account », servi sur `medias.motionstudio.morain.fr` (domaine personnalisé R2, cache long, en-tête
  `accept-ranges`), envoi par `wrangler r2 object put` depuis une commande `exemple.ts publier`. Le dépôt ne garderait que
  les posters et le catalogue, avec l'adresse R2 de chaque vidéo. Coût : stockage R2 sous le palier gratuit (10 Go), sortie gratuite.
- Le dépôt public reçoit `exemples/` et `docs/exemples.md` (ajoutés à `PUBLIES`) : sans eux, les liens du README seraient morts.
