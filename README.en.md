# MotionStudio

*[Version française](README.md)*

Turn a website or a short brief into an MP4 film of 15 seconds to 2 minutes, rendered on your own machine. MotionStudio
studies the page, your AI model writes the storyboard, you adjust it in the editor, and your computer renders the film in
16:9, 4:5, 1:1 or 9:16.

Free and open source: no account, no watermark, nothing to pay to MotionStudio. You bring your own AI model (Claude or
ChatGPT subscription, an API key, a local model, MCP) and pay only for that.

Rendering relies on Remotion, which is **not** open source: free for individuals, non-profits and companies of up to
three people, paid beyond that. See [Licence](#licence).

- Website: https://motionstudio.morain.fr/en/
- Documentation: https://motionstudio.morain.fr/en/docs/
- Web studio, nothing to install: https://studio.motionstudio.morain.fr
- Desktop app (Mac, Windows): [latest release](https://github.com/alexis-morain/motionstudio/releases/latest)

The interface and the films are in English and French. The command line, the code and its comments are in French.

## What it does

- **Studies** a website (text, colors, font, logo, screenshots, figures), or starts from a three-line brief, an article or a PDF.
- **Storyboard** written by your AI model, with 16 scene types: templates, charts built on the page's real figures, steps,
  3D mockups, talking head, and "free" scenes whose code is written by the model and compiled in a sandbox.
- **Layout check** before rendering: text that is cut off, out of frame or overlapping.
- **Voice-over** (Mac voices, Piper locally, ElevenLabs with your key), word-timed subtitles, sound effects, music, mixed at −15 LUFS.
- **Edits** in the studio or in one sentence ("shorten scene 3"). Every request can be undone.
- **Renders** in 720p, 1080p or 4K, four formats, a single scene as transparent WebM, French ⇄ English dubbing.

## Examples

Six films made by MotionStudio on 23 December 2026 and timed while they were made. Exact commands, attempts, cost and
edits are in [`docs/exemples.md`](docs/exemples.md) (in French). The studio shows them under "Examples".

| [![MotionStudio](ui/public/exemples/lancement-motionstudio/poster.jpg)](ui/public/exemples/lancement-motionstudio/apercu.mp4) | [![SaaS Radar](ui/public/exemples/explainer-saasradar/poster.jpg)](ui/public/exemples/explainer-saasradar/apercu.mp4) | [![Brasserie de la Fermette](ui/public/exemples/annonce-portes-ouvertes/poster.jpg)](ui/public/exemples/annonce-portes-ouvertes/apercu.mp4) |
| --- | --- | --- |
| Launch film, from motionstudio.morain.fr: 1 min 41, 3 edits | Explainer with voice-over, from saasradar.fr: 1 min 51, no edits | 1:1 announcement from a brief (made-up brand): 1 min 39, 1 edit |

Times cover the machine's work on an Apple Silicon MacBook with warm caches, not the time spent reviewing.

## Three ways to use it

| | For | AI model | Studies a website |
| --- | --- | --- | --- |
| Desktop app | Most people | Claude or ChatGPT subscription, API key, local model, MCP | Yes, on your machine |
| Web studio | Trying it without installing | API key, local model | No: brief and images |
| Command line and MCP | Automating, or driving it from your assistant | Claude or ChatGPT subscription, API key, local model | Yes |

The Mac app is signed and notarized. The Windows installer is not signed and has not been tried on a real PC, so Windows
shows a warning on first launch.

## First film in five minutes

From source, on the command line. For the desktop app, use the
[releases](https://github.com/alexis-morain/motionstudio/releases/latest) instead: it ships with Bun, and you choose the
model in its settings.

**1. Requirements.** [Bun](https://bun.sh) 1.3 or later, `ffmpeg` and `ffprobe` (`brew install ffmpeg` on Mac,
`winget install ffmpeg` on Windows), about 2 GB of free disk. Chrome Headless Shell (about 140 MB) is downloaded on the
first `ms film`, or right away with `bun scripts/ms.ts installer chrome` (SHA-256 checked).

**2. Install.**

```bash
git clone https://github.com/alexis-morain/motionstudio && cd motionstudio
bun install
bun scripts/bruitages.ts      # a few seconds: sound effects, made with ffmpeg
bun scripts/musiques.ts       # about 2 minutes: three CC BY tracks
```

Sound effects and music are only used with `--bruitages` and `--musique <name>`, so both can wait.

**3. Connect your model.** Set `MS_CLAUDE` (a historical name, it applies to every model) in the terminal where you run `ms`:

| You have | Command | Billed to |
| --- | --- | --- |
| A Claude subscription (Pro, Max) | `export MS_CLAUDE=cli-client`, then `bun scripts/ms.ts verifier`: if you are not signed in, it prints the command to run once. Claude Code comes with `bun install` | your Claude subscription |
| A ChatGPT subscription (Plus, Pro), experimental, not verified on a real account | `bun scripts/ms.ts connecter chatgpt` once (opens the browser), then `export MS_CLAUDE=chatgpt` | your ChatGPT subscription |
| An Anthropic API key | `export MS_CLAUDE=fournisseur MS_FOURNISSEUR=anthropic MS_CLE_ANTHROPIC=sk-ant-…` | your key |
| An OpenAI key | `export MS_CLAUDE=fournisseur MS_FOURNISSEUR=openai MS_CLE_OPENAI=…` (or `OPENAI_API_KEY`) | your key |
| An OpenRouter key | `export MS_CLAUDE=fournisseur MS_FOURNISSEUR=openrouter MS_CLE_OPENROUTER=… MS_MODELE_STANDARD=<model>` | your key |
| A Groq, Mistral, Gemini, DeepSeek, Together or Fireworks key | `export MS_CLAUDE=fournisseur MS_FOURNISSEUR=groq` (`mistral`, `gemini`, `deepseek`, `together`, `fireworks`) and `MS_CLE_<ID>`, such as `MS_CLE_GROQ`. Fireworks has no default model: set `MS_MODELE_STANDARD` | your key |
| Ollama or LM Studio on your machine | `export MS_CLAUDE=fournisseur MS_FOURNISSEUR=ollama MS_MODELE_STANDARD=<model>` (`lmstudio` for LM Studio) | nobody |
| Another OpenAI-compatible server | `export MS_CLAUDE=fournisseur MS_FOURNISSEUR=compatible MS_FOURNISSEUR_URL=https://… MS_CLE_COMPATIBLE=… MS_MODELE_STANDARD=<model>` | depends on the server |
| Claude Code, Claude Desktop or another assistant driving the engine | no variable: declare the MCP server, `claude mcp add --scope user motion-studio -- bun $PWD/scripts/mcp.ts` (19 tools) | your assistant |

`MS_MODELE_STANDARD` and `MS_MODELE_FORT` (hard scenes) change the models. `bun scripts/ms.ts modeles` lists providers,
keys found and models; `bun scripts/ms.ts modeles tester` makes one tiny call to check the key, the model and the cost.

With a pay-per-call key, each film has a $2 spending cap, checked before every call. `MS_PLAFOND_FILM=5` changes it,
`plafondModele` in `projet.json` or the studio header sets it for one film, 0 removes it. If the model's price is unknown
(Fireworks, a compatible server, a model outside the list), the cap only counts the costs the provider reports; if it
reports none, the cap can't protect you, so set a spending limit with the provider. If `ANTHROPIC_API_KEY` is set, Claude
Code uses it instead of your subscription, and those calls are outside the cap.

Ollama limits the context to 4,096 tokens by default, too little for a storyboard: start it with
`OLLAMA_CONTEXT_LENGTH=65536 ollama serve`. Claude is the reference model. A small local model (gemma4 e4b, 4 billion
parameters) writes the storyboard and the edits in a few minutes, and fails most free scenes. Other online models go
through the same checks (an invalid storyboard is refused, never rendered) but have not been measured yet.

**4. Check.** `bun scripts/ms.ts verifier` prints one line per item, ✓ or ✗, with the command that fixes it.

**5. Make the film.**

```bash
bun scripts/ms.ts film https://example.com films/example --duree 25 --format 16:9
```

Study, then storyboard: about 2 minutes, Chrome download included. `--duree` goes from 15 to 120 seconds (`auto` lets the
model choose). Without a website: `bun scripts/ms.ts film --sans-site films/example --brief "…"`. From an article: add
`--article article.txt`.

**6. Review.** Open `films/example/STORYBOARD.md`. To change something, edit `films/example/storyboard.json` or ask in one
sentence: `bun scripts/ms.ts demande films/example 3 "shorten the title"`.

**7. Render.**

```bash
bun scripts/ms.ts rendre films/example [--musique wallpaper] [--bruitages] [--format 9:16] [--qualite 4k]
```

The first render takes about a minute for a 25-second film, later ones are much faster. The MP4 is
`films/example/film.mp4`, and every render is also kept in `films/example/rendus/vN/`. If the film ends up more than 5 %
longer than you asked, the end of the render says why.

The studio brings all of this together in one page: `bun scripts/ms.ts ui` (http://localhost:4317). All commands:
`bun scripts/ms.ts aide`.

## What leaves your machine

The text and images the model reads to write and review the scenes go straight from your machine to the one provider you
chose, and nowhere with a local model. Remotion receives your IP address on each in-page render (telemetry of its free
licence). Films, screenshots and voices stay on your disk. Details: https://motionstudio.morain.fr/en/privacy/

## Repository layout

| Folder | Content |
| --- | --- |
| `src/` | The engine: study (Playwright), storyboard, scenes, composition and rendering (Remotion), voice, sound, prompts |
| `ui/` | The studio (Vite, React), with the browser version in `ui/web/` |
| `app/` | The desktop app (Electron), see [`app/README.md`](app/README.md) |
| `scripts/` | `ms.ts` (command line), `mcp.ts` (MCP server), `tests.ts` |
| `service/` | Optional service to host yourself on Cloudflare (backup, sharing, online study). Nothing depends on it |
| `site/` | The landing page |
| `tests/` | The test suite |

## Support the project

MotionStudio is free and stays free. To help pay for the time spent on it:
[GitHub Sponsors](https://github.com/sponsors/alexis-morain) (monthly or one-time, 0% fees),
[Ko-fi](https://ko-fi.com/alexismorain), [Buy Me a Coffee](https://buymeacoffee.com/alexismorain) or
[PayPal](https://paypal.me/alexmorain2612). A donation unlocks no feature. Public GitHub sponsors are named on the
studio's Credits page.

## Licence

MotionStudio's code is under [AGPL-3.0-or-later](LICENSE): you can use it, change it and redistribute it under the same
terms, including when you host it for others.

**Remotion is not open source.** Rendering goes through [Remotion](https://www.remotion.dev), free for individuals,
non-profits and companies of up to three people. Larger companies need a Remotion licence before using MotionStudio.
[`NOTICE.md`](NOTICE.md) carries the permission to distribute MotionStudio linked with Remotion; it changes nothing in
Remotion's own licence.

**Neither are the Claude Agent SDK and Claude Code.** They are only used for the Claude subscription option, under
[Anthropic's terms](https://code.claude.com/docs/en/legal-and-compliance). `NOTICE.md` carries the same permission for them.

Third-party voices, fonts and music: [`LICENCES-TIERCES.md`](LICENCES-TIERCES.md). Every rendered film comes with a
`CREDITS.txt` to reuse when a track or a voice requires it.

Contributing: [`CONTRIBUTING.md`](CONTRIBUTING.md). MotionStudio is an independent project by Alexis Morain, not
affiliated with Anthropic or Remotion.
