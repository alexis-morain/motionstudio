---
titre: Your first film
description: From download to MP4, with the desktop app, in the browser or on the command line.
---

Pick one of three routes. The app is the simplest if you want to start from a website.

## With the desktop app

1. Download the [latest version](https://github.com/alexis-morain/motionstudio/releases/latest). On Mac (Apple Silicon) the app is signed and notarised. On Windows the installer is unsigned, so SmartScreen shows a warning.
2. On first launch the app downloads a rendering build of Chrome, about 140 MB, once.
3. Connect your model in the settings. If Claude Code is already signed in on your computer, the app finds it. The other options are in [Connect a model](/en/docs/connect-a-model/).
4. Click "Make my first film, guided". Paste your site's address, leave the duration on "Auto" and start.
5. Read through the board. Click a scene to change its text, or say what you want in "Ask for a change".
6. Open the Export tab, pick some music if you want it, then "Render MP4".

Bun, ffmpeg and ffprobe are inside the app. There is nothing else to install.

## In the browser

Open the [web studio](https://studio.motionstudio.morain.fr), go to the settings and enter an API key. Describe your film, add your images, start the writing. The render is computed in the page, so keep the tab open.

The web studio cannot study a website. Browsers don't let one page read another. It would take a server, and there isn't one.

## On the command line

You need [Bun](https://bun.sh) 1.3 or later, `ffmpeg` and `ffprobe`, and about 2 GB of disk space.

```bash
git clone https://github.com/alexis-morain/motionstudio && cd motionstudio
bun install
bun scripts/bruitages.ts      # sound effects, made with ffmpeg
bun scripts/musiques.ts       # three CC BY tracks, about 2 minutes
```

The last two lines are only needed for `--bruitages` (sound effects) and `--musique`. You can leave them for later.

Connect a model, here a Claude subscription, then check the installation:

```bash
export MS_CLAUDE=cli-client
bun scripts/ms.ts verifier
```

`verifier` prints one line per item, ✓ or ✗, with the command that fixes it. Then make the film:

```bash
bun scripts/ms.ts film https://example.com films/example --duree 25 --format 16:9
```

After one or two minutes, open `films/example/STORYBOARD.md`. Ask for a change if you need one, then render:

```bash
bun scripts/ms.ts demande films/example 3 "make the title shorter"
bun scripts/ms.ts rendre films/example --musique wallpaper --bruitages
```

The film is `films/example/film.mp4`. The first render takes about a minute for 25 seconds of film, while caches are built. Later ones are much faster.

## Getting a good first draft

The brief matters more than the settings. Three lines are enough: who the film is for, the one idea to remember, what people should do at the end.

```bash
bun scripts/ms.ts film https://example.com films/example \
  --brief "For tradespeople who write quotes in the evening. Idea: the quote leaves from the building site. Ending: free trial on example.com."
```

One idea per film. If you have three, make three films: each one takes a few minutes.

## Next

[Start from something other than a website](/en/docs/sources/), [edit the film](/en/docs/editing/), [add a voice-over](/en/docs/sound/).
