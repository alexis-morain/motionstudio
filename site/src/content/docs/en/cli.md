---
titre: Command line
description: Every ms command, grouped by use, with its options. Commands are in French and explained here.
---

Commands run from the root of the repository with `bun scripts/ms.ts <command>`. An alias saves typing:

```bash
alias ms="bun scripts/ms.ts"
ms aide
```

`ms aide` (help) is authoritative. This page follows version 0.3.4. Command names, options and messages are in French. Scenes are numbered from 1.

## Make a film

| Command | Effect |
| --- | --- |
| `ms film <url> <folder>` | Study, then storyboard |
| `ms film --sans-site <folder> --brief "…"` | Film from a brief, images in `<folder>/images/` |
| `ms film --marque <slug> <folder> --brief "…"` | Film from a brand kit |
| `ms etudier <url> <folder>` | The study alone |
| `ms storyboard <folder> [--brief "…"]` | The storyboard alone, on an existing study |
| `ms rendre <folder>` | The render |
| `ms lot <file> <root-folder>` | A batch, one "url ; name ; brief" line per film |

### Options for `film`

| Option | Values |
| --- | --- |
| `--brief` | The angle, the audience, the call to action |
| `--modele` (template) | `lancement`, `explainer`, `entreprise`, `social`, `temoignage`, `annonce` |
| `--duree` (duration) | 15 to 120, or `auto` |
| `--format` | `16:9`, `4:5`, `1:1`, `9:16` |
| `--voix` (voice) | `mac:<name>` or `elevenlabs:<id>` |
| `--maquettes` (mockups) | `3d` |
| `--histoire`, `--rythme`, `--look`, `--fin` | Free notes on story, rhythm, look and ending |
| `--exemple <url>` | Second page to study |
| `--article <file>` | With `--sans-site`: a `.txt` or `.md` |
| `--auto` | Renders right away, without waiting for your review |

### Options for `rendre`

| Option | Values |
| --- | --- |
| `--musique` (music) | A name from the catalogue, or `generee` with `--humeur "…"` (mood) |
| `--format` | One of the four formats |
| `--tous-formats` | All four in a row, into `exports/` |
| `--qualite` (quality) | `720p`, `1080p`, `4k` |
| `--sous-titres`, `--bruitages` | Subtitles, sound effects |
| `--moteur` (engine) | `serveur` or `web`, with `--navigateur chrome` or `safari` |

## Edit

| Command | Effect |
| --- | --- |
| `ms demande <folder> <n> "…"` | Changes scene n |
| `ms annuler <folder>` | Undoes the last request |
| `ms libre <folder> <n> "…" [--inserer] [--tous-formats]` | Writes a free scene |
| `ms variantes <folder> [n]` | Three hooks to compare |
| `ms directions <folder>` | Three visual directions |
| `ms voix <folder> [--voix …] [--garder-voix] [--ajuster-scenes]` | Synthesises the voice-over |
| `ms doubler <folder> <language> [--voix …]` | Translated copy |
| `ms copier <film> <copy> [--format …]` | Copy without renders |
| `ms revenir <folder> <n>` | Restores the storyboard of render n |
| `ms lint <folder> [--format …]` | Checks the layout |

## Bring material

| Command | Effect |
| --- | --- |
| `ms visite <url> <folder> [--secondes 12]` | Films the page scrolling |
| `ms ecran <folder> [--secondes 15]` | Records the screen |
| `ms facecam <folder> <take> [--insert <image>]` | Edits a talking-head take |
| `ms reference <folder> <file or link>` | Analyses a film to follow |
| `ms generer <folder> <n> image` or `plan` (clip) | Three generated candidates |
| `ms choisir <folder> <n> <path>` | Keeps one candidate |
| `ms marque liste`, `enregistrer`, `fait`, `images` | Brand kits: list, save, fact, images |
| `ms bibliotheque liste`, `ajouter`, `valider` | Reusable scenes: list, add, approve |

## Export

| Command | Effect |
| --- | --- |
| `ms exporter <folder> --scene <n> [--webm]` | A single scene |
| `ms exporter <folder> --sous-titres` | Subtitles as a layer |
| `ms pack <folder>` | GIF, images, text for a post |
| `ms partager <folder> [--titre "…"] [--dossier]` | Share link, through a service you host |

## Install and check

| Command | Effect |
| --- | --- |
| `ms verifier` | State of the installation, exit code 1 if something blocks |
| `ms installer chrome`, `whisper` or `claude` | Downloads a component |
| `ms modeles` | Providers, keys, models |
| `ms modeles tester` | One test call |
| `ms connecter chatgpt`, `ms deconnecter chatgpt` | ChatGPT session |
| `ms musiques` | The music catalogue |
| `ms ui [--port 4317] [--sans-navigateur]` | The local studio |
| `ms web [--port 4320]` | The web studio, locally |

## In a script

`--auto` chains everything:

```bash
ms film https://example.com films/example --duree 20 --auto
```

Watch the film before publishing it anyway. `ms lot` handles films one at a time and writes a `rapport.csv`.
