---
titre: The storyboard
description: The file that holds the film. Its structure, durations, transitions and backgrounds, and how to write it by hand.
---

`storyboard.json` describes the whole film: the look, the scenes in order, the format and the sound. The model writes it, the studio edits it, the renderer reads it. You can also open it in a text editor.

## A real example

This is the announcement for Brasserie de la Fermette, a brand invented for the gallery. The look is shortened.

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

Field names are French: `da` is the look, `fond` the background, `texte` the text, `police` the typeface, `duree` the duration in seconds, `titre` a title.

## Rules of the file

- Between 1 and 24 scenes, and the last one is of type `fin` (ending).
- Each type has a minimum duration and maximum text lengths, listed in [Scene types](/en/docs/scene-types/).
- A scene lasts 20 seconds at most, except `facecam`, which follows the take.
- Paths are relative to the film folder.
- Colours are written as `#rrggbb`.

A file that breaks these rules is rejected with the name of the field at fault.

## Film settings

| Field | Values | Default |
| --- | --- | --- |
| `format` | `16:9`, `4:5`, `1:1`, `9:16` | `16:9` |
| `maquettes` (device mockups) | `plat` (flat), `3d` | `plat` |
| `voixOff` (voice-over) | `{ moteur, voix }` or `null` | `null` |
| `sousTitres` (subtitles) | `true`, `false` | `false` |
| `bruitages` (sound effects) | `true`, `false` | `false` |
| `tempsForts` (strong moments) | `false` removes the strong backgrounds | on |
| `musique` (music) | `{ chemin, credit }` or `null` | `null` |

## Durations

Text has to stay long enough to be read: half a second, plus three tenths per word. A scene that is too short gets longer. With a voice-over, a scene lasts at least as long as its sentence.

So a film can run past the duration you asked for. Beyond 5%, the render says so and gives the reason. To shorten it, cut words or a scene. Lowering durations does nothing, because the engine raises them again.

Two scenes overlap during a transition, for ten frames or a third of a second. The total duration is the sum of the scenes minus those overlaps.

## Transitions

`transition` is set on the incoming scene.

| Value | Effect | Chosen by default when |
| --- | --- | --- |
| `rideau` (curtain) | A panel in the accent colour | the next scene is the ending |
| `glissement` (slide) | One pushes the other | two screenshots follow each other |
| `zoom-avant` (zoom in) | We go into the picture | text leads to a screenshot |
| `zoom-arriere` (zoom out) | We come back out | a screenshot leads to text |
| `haut` (up) | Vertical match cut | in all other cases |
| `bas`, `gauche`, `droite` (down, left, right) | Directed match cuts | never, yours to choose |

Match cuts keep their speed: the outgoing scene accelerates, the incoming one arrives at the same pace and slows down.

## Strong backgrounds

The hook, the ending and at most one text scene get a solid background: accent, ink or the site's dark theme. The engine only does this when contrast is sufficient, 4.5 for body text and 3 for a large title. `"fond": "fort"` asks for it on a scene, `"fond": "normal"` removes it.

## Writing or fixing by hand

Edit the file, then check it before rendering:

```bash
bun scripts/ms.ts lint films/example
```

If the studio is open on the same film, it shows your changes. `STORYBOARD.md` is for reading: editing it doesn't change the film.
