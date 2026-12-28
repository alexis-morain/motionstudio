---
titre: Partir d'une source
court: Partir d'une source
description: Un site, un brief, un article ou un PDF, une marque, un film de référence, une prise face caméra, un enregistrement d'écran.
---

Le film est bon quand la matière est bonne. Voici tout ce que MotionStudio sait lire. Dans cette page, `ms` abrège `bun scripts/ms.ts`.

## Un site

```bash
ms film https://exemple.fr films/exemple --brief "L'angle, le public, la fin"
```

L'étude lit la page que tu donnes, pas tout le site. Donne l'adresse de la page produit plutôt que l'accueil si le film parle d'une fonction. `--exemple <adresse>` ajoute une seconde page à étudier, par exemple une réalisation.

Une page protégée contre les robots, derrière une connexion ou vide sans clic donnera une étude pauvre. Passe alors par un brief et des images.

## Un brief

```bash
ms film --sans-site films/portes-ouvertes --format 1:1 --duree 15 \
  --brief "Brasserie de la Fermette. Portes ouvertes samedi 13 mars, de 10 h à 18 h. Visite des cuves à 11 h et 15 h. Entrée libre."
```

Pose tes photos dans `images/` : elles deviennent des scènes. Le modèle choisit une charte d'après le sujet. Tous les faits viennent du brief, donc un chiffre oublié ne peut pas apparaître dans le film.

## Un article ou un PDF

```bash
ms film --sans-site films/article --article article.txt --brief "L'angle à garder"
```

Le texte est lu jusqu'à 20 000 caractères et sert de source aux contrôles. Les PDF s'ouvrent depuis le studio, avec « Un article ou un PDF ». Le fichier est lu sur ta machine.

## Un modèle de film

| `--modele` | Durée visée | Format | Particularité |
| --- | --- | --- | --- |
| `lancement` | 20 à 30 s | 16:9 | |
| `explainer` | 35 à 60 s | 16:9 | voix off |
| `entreprise` | 25 à 35 s | 16:9 | |
| `social` | 12 à 18 s | 9:16 | accroche dès la première seconde |
| `temoignage` | 15 à 25 s | 4:5 | citation mot pour mot |
| `annonce` | 12 à 20 s | 1:1 | date et lieu |

`--duree` et `--format` l'emportent toujours. Dans le studio, « Garder comme modèle » enregistre la structure d'un film qui te plaît : l'ordre des scènes, les durées et les transitions, sans aucun texte ni image.

## Une marque

Une fois un site étudié, garde sa charte pour les films suivants :

```bash
ms marque enregistrer films/exemple exemple
ms marque fait exemple "120 chantiers depuis 2015" --source https://exemple.fr/a-propos
ms film --marque exemple films/exemple-2 --brief "La nouvelle offre"
```

Les faits validés comptent comme des sources. C'est la bonne façon de rendre utilisable un chiffre qui n'est pas sur ta page.

## Un film de référence

```bash
ms reference films/exemple reference.mp4
```

Le moteur repère les coupes et les durées, ton modèle lit les images clés, et une fiche décrit l'ordre des plans. Le storyboard suivant en reprend le rythme. Il reprend une structure, pas des images. Un lien marche aussi si `yt-dlp` est installé. Le modèle doit savoir lire les images.

## Une prise face caméra

```bash
ms facecam films/exemple prise.mov --insert captures/desktop.png
```

Les silences et les hésitations sont coupés. Des mots-clés apparaissent quand tu les dis, et la capture passe en plein cadre quand tu parles de l'écran. La scène se place avant la fin.

## Un enregistrement d'écran

```bash
ms visite https://exemple.fr films/exemple --secondes 12   # la page défile seule
ms ecran films/exemple --secondes 15                       # ton écran, sur Mac
```

La vidéo devient une scène `video`, posée dans une fenêtre de navigateur. Le cadre zoome sur les clics quand ils ont été relevés.

## Une image ou un plan généré

```bash
ms generer films/exemple 4 image --intention "un atelier de menuiserie, lumière du matin"
ms choisir films/exemple 4 <chemin du candidat>
```

Trois candidats par demande, avec un plafond de 0,50 € par film. Il faut un service de génération branché. Une photo de ton vrai atelier vaut mieux.
