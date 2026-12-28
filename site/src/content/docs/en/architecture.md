---
titre: Architecture
description: How the code is organised, the technical choices and their reasons, and where to go in depending on what you want to change.
---

MotionStudio is a single TypeScript repository, run by Bun. The engine knows nothing about the interface: the command line, the MCP server, the studio and the app all call the same code.

## The folders

| Folder | Contents |
| --- | --- |
| `src/` | The engine |
| `ui/` | The studio (Vite, React). `ui/web/` is the browser version |
| `app/` | The desktop app (Electron) |
| `scripts/` | `ms.ts` (command line), `mcp.ts` (MCP server), `tests.ts` |
| `service/` | An optional service to host yourself on Cloudflare. Nothing depends on it |
| `site/` | This website and these docs (Astro) |
| `tests/` | The test suite |

## Inside the engine

| Module | Role |
| --- | --- |
| `src/etude/` | Open a page, collect its look and text (Playwright) |
| `src/prompts/` | The prompts sent to the model |
| `src/claude/` | Call a model, whatever the provider, and record the cost |
| `src/storyboard/` | Assemble, check, edit |
| `src/film/` | The schema, composition, transitions, layout measurement |
| `src/scenes/` | The templates |
| `src/libre/` | ms-kit, the compiler and the free scene writing loop |
| `src/voix/`, `src/son/` | Speech, subtitles, mixing |
| `src/rendu/` | Rendering, sandbox, exports, versions |
| `src/web/` | What replaces the disk and ffmpeg in a browser |

## The choices that matter

### One file in the middle

Everything converges on `storyboard.json`, validated by a zod schema. What writes and what renders never talk to each other directly. Adding another way to write, such as the MCP server, didn't touch the renderer.

### Templates as code

A scene is a React component that computes a frame from the time. Text stays text, sharp in 4K and editable, and the same film gives the same frames twice. The price is Remotion, which isn't open source.

### Measure where you draw

The layout check runs in the same browser, with the same components and the same typeface as the render. Estimating from the number of characters was wrong too often.

### Pure functions at the core

The rules (sourced figures, durations, subtitle breaks) touch neither the disk nor the network. They run unchanged on your machine, in the browser and in the service, and test in milliseconds.

### Fail closed

A model answer that doesn't pass isn't quietly repaired. A sandbox that doesn't start runs nothing. An unknown price is shown as unknown.

## Where to go in

| You want to | Open |
| --- | --- |
| Change a template | `src/scenes/`, then `ms lint` in all four formats |
| Add a scene type | `src/film/schema.ts`, `src/scenes/`, the prompts, the editor |
| Add a provider | `src/claude/` |
| Add a check | `src/storyboard/controles.ts` or `src/film/mise-en-page.ts` |
| Add a command | `scripts/ms.ts` |
| Fix these docs | `site/src/content/docs/` |

Names and comments are in French. Comments often say why, sometimes with the date of the bug.
