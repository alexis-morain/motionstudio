---
titre: Premier film
description: Du téléchargement au MP4, avec l'app de bureau, dans le navigateur ou en ligne de commande.
---

Choisis une des trois voies. L'app est la plus simple si tu veux partir d'un site.

## Avec l'app de bureau

1. Télécharge la [dernière version](https://github.com/alexis-morain/motionstudio/releases/latest). Sur Mac (Apple Silicon), l'app est signée et notarisée. Sous Windows, l'installeur n'est pas signé : SmartScreen affiche un avertissement.
2. Au premier lancement, l'app télécharge un Chrome de rendu d'environ 140 Mo, une seule fois.
3. Dans les réglages, branche ton modèle. Si Claude Code est déjà connecté sur ton ordinateur, l'app le trouve. Les autres voies sont dans [Brancher un modèle](/docs/brancher-un-modele/).
4. Clique sur « Faire mon premier film, guidé ». Colle l'adresse de ton site, garde la durée sur « Auto » et lance.
5. Relis la planche. Clique sur une scène pour changer son texte, ou écris ce que tu veux dans « Demander une modification ».
6. Ouvre l'onglet Export, choisis une musique si tu en veux une, puis « Rendre le MP4 ».

Bun, ffmpeg et ffprobe sont dans l'app. Tu n'as rien d'autre à installer.

## Dans le navigateur

Ouvre [le studio web](https://studio.motionstudio.morain.fr), va dans les réglages et saisis une clé API. Décris ton film, ajoute tes images, lance l'écriture. Le rendu se calcule dans la page : garde l'onglet ouvert.

Le studio web ne peut pas étudier un site. Un navigateur interdit à une page d'en lire une autre, il faudrait un serveur, et il n'y en a pas.

## En ligne de commande

Il faut [Bun](https://bun.sh) 1.3 ou plus récent, `ffmpeg` et `ffprobe`, et environ 2 Go de disque.

```bash
git clone https://github.com/alexis-morain/motionstudio && cd motionstudio
bun install
bun scripts/bruitages.ts      # les bruitages, fabriqués avec ffmpeg
bun scripts/musiques.ts       # trois musiques CC BY, environ 2 minutes
```

Les deux dernières lignes ne servent qu'avec `--bruitages` et `--musique`. Tu peux les remettre à plus tard.

Branche un modèle, ici un abonnement Claude, puis vérifie l'installation :

```bash
export MS_CLAUDE=cli-client
bun scripts/ms.ts verifier
```

`verifier` donne une ligne par point, ✓ ou ✗, avec la commande qui répare. Fais ensuite le film :

```bash
bun scripts/ms.ts film https://exemple.fr films/exemple --duree 25 --format 16:9
```

Au bout d'une à deux minutes, ouvre `films/exemple/STORYBOARD.md`. Corrige en une phrase si besoin, puis rends :

```bash
bun scripts/ms.ts demande films/exemple 3 "raccourcis le titre"
bun scripts/ms.ts rendre films/exemple --musique wallpaper --bruitages
```

Le film est `films/exemple/film.mp4`. Le premier rendu prend environ une minute pour 25 secondes de film, le temps de préparer les caches. Les suivants vont bien plus vite.

## Obtenir un bon premier jet

Le brief compte plus que les réglages. Trois lignes suffisent : à qui parle le film, l'idée à retenir, ce que la personne doit faire à la fin.

```bash
bun scripts/ms.ts film https://exemple.fr films/exemple \
  --brief "Pour des artisans qui font leurs devis le soir. Idée : le devis part depuis le chantier. Fin : essai gratuit sur exemple.fr."
```

Une seule idée par film. Si tu en as trois, fais trois films : chacun prend quelques minutes.

## Ensuite

[Partir d'autre chose qu'un site](/docs/sources/), [retoucher](/docs/retoucher/), [ajouter une voix off](/docs/son/).
