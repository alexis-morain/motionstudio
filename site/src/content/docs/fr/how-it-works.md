---
titre: Comment ça marche
description: Le trajet complet d'une adresse à un MP4, étape par étape, avec ce que chaque étape lit, écrit et refuse.
---

Tout passe par un dossier. Chaque étape lit des fichiers, en écrit d'autres, et peut être relancée seule. Rien n'est caché dans une base de données.

## 1. L'étude

Un navigateur ouvre ta page, en version ordinateur puis téléphone. Il en relève :

- les textes : titre, sous-titres, paragraphes, boutons, avis de clients ;
- la charte : fond, texte, accent, couleurs de série, rayons, ombres, thème sombre s'il existe ;
- la police, reprise du site ou de Google Fonts, sinon une police de repli ;
- le logo, avec une pastille s'il se confond avec le fond ;
- des captures de la page et de ses sections.

Compte une dizaine de secondes. Le résultat est `etude.json`. Sans site, l'étude part de ton brief et le modèle propose une charte d'après le sujet. Voir [Partir d'une source](/docs/sources/).

## 2. Le storyboard

Le modèle reçoit les textes relevés, les extraits chiffrés de la page, ton brief, la durée voulue, la liste des [types de scènes](/docs/types-de-scenes/) et celle des mots interdits. Il répond par un JSON : une suite de scènes avec leurs textes, leurs durées et leurs transitions.

Il ne choisit ni les coordonnées ni les tailles. Les gabarits s'en occupent, format par format.

## 3. Les contrôles

Avant que tu voies quoi que ce soit, le moteur vérifie la réponse : structure, chiffres, citations, noms, mots bannis, durées de lecture, puis mise en page mesurée dans un navigateur. En cas de refus, le modèle reçoit la raison exacte et recommence. Il a trois essais.

C'est la partie du projet qui a demandé le plus de travail. Elle a [sa propre page](/docs/controles/).

## 4. Les scènes libres

Si aucun gabarit ne convient, le modèle peut demander une scène libre, deux au plus dans un premier storyboard. Il en écrit alors le code, compilé et exécuté dans un bac à sable. Après quatre échecs, un gabarit prend la place. Voir [Scènes libres](/docs/scenes-libres/).

## 5. Ta relecture

Le moteur s'arrête là, sauf si tu passes `--auto`. Tu lis `STORYBOARD.md` ou la planche du studio, tu corriges un texte, tu demandes un changement en une phrase. Chaque demande passe par les mêmes contrôles et s'annule.

## 6. Le son

La voix off est synthétisée scène par scène. Les sous-titres se calent sur les mots entendus. Les bruitages tombent sur les coupes. La musique baisse sous la voix, puis le tout est ramené à −15 LUFS. Voir [Voix, sous-titres, musique](/docs/son/).

## 7. Le rendu

Remotion affiche chaque image du film dans un navigateur sans fenêtre et ffmpeg assemble le tout. Un film de 25 secondes fait 750 images. Compte environ une seconde de calcul par seconde de film une fois les caches prêts. Voir [Formats et rendu](/docs/rendu/).

## Ce que contient un dossier de film

```text
films/exemple/
  projet.json        réglages de création : adresse, brief, durée, plafond
  etude.json         ce qui a été relevé sur le site
  storyboard.json    le film : charte, scènes, format, réglages de son
  STORYBOARD.md      le même, à lire
  captures/ images/ polices/ voix/
  libres/            code des scènes libres
  historique/        storyboards d'avant chaque demande
  rendus/v1/ v2/     chaque rendu, gardé
  film.mp4           le dernier rendu
  vignette.jpg       une image du film
  planche.png        toutes les scènes sur une page
  rendu.json         durée de calcul, niveau sonore, défauts
  couts.json         chaque appel payant ou compté
  CREDITS.txt        à recopier si une musique ou une voix l'exige
```

`storyboard.json` est la seule source du film. Si tu le modifies à la main, l'aperçu et le rendu suivent.
