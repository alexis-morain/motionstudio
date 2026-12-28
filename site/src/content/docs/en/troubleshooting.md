---
titre: Troubleshooting
description: Known failures, their causes and the command that fixes them. Read this before opening an issue.
---

If you run from source, always start here:

```bash
bun scripts/ms.ts verifier
```

It checks Bun, ffmpeg, Chrome, the model, sound effects, music and disk space, and gives the fix for each ✗.

## The storyboard fails

### Rejected three times

Read the last reason in the log. An unsourced figure often means the film needs a number that isn't on the page: add it to the brief. A film too long for its text means the duration you asked for is too short for what you want to say.

### With a local model, the answer is cut off or isn't JSON

The context is too small. Restart Ollama with `OLLAMA_CONTEXT_LENGTH=65536 ollama serve`.

### The spending cap is reached

The film has spent its allowance. Look at `couts.json` to see where. Raise the cap in the studio header if the cost seems normal to you.

## The study is empty or wrong

- The site blocks bots or needs a login: start from a brief and your own screenshots.
- The colours are wrong: fix them in the Style tab. The accent is guessed from buttons and links.
- The typeface changed: the site's file couldn't be read, so a similar or fallback one replaced it.

## A free scene won't pass

Simplify the description: one idea, three elements, the exact text. If the model is small or local, use a template. See [Connect a model](/en/docs/connect-a-model/#what-we-measured).

## Rendering

### It hangs at the start

Some versions of the rendering Chrome freeze on some Macs. The engine should switch to another one by itself. To force one, put its full path in `MS_CHROME`.

### It fails with a memory or disk error

Close other renders and check your free space. Render caches can grow: they are the `remotion-webpack-bundle-*` folders in the system's temporary folder, and you can delete them when nothing is running.

### The film is longer than requested

That's intended. Reading time or the voice wins, and the end of the render says which. Shorten some text.

### A layout defect in one format only

Shorten the text at fault, or make a copy of the film for that format. See [Edit a film](/en/docs/editing/#another-format).

## In the web studio

- The render slows down or stops: the tab went to the background. Keep it visible.
- A local model doesn't answer: its server has to allow the studio's address (CORS). The desktop app doesn't have this constraint.
- The films are gone: the site's data was cleared, or you are in another browser. There is no copy elsewhere.

## On Windows

SmartScreen warns you because the installer is unsigned. Only get it from the [releases](https://github.com/alexis-morain/motionstudio/releases/latest) page. The project hasn't tried the app on a real PC yet. If it works for you, say so, and if it breaks, even more so.

## Opening an issue

Give the version, the system, the command or screen, and the end of the log. Attach `storyboard.json` if the problem is visual. Read what you paste: a log can contain text from a private site, and a key has no place in a [public issue](https://github.com/alexis-morain/motionstudio/issues).
