---
titre: How it works
description: The full path from a web address to an MP4, step by step, with what each step reads, writes and refuses.
---

Everything goes through a folder. Each step reads some files, writes others, and can be run again on its own. Nothing is hidden in a database.

## 1. The study

A browser opens your page, at desktop size and then at phone size. It collects:

- the text: title, headings, paragraphs, buttons, customer reviews;
- the look: background, text, accent, series colours, corner radii, shadows, dark theme if there is one;
- the typeface, taken from the site or Google Fonts, otherwise a fallback;
- the logo, with a backing plate if it blends into the background;
- screenshots of the page and its sections.

Allow about ten seconds. The result is `etude.json`. Without a website, the study starts from your brief and the model suggests a look that suits the subject. See [Start from a source](/en/docs/sources/).

## 2. The storyboard

The model receives the text we collected, the passages with figures, your brief, the target duration, the list of [scene types](/en/docs/scene-types/) and the list of banned words. It answers with JSON: a sequence of scenes with their text, durations and transitions.

It chooses neither coordinates nor sizes. Templates handle that, format by format.

## 3. The checks

Before you see anything, the engine checks the answer: structure, figures, quotes, names, banned words, reading time, then the layout as measured in a browser. When something is rejected, the model gets the exact reason and tries again. It has three attempts.

This part of the project took the most work. It has [its own page](/en/docs/checks/).

## 4. Free scenes

If no template fits, the model can ask for a free scene, two at most in a first storyboard. It then writes the code, which is compiled and run in a sandbox. After four failures, a template takes its place. See [Free scenes](/en/docs/free-scenes/).

## 5. Your review

The engine stops here unless you pass `--auto`. You read `STORYBOARD.md` or the board in the studio, fix some text, ask for a change in one sentence. Every request goes through the same checks and can be undone.

## 6. The sound

The voice-over is synthesised scene by scene. Subtitles follow the words as they are heard. Sound effects land on the cuts. Music drops under the voice, then the whole mix is brought to −15 LUFS. See [Voice, subtitles and music](/en/docs/sound/).

## 7. The render

Remotion displays every frame of the film in a headless browser and ffmpeg puts them together. A 25-second film is 750 frames. Allow about one second of computing per second of film once caches are warm. See [Formats and rendering](/en/docs/rendering/).

## What a film folder contains

```text
films/example/
  projet.json        creation settings: address, brief, duration, cap
  etude.json         what was collected from the site
  storyboard.json    the film: look, scenes, format, sound settings
  STORYBOARD.md      the same thing, for reading
  captures/ images/ polices/ voix/     (polices = fonts, voix = voice)
  libres/            code of the free scenes
  historique/        storyboards from before each request
  rendus/v1/ v2/     every render, kept
  film.mp4           the latest render
  vignette.jpg       one frame of the film
  planche.png        every scene on one page
  rendu.json         computing time, loudness, defects
  couts.json         every call that was billed or counted
  CREDITS.txt        to copy when a track or a voice requires it
```

`storyboard.json` is the only source of the film. Edit it by hand and both the preview and the render follow.
