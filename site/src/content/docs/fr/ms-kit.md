---
titre: ms-kit
description: La boîte à outils des scènes libres, avec ses composants, ses fonctions de temps et les règles que le compilateur applique.
---

ms-kit est ce que le modèle a sous la main pour écrire une [scène libre](/docs/scenes-libres/). Tu peux t'en servir aussi. C'est du React ordinaire, où le temps remplace les événements.

## Une scène complète

```tsx
import { Fond, Carte, Pastille, TexteAjuste, useZone, useProgres, useDA } from "ms-kit";

export default function Scene({ duree, props }: { duree: number; props: { titre: string; etiquette: string } }) {
  const z = useZone();
  const da = useDA();
  const largeur = Math.min(z.largeur, 900);
  const p = useProgres(0.6, 1.2);
  return (
    <Fond dureeScene={duree}>
      <div style={{ position: "absolute", left: z.left + (z.largeur - largeur) / 2, top: z.top, width: largeur }}>
        <Carte debut={0.3}>
          <TexteAjuste texte={props.titre} largeur={largeur - 96} hauteur={160} max={72} lignesMax={2} />
          <div style={{ height: 16, background: da.accent, width: `${p * 100}%` }} />
          <Pastille texte={props.etiquette} debut={1.6} />
        </Carte>
      </div>
    </Fond>
  );
}
```

## Les règles

- Un seul composant, exporté par défaut, qui reçoit `duree` et `props`.
- `Fond` enveloppe tout, une seule fois.
- Tout texte affiché vient de `props`, toute couleur de `useDA()` ou `useCharte()`. La scène peut ainsi servir à une autre marque.
- Les positions viennent de `useZone()`, donc du format. Aucune coordonnée pensée pour un seul cadre.
- Tout est en place aux trois quarts de la scène, l'instant où la mise en page est mesurée.
- Pas de texte sous 22 px. Un titre fait de 64 à 96 px.

## Ce qui est refusé

Les imports autres que `react`, `remotion` et `ms-kit`, et ces mots partout dans le fichier, même dans une chaîne :

```text
window  document  fetch  globalThis  process  require  navigator  location
constructor  prototype  setTimeout  setInterval  cookie  eval  Function
innerHTML  dangerouslySetInnerHTML  ownerDocument
```

## Cadre et charte

| Fonction | Rend |
| --- | --- |
| `useZone()` | La zone sûre : `left`, `top`, `largeur`, `hauteur`, `bas`, `forme`, `vertical`. Elle évite les sous-titres |
| `useCadre()` | Le cadre entier : `largeur`, `hauteur`, `forme`, `vertical`, `marge`, `utile` |
| `useDA()` | `fond`, `texte`, `accent`, `famille`, `maquettes`, `logo` |
| `useCharte()` | Surfaces, rayons, ombres, texte secondaire et `palette` de six couleurs |
| `useEncre(fond)` | Une couleur de texte lisible sur ce fond |
| `useTailleUI()` | La taille d'un texte d'interface dans ce format |
| `alpha(hex, a)` | La couleur avec transparence |

`forme` vaut `paysage`, `portrait`, `carre` ou `vertical`.

## Temps

| Fonction | Rend |
| --- | --- |
| `useTemps()` | Les secondes écoulées dans la scène |
| `useProgres(debut, duree, courbe?)` | De 0 à 1 entre deux instants |
| `expoOut`, `cubicOut`, `cubicInOut` | Les courbes : franche, douce, aller-retour |
| `useFrappe(texte, debut, cps?)` | Une frappe au clavier : `texte`, `fini`, `caret` |
| `finFrappe(texte, debut, cps?)` | L'instant où elle se termine |

Il n'y a ni minuteur ni transition CSS. Une image du film se calcule à partir de son numéro, sans connaître la précédente.

## Texte

| Composant | Effet |
| --- | --- |
| `MotsMontants` | Les mots montent un à un, `motCle` est surligné |
| `Lettres` | Lettre à lettre |
| `MotAMot` | Du gris à l'encre, pour une citation |
| `SortDuFlou`, `Masque` | Un bloc sort du flou, ou de derrière un masque |
| `TexteAjuste` | La plus grande taille qui tient dans une boîte |
| `Compteur` | Un nombre compte jusqu'à sa valeur |

Prends `TexteAjuste` dès que la longueur du texte peut varier.

## Interface et appareils

| Composant | Représente |
| --- | --- |
| `Carte`, `Pastille`, `Etiquette`, `Avatar`, `Logo`, `Fil` | Les briques aux couleurs du site |
| `BarreDeRecherche` | Une saisie tapée lettre à lettre |
| `Tableau`, `Colonne` | Un tableau, une colonne de kanban |
| `Bulle` | Un message de discussion |
| `Curseur` | Une souris qui suit un trajet et clique |
| `Icone` | Un des trente pictos au trait |
| `Navigateur`, `Portable`, `Telephone` | Les appareils, avec une capture qui défile |

Les propriétés de chaque composant sont dans [`src/libre/KIT.md`](https://github.com/alexis-morain/motionstudio/blob/main/src/libre/KIT.md). C'est le fichier que lit le modèle, donc il est toujours à jour.
