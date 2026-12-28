---
titre: Configuration
description: Environment variables and settings files, with their default values.
---

In the app, most of this is set in the interface. These variables are for the command line and the MCP server.

## The model

| Variable | Role |
| --- | --- |
| `MS_CLAUDE` | The path: `cli-client` (Claude subscription), `fournisseur` (key or local model), `chatgpt` |
| `MS_FOURNISSEUR` | With `fournisseur`: `anthropic`, `openai`, `openrouter`, `gemini`, `mistral`, `groq`, `deepseek`, `together`, `fireworks`, `ollama`, `lmstudio`, `compatible` |
| `MS_FOURNISSEUR_URL` | The server's address: required with `compatible`, optional with Ollama and LM Studio |
| `MS_CLE_<ID>` | The key, for example `MS_CLE_OPENAI` |
| `MS_MODELE_STANDARD` | The everyday model |
| `MS_MODELE_FORT` | The one for difficult scenes |

### Describing an unknown model

MotionStudio knows what common models can do. For any other, tell it:

| Variable | Value |
| --- | --- |
| `MS_MODELE_VISION` | `1` if it reads images, `0` otherwise |
| `MS_MODELE_CONTEXTE` | Context size, in tokens |
| `MS_MODELE_CODE` | `1` if it writes correct scene code, `0` otherwise |

## Spending

`MS_PLAFOND_FILM` sets the cap per film in dollars, `2` by default, `0` for none. `plafondModele` in `projet.json` takes precedence for one film.

## Rendering and checks

| Variable | Role | Default |
| --- | --- | --- |
| `MS_CHROME` | Path of a rendering Chrome to force | Remotion's own |
| `MS_MOTEUR_RENDU` | `serveur` or `web` | `serveur` |
| `MS_GL` | `logiciel` does without the graphics card, much slower in 3D | graphics card |
| `MS_LINT` | `0` turns off the blocking layout check | on |
| `MS_FLUIDE` | `0` turns off anti-jitter, for comparison | on |

## Sound

`ELEVENLABS_API_KEY` gives access to your ElevenLabs voices when running from source.

## Where to put keys

In your terminal, or in a `.env` file at the root of the repository, which Bun reads by itself and git ignores. Never put a key in `projet.json` or in a brief: film folders get shared.

## Files

| File | Contents |
| --- | --- |
| `films/<name>/projet.json` | A film's creation settings |
| `films/<name>/storyboard.json` | The film |
| `src/voix/prononciation.txt` | Pronunciation lexicon |
| `~/.config/motionstudio/chatgpt/` | ChatGPT session, readable by you only |
