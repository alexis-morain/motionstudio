---
titre: Connect a model
description: Claude or ChatGPT subscription, API key, local model or MCP assistant. What we measured, and what we don't know yet.
---

MotionStudio doesn't write films by itself. It asks a model you provide, for the storyboard, free scenes, edits and translations. Rendering, the free voice and subtitles work without one.

## Which one to pick

| You have | Use | Billed to |
| --- | --- | --- |
| A Claude subscription (Pro, Max) | Claude Code, the best tested path | your subscription |
| An API key | The matching provider | your key |
| A powerful computer and sensitive data | Ollama or LM Studio | nobody |
| An assistant that speaks MCP | The [MCP server](/en/docs/mcp/) | your assistant |
| A ChatGPT subscription (Plus, Pro) | The experimental path, never verified on a real account | your subscription |

In the app and the web studio, everything is in the settings. The rest of this page is about the command line, where the `MS_CLAUDE` variable selects the path. The name is historical: it covers every model.

## Claude subscription

```bash
export MS_CLAUDE=cli-client
bun scripts/ms.ts verifier
```

Claude Code comes with `bun install`. If you aren't signed in, `verifier` prints the command to run once. You sign in on Anthropic's page, and MotionStudio never reads your credentials.

> If `ANTHROPIC_API_KEY` is set in your terminal, Claude Code uses it instead of your subscription. Those calls are billed and escape MotionStudio's cap. Unset the variable if that isn't what you want.

## API key

```bash
export MS_CLAUDE=fournisseur MS_FOURNISSEUR=anthropic MS_CLE_ANTHROPIC=sk-ant-…
bun scripts/ms.ts modeles tester
```

`fournisseur` means provider and `clé` means key. `modeles tester` makes one tiny call and prints the model, its answer and the cost. `modeles` alone lists the providers, the keys it found and the suggested models.

| Provider | `MS_FOURNISSEUR` | Key | Good to know |
| --- | --- | --- | --- |
| Anthropic | `anthropic` | `MS_CLE_ANTHROPIC` | `ANTHROPIC_API_KEY` is never read |
| OpenAI | `openai` | `MS_CLE_OPENAI` | |
| OpenRouter | `openrouter` | `MS_CLE_OPENROUTER` | Set `MS_MODELE_STANDARD` |
| Google | `gemini` | `MS_CLE_GEMINI` | |
| Mistral | `mistral` | `MS_CLE_MISTRAL` | |
| Groq | `groq` | `MS_CLE_GROQ` | |
| DeepSeek | `deepseek` | `MS_CLE_DEEPSEEK` | |
| Together | `together` | `MS_CLE_TOGETHER` | |
| Fireworks | `fireworks` | `MS_CLE_FIREWORKS` | Set `MS_MODELE_STANDARD`, price unknown |
| OpenAI-compatible server | `compatible` | `MS_CLE_COMPATIBLE` | Set `MS_FOURNISSEUR_URL` and `MS_MODELE_STANDARD` |

Without `MS_CLE_…`, the provider's usual variable is read too (`GEMINI_API_KEY`, `MISTRAL_API_KEY`…), except for Anthropic.

Create a key just for MotionStudio at your provider, with a spending limit. It is the only protection that works in every case.

## Standard model and strong model

Each provider has two levels. The standard model writes the storyboard and the edits. The strong model takes over on difficult scenes, from the third attempt at a free scene.

```bash
export MS_MODELE_STANDARD=<model> MS_MODELE_FORT=<model>
```

Without a strong model, the standard one does everything.

## Local model

```bash
OLLAMA_CONTEXT_LENGTH=65536 ollama serve
export MS_CLAUDE=fournisseur MS_FOURNISSEUR=ollama MS_MODELE_STANDARD=<model>
```

Ollama limits the context to 4,096 tokens by default, too little for a storyboard. The first line fixes that, and it is the step people forget most. For LM Studio, use `MS_FOURNISSEUR=lmstudio`.

## ChatGPT subscription

```bash
bun scripts/ms.ts connecter chatgpt
export MS_CLAUDE=chatgpt
```

Your browser opens for sign-in and the session is stored in `~/.config/motionstudio/chatgpt/`. `deconnecter chatgpt` revokes it and deletes the tokens. This path is experimental and has not been verified on a real account. If you try it, an issue with the result helps a lot.

## What we measured

| Model | Storyboard and edits | Free scenes |
| --- | --- | --- |
| Claude | Reference, usually on the first attempt | One or two attempts in most cases |
| gemma4 e4b, local, 4 billion parameters | Yes, in a few minutes | Fails most of the time |
| Other online models | Not measured | Not measured |

A weak model costs you attempts, not accuracy: a storyboard that fails the checks is rejected, never rendered.
