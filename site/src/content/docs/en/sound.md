---
titre: Voice, subtitles and music
description: Three kinds of voice-over, word-timed subtitles, sound effects, music, and a mix at the level social networks expect.
---

A silent film works very well on a network where everyone watches on mute. Nothing is on by default, except the voice in the "explainer" film template.

## Voice-over

| Voice | Where | Cost | Quality |
| --- | --- | --- | --- |
| Mac voices | App and command line on Mac | free | Decent. The "premium" voices you can download in macOS are much better |
| Free voice (Piper) | App and web studio | free, computed on your machine | Decent, in French and English |
| ElevenLabs | App and command line, with your key | your ElevenLabs account | The best |

```bash
bun scripts/ms.ts film https://example.com films/example --modele explainer --voix mac:Daniel
bun scripts/ms.ts voix films/example --voix elevenlabs:<id>
```

From source, the ElevenLabs key is read from `ELEVENLABS_API_KEY`. Each sentence is stored under a fingerprint of its text, so an unchanged sentence is neither synthesised nor paid for twice.

### When the voice runs long

The model knows how fast the voice speaks and gets a word budget. If the result still exceeds the target duration by more than 10%, the longest sentences are shortened once. `--garder-voix` (keep the voice) prevents it. If the sentences are already short, the engine suggests removing a scene, and `--ajuster-scenes` accepts.

### A mispronounced word

Every voice struggles with brand names. The lexicon `src/voix/prononciation.txt` holds one word per line, as `word = how to say it`. It changes what is spoken, never what the subtitles show.

## Subtitles

```bash
bun scripts/ms.ts rendre films/example --sous-titres
```

Whisper listens to the voice on your machine to find out when each word is spoken. The text on screen is still the storyboard's, so there are no transcription errors. The current word is highlighted, and lines avoid breaking after an article.

Two files come out with the film, `film.srt` and `film.vtt`. The listening model weighs 466 MB and downloads on first use. From source, also install `whisper-cli` (whisper.cpp).

## Sound effects

`--bruitages` adds a breath of air on transitions, a small sound on labels and a rise towards the ending. The project makes these sounds with ffmpeg, so there are no rights to clear.

Per scene, `sfx` is `"auto"`, `"aucun"` (none) or a timed list:

```json
"sfx": [{ "t": 0.8, "nature": "impact" }, { "t": 2.1, "nature": "clic" }]
```

The kinds are `whoosh`, `impact`, `clic`, `pop` and `montee` (rise).

## Music

| Name | Character |
| --- | --- |
| `wallpaper` | light electronic, pulsing |
| `inspired` | piano and strings, positive build |
| `daily-beetle` | cheerful pop, rhythmic |

All three are by Kevin MacLeod, under CC BY 4.0. Credit is mandatory: copy `CREDITS.txt` into your video's description.

`--musique generee --humeur "…"` composes a track to the film's length (`humeur` is the mood) with a paid service, capped at $0.25. You need to have connected that service.

## The mix

Music drops while the voice speaks. The whole is brought to −15 LUFS with a limiter, close to what social networks expect. The measured level is written in `rendu.json`.
