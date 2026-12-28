---
titre: Le storyboard
description: Le fichier qui contient le film. Sa structure, ses durées, ses transitions, ses fonds, et comment l'écrire à la main.
---

`storyboard.json` décrit tout le film : la charte, les scènes dans l'ordre, le format et le son. Le modèle l'écrit, le studio le modifie, le rendu le lit. Tu peux aussi l'ouvrir dans un éditeur de texte.

## Un exemple réel

Voici l'annonce de la Brasserie de la Fermette, une marque inventée pour la galerie. La charte est abrégée.

```json
{
  "da": {
    "fond": "#f6f0e4", "texte": "#2b2118", "accent": "#b4541a",
    "police": { "famille": "Bitter", "fichiers": [{ "poids": "400 900", "chemin": "polices/bitter-400.woff2" }] },
    "logo": null
  },
  "format": "1:1",
  "bruitages": true,
  "scenes": [
    { "type": "ouverture", "duree": 2.4, "nom": "Brasserie de la Fermette" },
    {
      "type": "libre", "duree": 4, "transition": "gauche",
      "intention": "Une grande page de calendrier détachable occupe le cadre…",
      "fichier": "libres/02-grande-page-calendrier.tsx",
      "props": { "jour": "Samedi", "numero": "13", "mois": "mars", "tampon": "Portes ouvertes" }
    },
    {
      "type": "points", "duree": 6.2, "transition": "gauche",
      "points": [
        { "titre": "Visite des cuves", "detail": "À 11 h et à 15 h" },
        { "titre": "Dégustation", "detail": "Les trois bières de printemps" }
      ]
    },
    {
      "type": "fin", "duree": 7, "transition": "rideau",
      "marque": "Brasserie de la Fermette",
      "phrase": "Entrée libre, de 10 h à 18 h",
      "cta": "Inscrivez-vous à l’accueil"
    }
  ]
}
```

## Les règles du fichier

- Entre 1 et 24 scènes, et la dernière est de type `fin`.
- Chaque type a une durée minimale et des longueurs de texte maximales. Elles sont dans [Types de scènes](/docs/types-de-scenes/).
- Une scène dure 20 secondes au plus, sauf `facecam`, qui suit la prise.
- Les chemins sont relatifs au dossier du film.
- Les couleurs s'écrivent en `#rrggbb`.

Un fichier qui ne respecte pas ces règles est refusé avec le nom du champ en cause.

## Les réglages du film

| Champ | Valeurs | Par défaut |
| --- | --- | --- |
| `format` | `16:9`, `4:5`, `1:1`, `9:16` | `16:9` |
| `maquettes` | `plat`, `3d` | `plat` |
| `voixOff` | `{ moteur, voix }` ou `null` | `null` |
| `sousTitres` | `true`, `false` | `false` |
| `bruitages` | `true`, `false` | `false` |
| `tempsForts` | `false` retire les fonds de temps fort | actifs |
| `musique` | `{ chemin, credit }` ou `null` | `null` |

## Les durées

Un texte doit rester assez longtemps pour être lu : une demi-seconde, plus trois dixièmes par mot. Une scène trop courte est allongée. Avec une voix off, la scène dure au moins le temps de la phrase.

Le film peut donc dépasser la durée demandée. Le rendu le dit au-delà de 5 % et donne la raison. Pour raccourcir, enlève des mots ou une scène : baisser les durées ne sert à rien, le moteur les remonte.

Deux scènes se recouvrent pendant la transition, soit dix images ou un tiers de seconde. La durée totale est la somme des scènes moins ces recouvrements.

## Les transitions

`transition` se pose sur la scène qui entre.

| Valeur | Effet | Prise d'office quand |
| --- | --- | --- |
| `rideau` | Un volet de la couleur d'accent | la scène suivante est la fin |
| `glissement` | L'une pousse l'autre | deux captures se suivent |
| `zoom-avant` | On entre dans l'image | un texte mène à une capture |
| `zoom-arriere` | On en sort | une capture mène à un texte |
| `haut` | Raccord vertical | tous les autres cas |
| `bas`, `gauche`, `droite` | Raccords dirigés | jamais, à choisir |

Les raccords gardent la vitesse : la scène qui sort accélère, celle qui entre arrive à la même allure et freine.

## Les fonds de temps fort

L'accroche, la fin et une scène de texte au plus passent sur un fond plein : accent, encre ou thème sombre du site. Le moteur ne le fait que si le contraste suffit, 4,5 pour un texte courant et 3 pour un grand titre. `"fond": "fort"` le demande sur une scène, `"fond": "normal"` le retire.

## Écrire ou corriger à la main

Modifie le fichier, puis contrôle avant de rendre :

```bash
bun scripts/ms.ts lint films/exemple
```

Le studio ouvert sur le même film affiche tes changements. `STORYBOARD.md` est un document de lecture : le modifier ne change pas le film.
