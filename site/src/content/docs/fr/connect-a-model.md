---
titre: Brancher un modèle
description: Abonnement Claude ou ChatGPT, clé API, modèle local ou assistant MCP. Ce qu'on a mesuré, et ce qu'on ne sait pas encore.
---

MotionStudio n'écrit pas les films lui-même. Il le demande à un modèle que tu fournis, pour le storyboard, les scènes libres, les retouches et les traductions. Le rendu, la voix gratuite et les sous-titres s'en passent.

## Quelle voie choisir

| Tu as | Prends | Facturé à |
| --- | --- | --- |
| Un abonnement Claude (Pro, Max) | Claude Code, la voie la mieux testée | ton abonnement |
| Une clé API | Le fournisseur correspondant | ta clé |
| Un ordinateur puissant et des données sensibles | Ollama ou LM Studio | personne |
| Un assistant qui parle MCP | Le [serveur MCP](/docs/mcp/) | ton assistant |
| Un abonnement ChatGPT (Plus, Pro) | La voie expérimentale, non vérifiée sur un vrai compte | ton abonnement |

Dans l'app et le studio web, tout se règle dans les réglages. Le reste de la page concerne la ligne de commande, où la variable `MS_CLAUDE` choisit la voie. Le nom est historique : il vaut pour tous les modèles.

## Abonnement Claude

```bash
export MS_CLAUDE=cli-client
bun scripts/ms.ts verifier
```

Claude Code arrive avec `bun install`. Si tu n'es pas connecté, `verifier` donne la commande à lancer une fois. La connexion se fait sur la page d'Anthropic et MotionStudio ne lit pas tes identifiants.

> Si `ANTHROPIC_API_KEY` est posée dans ton terminal, Claude Code s'en sert à la place de ton abonnement. Ces appels sont facturés et échappent au plafond de MotionStudio. Retire la variable si ce n'est pas voulu.

## Clé API

```bash
export MS_CLAUDE=fournisseur MS_FOURNISSEUR=anthropic MS_CLE_ANTHROPIC=sk-ant-…
bun scripts/ms.ts modeles tester
```

`modeles tester` fait un appel minuscule et affiche le modèle, la réponse et le coût. `modeles` sans argument liste les fournisseurs, les clés trouvées et les modèles proposés.

| Fournisseur | `MS_FOURNISSEUR` | Clé | À savoir |
| --- | --- | --- | --- |
| Anthropic | `anthropic` | `MS_CLE_ANTHROPIC` | `ANTHROPIC_API_KEY` n'est jamais lue |
| OpenAI | `openai` | `MS_CLE_OPENAI` | |
| OpenRouter | `openrouter` | `MS_CLE_OPENROUTER` | Pose `MS_MODELE_STANDARD` |
| Google | `gemini` | `MS_CLE_GEMINI` | |
| Mistral | `mistral` | `MS_CLE_MISTRAL` | |
| Groq | `groq` | `MS_CLE_GROQ` | |
| DeepSeek | `deepseek` | `MS_CLE_DEEPSEEK` | |
| Together | `together` | `MS_CLE_TOGETHER` | |
| Fireworks | `fireworks` | `MS_CLE_FIREWORKS` | Pose `MS_MODELE_STANDARD`, prix inconnu |
| Serveur compatible OpenAI | `compatible` | `MS_CLE_COMPATIBLE` | Pose `MS_FOURNISSEUR_URL` et `MS_MODELE_STANDARD` |

À défaut de `MS_CLE_…`, la variable habituelle du fournisseur est lue aussi (`GEMINI_API_KEY`, `MISTRAL_API_KEY`…), sauf pour Anthropic.

Crée chez ton fournisseur une clé réservée à MotionStudio, avec une limite de dépense. C'est la seule protection qui marche dans tous les cas.

## Modèle standard et modèle fort

Chaque fournisseur a deux niveaux. Le modèle standard écrit le storyboard et les retouches. Le modèle fort prend le relais sur les scènes difficiles, à partir du troisième essai d'une scène libre.

```bash
export MS_MODELE_STANDARD=<modèle> MS_MODELE_FORT=<modèle>
```

Sans modèle fort, le standard fait tout.

## Modèle local

```bash
OLLAMA_CONTEXT_LENGTH=65536 ollama serve
export MS_CLAUDE=fournisseur MS_FOURNISSEUR=ollama MS_MODELE_STANDARD=<modèle>
```

Ollama limite le contexte à 4 096 jetons par défaut, trop peu pour un storyboard. La première ligne règle ce point, et c'est l'oubli le plus courant. Pour LM Studio, `MS_FOURNISSEUR=lmstudio`.

## Abonnement ChatGPT

```bash
bun scripts/ms.ts connecter chatgpt
export MS_CLAUDE=chatgpt
```

Le navigateur s'ouvre pour la connexion et la session est rangée dans `~/.config/motionstudio/chatgpt/`. `deconnecter chatgpt` la révoque et efface les jetons. Cette voie est expérimentale et n'a pas été vérifiée sur un vrai compte. Si tu l'essaies, un ticket avec le résultat aide beaucoup.

## Ce qu'on a mesuré

| Modèle | Storyboard et retouches | Scènes libres |
| --- | --- | --- |
| Claude | Référence, le plus souvent au premier essai | Un à deux essais dans la plupart des cas |
| gemma4 e4b, local, 4 milliards de paramètres | Oui, en quelques minutes | Échec le plus souvent |
| Autres modèles en ligne | Non mesuré | Non mesuré |

Un modèle faible coûte des essais, pas la justesse du film : un storyboard faux est refusé, jamais rendu.
