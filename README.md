# MotionStudio

D'un site ou d'un brief à un film MP4 de 15 secondes à 2 minutes, rendu sur ta machine. MotionStudio étudie la page,
ton modèle d'IA écrit le storyboard, tu retouches dans l'éditeur, ton ordinateur rend le film en 16:9, 4:5, 1:1 ou 9:16.

Libre et gratuit : pas de compte, pas de filigrane, rien à payer à MotionStudio. Tu branches ton modèle d'IA
(abonnement Claude ou ChatGPT, clé API d'un fournisseur, modèle local, MCP) et tu ne paies que lui.

*[Full English version](README.en.md), summary [below](#in-english).*

- Site : https://motionstudio.morain.fr
- Documentation : https://motionstudio.morain.fr/docs/
- Studio web, sans installation : https://studio.motionstudio.morain.fr
- App de bureau (Mac, Windows) : [dernière version](https://github.com/alexis-morain/motionstudio/releases/latest)

## Ce que ça fait

- **Étude** d'un site (textes, couleurs, police, logo, captures, chiffres) ou départ d'un brief de trois lignes.
- **Storyboard** écrit par ton modèle d'IA, 16 types de scènes : gabarits, graphiques sourcés sur les vrais chiffres de
  la page, étapes, maquettes 3D, face caméra, et scènes « libres » dont le modèle écrit le code, compilé dans un bac à sable.
- **Contrôle de mise en page** avant le rendu : texte coupé, hors cadre, chevauchant.
- **Voix off** (voix du Mac, Piper en local, ElevenLabs avec ta clé), sous-titres calés au mot, bruitages, musique,
  mixage à −15 LUFS.
- **Retouche** dans le studio ou en une phrase (« raccourcis la scène 3 »), chaque demande s'annule.
- **Rendu** 720p, 1080p ou 4K, quatre formats, scène seule en WebM transparent, doublage français ⇄ anglais.

## Exemples

Six films faits par MotionStudio le 23/12/2026, minutés pendant la fabrication. Le détail (commandes exactes, essais,
coût, retouches) est dans [`docs/exemples.md`](docs/exemples.md) ; le studio les montre dans « Exemples ».

| [![MotionStudio](ui/public/exemples/lancement-motionstudio/poster.jpg)](ui/public/exemples/lancement-motionstudio/apercu.mp4) | [![SaaS Radar](ui/public/exemples/explainer-saasradar/poster.jpg)](ui/public/exemples/explainer-saasradar/apercu.mp4) | [![Brasserie de la Fermette](ui/public/exemples/annonce-portes-ouvertes/poster.jpg)](ui/public/exemples/annonce-portes-ouvertes/apercu.mp4) |
| --- | --- | --- |
| Lancement, depuis motionstudio.morain.fr : 1 min 41, 3 retouches | Explainer avec voix off, depuis saasradar.fr : 1 min 51, sans retouche | Annonce 1:1 depuis un brief (marque inventée) : 1 min 39, 1 retouche |

## Trois façons de s'en servir

| | Pour qui | Modèle d'IA | Étude d'un site |
| --- | --- | --- | --- |
| App de bureau | Le cas général | Abonnement Claude ou ChatGPT, clé API, modèle local, MCP | Oui, sur ta machine |
| Studio web | Essayer sans rien installer | Clé API, modèle local | Non : brief et images |
| Ligne de commande et MCP | Automatiser, piloter depuis ton assistant | Abonnement Claude ou ChatGPT, clé API, modèle local | Oui |

## Premier film en cinq minutes

Depuis les sources, en ligne de commande. Pour l'app de bureau, télécharge-la plutôt depuis les
[releases](https://github.com/alexis-morain/motionstudio/releases/latest) : elle embarque Bun et règle le modèle dans
ses réglages.

**1. Prérequis.** [Bun](https://bun.sh) 1.3 ou plus récent, `ffmpeg` et `ffprobe` (`brew install ffmpeg` sur Mac,
`winget install ffmpeg` sous Windows). Environ 2 Go de disque libres. Chrome Headless Shell (environ 140 Mo) est
téléchargé tout seul au premier `ms film`, ou tout de suite avec `bun scripts/ms.ts installer chrome` (archive vérifiée par SHA-256).

**2. Installation.**

```bash
git clone https://github.com/alexis-morain/motionstudio && cd motionstudio
bun install
bun scripts/bruitages.ts      # quelques secondes : les bruitages, fabriqués avec ffmpeg
bun scripts/musiques.ts       # environ 2 minutes : trois musiques CC BY, avec une ligne de progression par piste
```

Bruitages et musiques ne servent qu'avec `--bruitages` et `--musique <nom>` ; tu peux les remettre à plus tard.

**3. Brancher ton modèle.** MotionStudio n'écrit pas le storyboard lui-même : il le demande à un modèle que tu
fournis, et ne paie rien à ta place. Choisis une branche avec `MS_CLAUDE` (nom historique, il vaut pour tous les
modèles), dans le terminal où tu lances `ms` :

| Tu as | Commande | Facturé à |
| --- | --- | --- |
| Un abonnement Claude (Pro, Max) | `export MS_CLAUDE=cli-client`, puis `bun scripts/ms.ts verifier` : si tu n'es pas connecté, il donne la commande à lancer une fois. Claude Code arrive avec `bun install`, rien à installer à part | ton abonnement Claude |
| Un abonnement ChatGPT (Plus, Pro), expérimental, non vérifié sur un vrai compte | `bun scripts/ms.ts connecter chatgpt` une fois (le navigateur s'ouvre), puis `export MS_CLAUDE=chatgpt` | ton abonnement ChatGPT |
| Une clé API Anthropic | `export MS_CLAUDE=fournisseur MS_FOURNISSEUR=anthropic MS_CLE_ANTHROPIC=sk-ant-…` | ta clé |
| Une clé OpenAI | `export MS_CLAUDE=fournisseur MS_FOURNISSEUR=openai MS_CLE_OPENAI=…` (ou `OPENAI_API_KEY`) | ta clé |
| Une clé OpenRouter | `export MS_CLAUDE=fournisseur MS_FOURNISSEUR=openrouter MS_CLE_OPENROUTER=… MS_MODELE_STANDARD=<modèle>` | ta clé |
| Une clé Groq, Mistral, Gemini, DeepSeek, Together, Fireworks | `MS_FOURNISSEUR=groq` (`mistral`, `gemini`, `deepseek`, `together`, `fireworks`) et `MS_CLE_<ID>`, par exemple `MS_CLE_GROQ` (ou la variable habituelle du fournisseur, `GROQ_API_KEY`…) ; Fireworks sans modèle par défaut : `MS_MODELE_STANDARD` | ta clé |
| Ollama ou LM Studio sur ta machine | `export MS_CLAUDE=fournisseur MS_FOURNISSEUR=ollama MS_MODELE_STANDARD=<modèle>` (`lmstudio` pour LM Studio) | rien |
| Un autre serveur compatible OpenAI | `MS_FOURNISSEUR=compatible MS_FOURNISSEUR_URL=https://… MS_CLE_COMPATIBLE=… MS_MODELE_STANDARD=<modèle>` | selon le serveur |
| Claude Code, Claude Desktop ou un autre assistant qui pilote le moteur | pas de variable : déclare le serveur MCP, `claude mcp add --scope user motion-studio -- bun $PWD/scripts/mcp.ts` (19 outils) | ton assistant |

Chaque fournisseur a un modèle standard et un modèle fort (scènes difficiles, à partir du 3e essai d'une scène libre) ;
`MS_MODELE_STANDARD` et `MS_MODELE_FORT` les changent. `bun scripts/ms.ts modeles` liste les fournisseurs, les clés
trouvées et les modèles par niveau ; `bun scripts/ms.ts modeles tester` fait un appel minuscule au fournisseur choisi
(clé, modèle, coût). `ANTHROPIC_API_KEY` n'est jamais lue : Claude Code, lui, s'en sert à la place de ton abonnement si elle est posée, et ces appels-là échappent au plafond ci-dessous.

Avec une clé payée à l'appel, chaque film a un plafond de dépense de 2 $, vérifié avant chaque appel : `MS_PLAFOND_FILM=5` le change, `plafondModele` dans `projet.json` ou l'en-tête du studio le règle pour un film, 0 l'enlève.
Si le prix du modèle est inconnu (Fireworks, serveur compatible, modèle hors liste), le plafond ne compte que les coûts annoncés par le
fournisseur ; s'il n'en annonce pas, il ne protège pas : fixe alors une limite de dépense chez lui.

Ollama limite le contexte à 4 096 jetons par défaut, trop peu pour un storyboard : lance-le avec
`OLLAMA_CONTEXT_LENGTH=65536 ollama serve`. Ce qu'on a mesuré :
Claude est la référence ; un petit modèle local (gemma4 e4b, 4 milliards de paramètres) écrit le storyboard et les
retouches, en quelques minutes, et rate le plus souvent les scènes libres. Les autres modèles en ligne passent par les
mêmes contrôles (un storyboard faux est refusé, jamais rendu) mais n'ont pas encore été mesurés.

**4. Vérifier.** `bun scripts/ms.ts verifier` donne une ligne par point (Bun, ffmpeg, Chrome, modèle, bruitages,
musiques, disque), ✓ ou ✗, avec la commande qui répare. Il sort en code 1 si un point bloquant manque.

**5. Faire le film.**

```bash
bun scripts/ms.ts film https://exemple.fr films/exemple --duree 25 --format 16:9
```

Étude du site, puis storyboard : environ 2 minutes, téléchargement de Chrome compris (annoncé dans la sortie).
`--duree` va de 15 à 120 secondes (`auto` laisse le modèle choisir), `--format` vaut `16:9`, `4:5`, `1:1` ou `9:16`.
Pour partir d'un brief sans site : `bun scripts/ms.ts film --sans-site films/exemple --brief "…"`. Pour partir d'un article :
ajouter `--article article.txt` (dans le studio, « Un article ou un PDF »).

**6. Relire.** Ouvre `films/exemple/STORYBOARD.md` (les scènes, leurs textes, leurs durées). Pour corriger, modifie
`films/exemple/storyboard.json`, ou demande-le en une phrase : `bun scripts/ms.ts demande films/exemple 3 "raccourcis le titre"`.

**7. Rendre.**

```bash
bun scripts/ms.ts rendre films/exemple [--musique wallpaper] [--bruitages] [--format 9:16] [--qualite 4k]
```

Le premier rendu prend environ une minute pour un film de 25 secondes (le moteur prépare ses caches) ; les suivants
vont bien plus vite. Le MP4 est `films/exemple/film.mp4` ; chaque rendu est aussi gardé dans `films/exemple/rendus/vN/`.
Si le film dure plus de 5 % de plus que la durée demandée, la fin du rendu dit pourquoi (scènes allongées pour la lecture,
voix plus longue que prévu).

Le studio, qui réunit tout cela dans une page : `bun scripts/ms.ts ui` (http://localhost:4317). Toutes les commandes :
`bun scripts/ms.ts aide`.

## Autres outils, depuis les sources

Pour les sous-titres : `whisper-cli` (whisper.cpp). Pour un film de référence par lien : `yt-dlp`.
App de bureau : `cd app && bun install && bun construire.ts`, détail dans [`app/README.md`](app/README.md).
Studio web : `bun scripts/ms.ts web`.

## Ce qui quitte ta machine

Les textes et images que le modèle lit pour écrire et relire les scènes, vers le seul fournisseur que tu as choisi,
directement depuis ta machine (rien avec un modèle local). Remotion reçoit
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

## Soutenir le projet

MotionStudio est gratuit et le reste. Si tu veux aider à payer le temps passé dessus :
[GitHub Sponsors](https://github.com/sponsors/alexis-morain) (par mois ou une seule fois, 0 % de frais),
[Ko-fi](https://ko-fi.com/alexismorain), [Buy Me a Coffee](https://buymeacoffee.com/alexismorain) ou
[PayPal](https://paypal.me/alexmorain2612). Un don n'ouvre aucune fonction. Les sponsors GitHub publics sont cités dans la
page « Crédits » du studio.

## Licence

Le code de MotionStudio est sous [AGPL-3.0-or-later](LICENSE) : tu peux t'en servir, le modifier et le redistribuer
aux mêmes conditions, y compris si tu l'héberges pour d'autres.

**Remotion n'est pas un logiciel libre.** Le rendu passe par [Remotion](https://www.remotion.dev), gratuit pour un
particulier, une organisation à but non lucratif ou une entreprise de trois personnes au plus. Une entreprise plus
grande doit prendre une licence chez Remotion avant de se servir de MotionStudio. [`NOTICE.md`](NOTICE.md) porte la
permission qui autorise à distribuer MotionStudio lié à Remotion ; elle ne change rien à la licence de Remotion.

**Le Claude Agent SDK et Claude Code non plus.** Ils ne servent qu'à la voie « abonnement Claude », sous les
[conditions d'Anthropic](https://code.claude.com/docs/en/legal-and-compliance). `NOTICE.md` porte la même permission
pour eux.

Voix, polices et musiques tierces : [`LICENCES-TIERCES.md`](LICENCES-TIERCES.md). Chaque film rendu sort avec un
`CREDITS.txt` à reprendre quand une musique ou une voix l'exige.

Contribuer : [`CONTRIBUTING.md`](CONTRIBUTING.md). MotionStudio est un projet indépendant d'Alexis Morain, sans lien
avec Anthropic ni avec Remotion.

## In English

MotionStudio turns a website or a three-line brief into a 15-second to 2-minute MP4, rendered on your own machine.
It studies the page, your AI model writes the storyboard, you adjust it in the editor, and your computer renders the film in
16:9, 4:5, 1:1 or 9:16, with voice-over, word-timed subtitles and music.

It is free and open source (AGPL-3.0-or-later): no account, no subscription, no watermark. You bring your own AI model
(Claude or ChatGPT subscription, an API key from Anthropic, OpenAI, OpenRouter, Groq, Mistral, Gemini, DeepSeek,
Together or Fireworks, a local model with Ollama or LM Studio, or MCP) and pay only for that. MotionStudio is tuned on
Claude; small local models handle the storyboard and edits but rarely the custom scenes; other online models have not
been measured yet. The interface and the films are in English and French; the code
and its comments are in French.

One caveat: rendering relies on [Remotion](https://www.remotion.dev), which is not open source. It is free for
individuals, non-profits and companies of up to three people; larger companies need a Remotion licence. The Claude
subscription option uses the Claude Agent SDK and Claude Code, which are not open source either and come under
[Anthropic's terms](https://code.claude.com/docs/en/legal-and-compliance). See [`NOTICE.md`](NOTICE.md).

Try it in the browser at https://studio.motionstudio.morain.fr, download the desktop app from the
[releases](https://github.com/alexis-morain/motionstudio/releases/latest), or run it from source with the commands
above.

Six example films made by the engine, with how long each took, how many model attempts and what was edited, are listed
in [`docs/exemples.md`](docs/exemples.md) (in French) and shown in the studio under “Examples”.

MotionStudio is free and stays free. To help pay for the time spent on it, you can
donate on [GitHub Sponsors](https://github.com/sponsors/alexis-morain) (monthly or one-time, 0% fees),
[Ko-fi](https://ko-fi.com/alexismorain), [Buy Me a Coffee](https://buymeacoffee.com/alexismorain) or
[PayPal](https://paypal.me/alexmorain2612). Public GitHub sponsors are named on the studio's Credits page.

### First film in five minutes (from source)

You need [Bun](https://bun.sh) 1.3+, `ffmpeg` and `ffprobe`, and about 2 GB of free disk. Chrome Headless Shell
(about 140 MB) is downloaded on the first `ms film`.

```bash
git clone https://github.com/alexis-morain/motionstudio && cd motionstudio
bun install
bun scripts/bruitages.ts && bun scripts/musiques.ts   # sound effects, then three CC BY tracks (about 2 minutes)

export MS_CLAUDE=cli-client                           # Claude subscription (Claude Code comes with bun install)
bun scripts/ms.ts verifier                            # checks the setup; if you are not signed in, prints the command to run once
# or: bun scripts/ms.ts connecter chatgpt && export MS_CLAUDE=chatgpt        # ChatGPT subscription (experimental, not yet verified on a real account)
# or: export MS_CLAUDE=fournisseur MS_FOURNISSEUR=openai MS_CLE_OPENAI=…    # an API key (anthropic, openrouter, groq…)
# or: export MS_CLAUDE=fournisseur MS_FOURNISSEUR=ollama MS_MODELE_STANDARD=<model>   # local, OLLAMA_CONTEXT_LENGTH=65536
bun scripts/ms.ts modeles tester                      # one tiny call to the chosen provider: key, model, cost
bun scripts/ms.ts verifier                            # one line per check, ✓ or ✗, with the fix

bun scripts/ms.ts film https://example.com films/example --duree 25 --format 16:9   # study + storyboard, about 2 min
# read films/example/STORYBOARD.md, edit storyboard.json if needed, then:
bun scripts/ms.ts rendre films/example                # the MP4 is films/example/film.mp4
```

With a pay-per-call key, each film has a $2 spending cap, checked before every call: `MS_PLAFOND_FILM=5` changes it, `plafondModele` in `projet.json` or the studio header sets it for one film, 0 removes it.
If the model's price is unknown (Fireworks, a compatible server, a model outside the list), the cap only counts the costs the provider
reports; if it reports none, the cap can't protect you, so set a spending limit with the provider.
If `ANTHROPIC_API_KEY` is set, Claude Code uses it instead of your subscription, and those calls are outside the cap.

The first render takes about a minute for a 25-second film; later ones are much faster. If the film ends up more than
5 % longer than the length you asked for, the end of the render says why. The command-line interface is in French.
