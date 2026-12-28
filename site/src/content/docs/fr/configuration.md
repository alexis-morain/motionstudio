---
titre: Configuration
description: Les variables d'environnement et les fichiers de réglages, avec leur valeur par défaut.
---

Dans l'app, l'essentiel se règle dans l'interface. Ces variables servent à la ligne de commande et au serveur MCP.

## Le modèle

| Variable | Rôle |
| --- | --- |
| `MS_CLAUDE` | La voie : `cli-client` (abonnement Claude), `fournisseur` (clé ou modèle local), `chatgpt` |
| `MS_FOURNISSEUR` | Avec `fournisseur` : `anthropic`, `openai`, `openrouter`, `gemini`, `mistral`, `groq`, `deepseek`, `together`, `fireworks`, `ollama`, `lmstudio`, `compatible` |
| `MS_FOURNISSEUR_URL` | L'adresse du serveur : obligatoire avec `compatible`, facultative avec Ollama et LM Studio |
| `MS_CLE_<ID>` | La clé, par exemple `MS_CLE_OPENAI` |
| `MS_MODELE_STANDARD` | Le modèle de tous les jours |
| `MS_MODELE_FORT` | Celui des scènes difficiles |

### Décrire un modèle inconnu

MotionStudio connaît les capacités des modèles courants. Pour un autre, dis-le-lui :

| Variable | Valeur |
| --- | --- |
| `MS_MODELE_VISION` | `1` s'il lit les images, `0` sinon |
| `MS_MODELE_CONTEXTE` | Taille du contexte, en jetons |
| `MS_MODELE_CODE` | `1` s'il écrit du code de scène correct, `0` sinon |

## La dépense

`MS_PLAFOND_FILM` fixe le plafond par film en dollars, `2` par défaut, `0` pour aucun. `plafondModele` dans `projet.json` l'emporte pour un film.

## Le rendu et les contrôles

| Variable | Rôle | Défaut |
| --- | --- | --- |
| `MS_CHROME` | Chemin d'un Chrome de rendu à imposer | celui de Remotion |
| `MS_MOTEUR_RENDU` | `serveur` ou `web` | `serveur` |
| `MS_GL` | `logiciel` se passe de la carte graphique, beaucoup plus lent en 3D | carte graphique |
| `MS_LINT` | `0` éteint le contrôle bloquant de mise en page | actif |
| `MS_FLUIDE` | `0` coupe l'anti-tremblement, pour comparer | actif |

## Le son

`ELEVENLABS_API_KEY` donne accès à tes voix ElevenLabs depuis les sources.

## Où poser les clés

Dans ton terminal ou dans un fichier `.env` à la racine du dépôt, que Bun lit seul et que git ignore. Ne mets jamais de clé dans `projet.json` ni dans un brief : le dossier d'un film se partage.

## Les fichiers

| Fichier | Contenu |
| --- | --- |
| `films/<nom>/projet.json` | Réglages de création d'un film |
| `films/<nom>/storyboard.json` | Le film |
| `src/voix/prononciation.txt` | Lexique de prononciation |
| `~/.config/motionstudio/chatgpt/` | Session ChatGPT, lisible par toi seul |
