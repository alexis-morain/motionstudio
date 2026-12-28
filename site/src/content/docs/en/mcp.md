---
titre: MCP server
description: Have Claude Code, Claude Desktop or another assistant make a film, using the 19 tools of the MCP server.
---

MCP is the protocol that lets an assistant call tools. With MotionStudio's server, you write "make a 20-second vertical film from this address" in your conversation and the assistant handles the steps.

## Install

From source, for Claude Code:

```bash
claude mcp add --scope user motion-studio -- bun "$PWD/scripts/mcp.ts"
```

For another assistant, declare a local server with the `bun` command and the full path to `scripts/mcp.ts`:

```json
{
  "mcpServers": {
    "motion-studio": { "command": "bun", "args": ["/path/to/motionstudio/scripts/mcp.ts"] }
  }
}
```

With the desktop app, open the settings, MCP section.

## How it goes

1. `etudier_site` studies the page.
2. `proposer_storyboard` writes and checks the film.
3. The assistant shows you the storyboard. You ask for changes, it calls `demander_modification`.
4. `rendre_film` starts the render in the background, `statut_rendu` says how far it has got.

Ask to review before rendering. An assistant in a hurry happily skips that step.

## Two ways to use the model

By default, the tools call the model configured in MotionStudio, like the command line does.

The other mode needs no configuration, because the assistant is the model. `consigne_claude` gives it the prompt the engine would have sent, it writes the answer, and `soumettre_reponse` submits it to the checks. A rejected answer comes back with its reason, exactly as in the normal loop. The first tool has "claude" in its name but works with any assistant.

## The tools

| Tool | Role |
| --- | --- |
| `etudier_site` | Study a page and write `etude.json` |
| `proposer_storyboard` | Write and check the storyboard |
| `consigne_claude`, `soumettre_reponse` | Let the assistant write instead of the configured model |
| `lire_storyboard`, `modifier_storyboard` | Read and replace the whole film |
| `ecrire_scene_libre` | Have a custom scene written |
| `demander_modification`, `annuler_modification` | Change a scene in one sentence, undo |
| `lister_marques`, `enregistrer_marque` | Brand kits |
| `generer_media`, `choisir_media` | Generated images and clips, three candidates |
| `analyser_reference` | Follow the structure of an existing film |
| `poser_facecam` | Edit a talking-head take |
| `doubler_film` | Translate a film |
| `rendre_film`, `statut_rendu` | Render and follow progress |
| `lister_musiques` | The music catalogue |

## Limits

The tools only write inside the films folder. They only read there too, with two exceptions: `poser_facecam` and `analyser_reference` open the video whose path they are given, wherever it is, and frames of the reference go to the model. Check that path before you approve the call. Spending caps apply here too.

After updating MotionStudio, open a new conversation: the tool list is read at startup.
