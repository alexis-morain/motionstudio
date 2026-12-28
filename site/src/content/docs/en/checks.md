---
titre: Checks
description: What the engine refuses, how it measures the layout, and what it deliberately lets through.
---

AI models are wrong with great confidence. MotionStudio starts from there: no answer is rendered before code has checked it. A rejection sends the reason back to the model, which tries to fix it. The storyboard gets three attempts.

## Facts

| Check | Rule |
| --- | --- |
| Figures | Every number on screen exists in the page, the brief or the article. "2,000" and "2000" are the same number, "1.4" and "14" are not |
| Quotes | The text appears word for word in the source |
| Names on a screenshot | A proper noun placed on a screenshot has to be on that site |
| Banned words | Brochure superlatives are refused, on screen and in the voice-over |

The figure check verifies that a number exists, not that it is used correctly. If your page says "120 building sites" and the film says "120 customers", the number passes. Read the figures yourself. Nothing replaces that part of the review.

## Reading time

Text stays on screen for half a second plus three tenths per word. Scenes that are too short are lengthened without asking the model again.

## Layout

The engine opens each scene in a browser, goes to three quarters of its duration and measures every block of text. By then, everything should be in place.

| Defect | Meaning |
| --- | --- |
| `hors-cadre` (out of frame) | Text leaves the picture |
| `coupe` (clipped) | A container hides part of it |
| `chevauchement` (overlap) | Two texts overlap by more than 15% |
| `mot-coupe` (broken word) | A word wraps in the middle |
| `sous-titres` (subtitles) | The subtitle pill falls on content |
| `zone-masquee` (hidden area) | In 9:16, the TikTok, Reels or Shorts interface covers the text |

The first five block a storyboard. `zone-masquee` is only advice, because those areas change from one app to the next.

At render time a defect becomes a warning. You may have changed the scene on purpose, and the engine won't stop you. Defects are listed in `rendu.json`.

```bash
bun scripts/ms.ts lint films/example --format 9:16
```

Run this before changing format. A title that is comfortable in 16:9 can run out of room in 9:16.

## Free scenes

Their code goes through extra checks: compilation, a closed list of imports, isolated execution, layout measurement, then a look at one frame by the model if it can read images. Only blocking defects reject the scene. Details in [Free scenes](/en/docs/free-scenes/).

## What isn't checked

- What a figure means, as we just saw.
- Whether the idea is good. An accurate film can be dull.
- What you type yourself in the studio. You are free to add a figure that isn't on the site, and you answer for it.
- Your rights to the images you bring.

## Turning the layout check off

`MS_LINT=0` disables the blocking layout check while the storyboard is being written. It helps you find out whether that check causes a failure. The fact checks stay on.
