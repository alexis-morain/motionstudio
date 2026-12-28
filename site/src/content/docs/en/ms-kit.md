---
titre: ms-kit
description: The toolbox for free scenes, with its components, its time functions and the rules the compiler enforces.
---

ms-kit is what the model has at hand to write a [free scene](/en/docs/free-scenes/). You can use it too. It is ordinary React, where time replaces events.

## A complete scene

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

## The rules

- A single component, exported by default, that receives `duree` (duration) and `props`.
- `Fond` (background) wraps everything, once.
- All displayed text comes from `props`, every colour from `useDA()` or `useCharte()`. That way the scene can serve another brand.
- Positions come from `useZone()`, and so from the format. No coordinates meant for a single frame size.
- Everything is in place at three quarters of the scene, when the layout is measured.
- No text below 22 px. A title is between 64 and 96 px.

## What is refused

Imports other than `react`, `remotion` and `ms-kit`, and these words anywhere in the file, even inside a string:

```text
window  document  fetch  globalThis  process  require  navigator  location
constructor  prototype  setTimeout  setInterval  cookie  eval  Function
innerHTML  dangerouslySetInnerHTML  ownerDocument
```

## Frame and look

| Function | Returns |
| --- | --- |
| `useZone()` | The safe area: `left`, `top`, `largeur` (width), `hauteur` (height), `bas` (bottom), `forme` (shape), `vertical`. It avoids the subtitles |
| `useCadre()` | The whole frame: `largeur`, `hauteur`, `forme`, `vertical`, `marge` (margin), `utile` (usable width) |
| `useDA()` | `fond`, `texte`, `accent`, `famille` (typeface), `maquettes`, `logo` |
| `useCharte()` | Surfaces, radii, shadows, secondary text and a six-colour `palette` |
| `useEncre(fond)` | A text colour that is readable on that background |
| `useTailleUI()` | The size of interface text in this format |
| `alpha(hex, a)` | The colour with transparency |

`forme` is `paysage` (landscape), `portrait`, `carre` (square) or `vertical`.

## Time

| Function | Returns |
| --- | --- |
| `useTemps()` | Seconds elapsed in the scene |
| `useProgres(debut, duree, courbe?)` | From 0 to 1, given a start, a duration and a curve |
| `expoOut`, `cubicOut`, `cubicInOut` | The curves: sharp, soft, there and back |
| `useFrappe(texte, debut, cps?)` | Typing on a keyboard: `texte`, `fini` (done), `caret` |
| `finFrappe(texte, debut, cps?)` | The moment typing ends |

There are no timers and no CSS transitions. A frame is computed from its number, without knowing the previous one.

## Text

| Component | Effect |
| --- | --- |
| `MotsMontants` | Words rise one by one, `motCle` (keyword) is highlighted |
| `Lettres` | Letter by letter |
| `MotAMot` | From grey to ink, for a quote |
| `SortDuFlou`, `Masque` | A block comes out of a blur, or from behind a mask |
| `TexteAjuste` | The largest size that fits in a box |
| `Compteur` | A number counts up to its value |

Use `TexteAjuste` whenever the length of the text can vary.

## Interface and devices

| Component | Shows |
| --- | --- |
| `Carte`, `Pastille`, `Etiquette`, `Avatar`, `Logo`, `Fil` | Card, pill, label, avatar, logo and thread, in the site's colours |
| `BarreDeRecherche` | A search bar typed letter by letter |
| `Tableau`, `Colonne` | A table, a kanban column |
| `Bulle` | A chat message |
| `Curseur` | A mouse that follows a path and clicks |
| `Icone` | One of thirty line icons |
| `Navigateur`, `Portable`, `Telephone` | Browser, laptop and phone, with a scrolling screenshot |

Every component's properties are in [`src/libre/KIT.md`](https://github.com/alexis-morain/motionstudio/blob/main/src/libre/KIT.md) (in French). The model reads that very file, so it is always up to date.
