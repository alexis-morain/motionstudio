---
titre: Retoucher un film
court: Retoucher
description: Demander un changement en une phrase, comparer des accroches, changer de style, doubler dans une autre langue, revenir en arrière.
---

Le premier jet est un point de départ. Quatre des six films de la galerie ont été retouchés. Ici, `ms` abrège `bun scripts/ms.ts`.

## En une phrase

```bash
ms demande films/exemple 3 "titre plus court, et parle du prix"
```

Seule la scène désignée change. La nouvelle version passe les contrôles de chiffres et de mise en page. Si elle échoue, l'ancienne reste.

Dans le studio, le champ s'appelle « Demander une modification ». À l'arrêt, clique sur un élément de l'aperçu : la demande part de lui.

Sois précis sur ce qui ne doit pas bouger. « Remplace X par Y. Ne change rien d'autre. » marche très bien.

## À la main

Dans le studio, clique sur une scène : ses textes, sa transition, son fond et ses bruitages s'ouvrent à droite. C'est plus rapide qu'une demande pour un mot, et ça ne coûte rien. Tout s'enregistre seul.

En ligne de commande, modifie `storyboard.json`. Voir [Le storyboard](/docs/storyboard/).

## Comparer avant de choisir

```bash
ms variantes films/exemple      # trois accroches
ms directions films/exemple     # trois styles : couleurs, police, formes
```

Le film ne change pas tant que tu n'as pas choisi. L'accroche mérite cet effort plus que le reste : c'est elle qui décide si on regarde la suite.

## Changer la durée

Dans la timeline, tire le bord droit d'une scène. Une scène ne descend pas sous le temps de lecture de ses textes. Pour gagner trois secondes, coupe un texte ou supprime une scène.

## Une autre langue

```bash
ms doubler films/exemple en --voix mac:Daniel
```

Tu obtiens une copie, `films/exemple-en`, avec les textes traduits, les chiffres inchangés et une voix de la langue. Les durées bougent peu. Français, anglais, espagnol, allemand et italien sont proposés. Les captures, elles, restent dans la langue du site.

## Un autre format

Change-le en haut de l'éditeur ou avec `--format`. Pour garder deux versions qui évoluent séparément :

```bash
ms copier films/exemple films/exemple-vertical --format 9:16
```

## Revenir en arrière

| Pour annuler | Fais |
| --- | --- |
| La dernière demande | `ms annuler films/exemple`, ou « Annuler la dernière modification » |
| Tout depuis un rendu | `ms revenir films/exemple 2` |
| Un geste dans le studio | « Annuler » en haut de l'éditeur |

## Tout réécrire

Si l'angle est mauvais, ne retouche pas scène par scène. Relance le storyboard avec un meilleur brief :

```bash
ms storyboard films/exemple --brief "Un seul message : le devis part depuis le chantier."
```

L'étude du site est gardée. Les modifications faites à la main sont remplacées.
