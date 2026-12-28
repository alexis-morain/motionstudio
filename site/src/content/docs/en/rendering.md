---
titre: Formats and rendering
description: Four formats that each have their own layout, three quality levels, two rendering engines and several ways to export.
---

## Four formats

| Format | Size at 1080p | For |
| --- | --- | --- |
| `16:9` | 1920 × 1080 | Website, YouTube, presentation |
| `4:5` | 1080 × 1350 | LinkedIn, Instagram and Facebook feeds |
| `1:1` | 1080 × 1080 | Feeds, ads |
| `9:16` | 1080 × 1920 | Reels, Shorts, TikTok, stories |

A format isn't a crop. Each template has a layout per shape: in 16:9 the title sits to the left of the screenshot, in 9:16 above it. Changing format rewrites nothing and costs no model call.

```bash
bun scripts/ms.ts rendre films/example --format 9:16
bun scripts/ms.ts rendre films/example --tous-formats    # all four, into exports/
```

Look at the result anyway. In 9:16, the studio can show the areas TikTok, Reels and Shorts cover with their buttons.

## Three quality levels

| Quality | Use |
| --- | --- |
| `720p` | Sending in a message |
| `1080p` | Social networks, the default |
| `4k` | A large screen. Takes about three times longer, heavy file |

Every film runs at 30 frames per second.

## Two engines

The server engine drives a headless Chrome. The command line uses it. The web engine computes the film inside a page. The web studio and the app use that one, and the app falls back to the server engine if it fails.

```bash
bun scripts/ms.ts rendre films/example --moteur web
```

Both draw the same components. There is one privacy difference: Remotion's web engine sends your IP address to remotion.pro on every render. See [Data and costs](/en/docs/data-and-costs/).

## How long it takes

About one second of computing per second of film at 1080p, on an Apple Silicon Mac. The first render takes longer, while caches are built. Imported videos and 3D mockups slow things down.

Render one film at a time. Two renders in parallel fight over the same memory and both finish later.

## Versions

Every render is kept in `rendus/v1`, `v2` and so on, with the storyboard that produced it. To go back:

```bash
bun scripts/ms.ts revenir films/example 1
```

## Exporting something other than a film

| Need | Command |
| --- | --- |
| A single scene | `ms exporter <film> --scene 3` |
| The same without a background, to drop into an edit | `ms exporter <film> --scene 3 --webm` |
| Subtitles as a transparent layer | `ms exporter <film> --sous-titres` |
| A GIF, one image per scene and the text for a post | `ms pack <film>` |

`ms` is short for `bun scripts/ms.ts` here. These exports are also in the studio's Export tab.
