# MotionStudio

D'un site ou d'un brief à un film MP4 de 15 secondes à 2 minutes, rendu sur ta machine. MotionStudio étudie la page,
Claude écrit le storyboard, tu retouches dans l'éditeur, ton ordinateur rend le film en 16:9, 4:5, 1:1 ou 9:16.

Libre et gratuit : pas de compte, pas d'abonnement, pas de filigrane. Tu branches ton Claude (clé API, Claude Code
ou MCP) et tu ne paies que lui.

*English summary [below](#in-english).*

- Site : https://motionstudio.morain.fr
- Studio web, sans installation : https://studio.motionstudio.morain.fr
- App de bureau (Mac, Windows) : [dernière version](https://github.com/alexis-morain/motionstudio/releases/latest)

## Ce que ça fait

- **Étude** d'un site (textes, couleurs, police, logo, captures, chiffres) ou départ d'un brief de trois lignes.
- **Storyboard** écrit par Claude, 16 types de scènes : gabarits, graphiques sourcés sur les vrais chiffres de la
  page, étapes, maquettes 3D, face caméra, et scènes « libres » dont Claude écrit le code, compilé dans un bac à sable.
- **Contrôle de mise en page** avant le rendu : texte coupé, hors cadre, chevauchant.
- **Voix off** (voix du Mac, Piper en local, ElevenLabs avec ta clé), sous-titres calés au mot, bruitages, musique,
  mixage à −15 LUFS.
- **Retouche** dans le studio ou en une phrase (« raccourcis la scène 3 »), chaque demande s'annule.
- **Rendu** 720p, 1080p ou 4K, quatre formats, scène seule en WebM transparent, doublage français ⇄ anglais.

## Trois façons de s'en servir

| | Pour qui | Claude | Étude d'un site |
| --- | --- | --- | --- |
| App de bureau | Le cas général | Clé API, Claude Code, MCP | Oui, sur ta machine |
| Studio web | Essayer sans rien installer | Clé API | Non : brief et images |
| Ligne de commande et MCP | Automatiser, piloter depuis Claude Code | Claude Code, clé API | Oui |

## Depuis les sources

Il faut [Bun](https://bun.sh) 1.3 ou plus récent, `ffmpeg` et `ffprobe`. Pour les sous-titres : `whisper-cli`
(whisper.cpp). Pour un film de référence par lien : `yt-dlp`.

```bash
git clone https://github.com/alexis-morain/motionstudio && cd motionstudio
bun install
bun scripts/bruitages.ts && bun scripts/musiques.ts   # sons et musiques CC BY, hors git

bun scripts/ms.ts ui                                  # le studio, http://localhost:4317
bun scripts/ms.ts film https://exemple.fr films/exemple --auto   # étude, storyboard et rendu d'un trait
bun scripts/ms.ts aide                                # toutes les commandes
```

Par défaut le moteur appelle Claude Code (`claude -p`), installé et connecté par toi. Avec une clé API :

```bash
export MS_CLAUDE=cle MS_CLE_ANTHROPIC=sk-ant-…
```

Serveur MCP (19 outils, pour Claude Code ou Claude Desktop) : `bun scripts/mcp.ts`.

App de bureau : `cd app && bun install && bun construire.ts`, détail dans [`app/README.md`](app/README.md).
Studio web : `bun scripts/ms.ts web`.

## Ce qui quitte ta machine

Les textes et images que Claude lit pour écrire et relire les scènes, vers Anthropic, avec ton accès. Remotion reçoit
ton adresse IP à chaque rendu dans la page (télémétrie de sa licence gratuite). Rien d'autre : films, captures et voix
restent sur ton disque. Détail : https://motionstudio.morain.fr/confidentialite/

## Organisation du dépôt

| Dossier | Contenu |
| --- | --- |
| `src/` | Le moteur : étude (Playwright), storyboard, scènes, composition et rendu (Remotion), voix, son, prompts |
| `ui/` | Le studio (Vite, React), dont `ui/web/` pour la version dans le navigateur |
| `app/` | L'app de bureau (Electron) |
| `scripts/` | `ms.ts` (ligne de commande), `mcp.ts` (serveur MCP), `tests.ts` |
| `service/` | Service facultatif à héberger soi-même sur Cloudflare (sauvegarde, partage, étude en ligne). Rien n'en dépend |
| `site/` | La page de présentation |
| `tests/` | Près de 1 500 tests |

## Licence

Le code de MotionStudio est sous [AGPL-3.0-or-later](LICENSE) : tu peux t'en servir, le modifier et le redistribuer
aux mêmes conditions, y compris si tu l'héberges pour d'autres.

**Remotion n'est pas un logiciel libre.** Le rendu passe par [Remotion](https://www.remotion.dev), gratuit pour un
particulier, une organisation à but non lucratif ou une entreprise de trois personnes au plus. Une entreprise plus
grande doit prendre une licence chez Remotion avant de se servir de MotionStudio. [`NOTICE.md`](NOTICE.md) porte la
permission qui autorise à distribuer MotionStudio lié à Remotion ; elle ne change rien à la licence de Remotion.

Voix, polices et musiques tierces : [`LICENCES-TIERCES.md`](LICENCES-TIERCES.md). Chaque film rendu sort avec un
`CREDITS.txt` à reprendre quand une musique ou une voix l'exige.

Contribuer : [`CONTRIBUTING.md`](CONTRIBUTING.md). MotionStudio est un projet indépendant d'Alexis Morain, sans lien
avec Anthropic ni avec Remotion.

## In English

MotionStudio turns a website or a three-line brief into a 15-second to 2-minute MP4, rendered on your own machine.
It studies the page, Claude writes the storyboard, you adjust it in the editor, and your computer renders the film in
16:9, 4:5, 1:1 or 9:16, with voice-over, word-timed subtitles and music.

It is free and open source (AGPL-3.0-or-later): no account, no subscription, no watermark. You bring your own Claude
(API key, Claude Code, or MCP) and pay only for that. The interface and the films are in English and French; the code
and its comments are in French.

One caveat: rendering relies on [Remotion](https://www.remotion.dev), which is not open source. It is free for
individuals, non-profits and companies of up to three people; larger companies need a Remotion licence. See
[`NOTICE.md`](NOTICE.md).

Try it in the browser at https://studio.motionstudio.morain.fr, download the desktop app from the
[releases](https://github.com/alexis-morain/motionstudio/releases/latest), or run it from source with the commands
above.
