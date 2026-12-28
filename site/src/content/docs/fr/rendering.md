---
titre: Formats et rendu
description: Quatre formats qui ont chacun leur mise en page, trois qualités, deux moteurs de rendu et plusieurs façons d'exporter.
---

## Quatre formats

| Format | Taille en 1080p | Pour |
| --- | --- | --- |
| `16:9` | 1920 × 1080 | Site, YouTube, présentation |
| `4:5` | 1080 × 1350 | Fil LinkedIn, Instagram, Facebook |
| `1:1` | 1080 × 1080 | Fil, publicité |
| `9:16` | 1080 × 1920 | Reels, Shorts, TikTok, stories |

Un format n'est pas un recadrage. Chaque gabarit a une mise en page par forme : en 16:9, le titre se pose à gauche de la capture, en 9:16, au-dessus. Changer de format ne réécrit rien et ne coûte aucun appel au modèle.

```bash
bun scripts/ms.ts rendre films/exemple --format 9:16
bun scripts/ms.ts rendre films/exemple --tous-formats    # les quatre, dans exports/
```

Regarde quand même le résultat. En 9:16, le studio peut afficher les zones que TikTok, Reels et Shorts couvrent avec leurs boutons.

## Trois qualités

| Qualité | Usage |
| --- | --- |
| `720p` | Un envoi par message |
| `1080p` | Les réseaux, le réglage par défaut |
| `4k` | Un grand écran. Rendu environ trois fois plus long, fichier lourd |

Tous les films sont à 30 images par seconde.

## Deux moteurs

Le moteur serveur pilote un Chrome sans fenêtre. C'est celui de la ligne de commande. Le moteur web calcule le film dans une page : c'est celui du studio web et de l'app, qui repasse au moteur serveur en cas d'échec.

```bash
bun scripts/ms.ts rendre films/exemple --moteur web
```

Les deux dessinent les mêmes composants. Une différence de confidentialité existe : le moteur web de Remotion envoie ton adresse IP à remotion.pro à chaque rendu. Voir [Données et coûts](/docs/donnees-et-couts/).

## Combien de temps

Environ une seconde de calcul par seconde de film en 1080p, sur un Mac Apple Silicon. Le premier rendu est plus long, le temps de préparer les caches. Les vidéos importées et les maquettes 3D ralentissent.

Rends un film à la fois. Deux rendus en parallèle se disputent la même mémoire et finissent tous les deux plus tard.

## Les versions

Chaque rendu est gardé dans `rendus/v1`, `v2` et ainsi de suite, avec le storyboard qui l'a produit. Pour revenir en arrière :

```bash
bun scripts/ms.ts revenir films/exemple 1
```

## Exporter autre chose qu'un film

| Besoin | Commande |
| --- | --- |
| Une scène seule | `ms exporter <film> --scene 3` |
| La même sans fond, à poser dans un montage | `ms exporter <film> --scene 3 --webm` |
| Les sous-titres en calque transparent | `ms exporter <film> --sous-titres` |
| Un GIF, une image par scène et le texte du post | `ms pack <film>` |

`ms` est ici l'abrégé de `bun scripts/ms.ts`. Ces exports existent aussi dans l'onglet Export du studio.
