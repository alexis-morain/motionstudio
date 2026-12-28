---
titre: Edit a film
description: Ask for a change in one sentence, compare hooks, change the style, dub into another language, go back.
---

The first draft is a starting point. Four of the six films in the gallery were edited. Here, `ms` is short for `bun scripts/ms.ts`.

## In one sentence

```bash
ms demande films/example 3 "shorter title, and mention the price"
```

Only the scene you name changes. The new version goes through the figure and layout checks. If it fails, the old one stays.

In the studio, the field is called "Ask for a change". While paused, click an element in the preview and the request starts from it.

Be precise about what must not move. "Replace X with Y. Don't change anything else." works very well.

## By hand

In the studio, click a scene: its text, transition, background and sound effects open on the right. For a single word it is faster than a request, and it costs nothing. Everything saves itself.

On the command line, edit `storyboard.json`. See [The storyboard](/en/docs/storyboard/).

## Compare before choosing

```bash
ms variantes films/example      # three hooks
ms directions films/example     # three styles: colours, typeface, shapes
```

The film doesn't change until you choose. The hook deserves this effort more than anything else, because it decides whether people watch the rest.

## Change the duration

In the timeline, drag the right edge of a scene. A scene won't go below the reading time of its text. To save three seconds, cut some text or remove a scene.

## Another language

```bash
ms doubler films/example en --voix mac:Daniel
```

You get a copy, `films/example-en`, with translated text, unchanged figures and a voice in that language. Durations barely move. French, English, Spanish, German and Italian are available. Screenshots stay in the site's language.

## Another format

Change it at the top of the editor or with `--format`. To keep two versions that evolve separately:

```bash
ms copier films/example films/example-vertical --format 9:16
```

## Go back

| To undo | Do |
| --- | --- |
| The last request | `ms annuler films/example`, or "Undo last change" |
| Everything since a render | `ms revenir films/example 2` |
| One action in the studio | "Undo" at the top of the editor |

## Rewrite everything

If the angle is wrong, don't patch it scene by scene. Run the storyboard again with a better brief:

```bash
ms storyboard films/example --brief "One message: the quote leaves from the building site."
```

The site study is kept. Changes made by hand are replaced.
