---
titre: Serveur MCP
description: Faire faire un film à Claude Code, Claude Desktop ou un autre assistant, avec les 19 outils du serveur MCP.
---

MCP est le protocole qui permet à un assistant d'appeler des outils. Avec le serveur de MotionStudio, tu écris « fais un film de 20 secondes à partir de cette adresse, en vertical » dans ta conversation, et l'assistant s'occupe des étapes.

## Installer

Depuis les sources, pour Claude Code :

```bash
claude mcp add --scope user motion-studio -- bun "$PWD/scripts/mcp.ts"
```

Pour un autre assistant, déclare un serveur local avec la commande `bun` et le chemin complet de `scripts/mcp.ts` :

```json
{
  "mcpServers": {
    "motion-studio": { "command": "bun", "args": ["/chemin/vers/motionstudio/scripts/mcp.ts"] }
  }
}
```

Avec l'app de bureau, ouvre les réglages, partie MCP.

## Le déroulé

1. `etudier_site` relève la page.
2. `proposer_storyboard` écrit et contrôle le film.
3. L'assistant te montre le storyboard. Tu demandes des changements, il appelle `demander_modification`.
4. `rendre_film` lance le rendu en arrière-plan, `statut_rendu` dit où il en est.

Demande à relire avant le rendu. Un assistant pressé saute volontiers cette étape.

## Deux façons d'utiliser le modèle

Par défaut, les outils appellent le modèle réglé dans MotionStudio, comme la ligne de commande.

L'autre mode se passe de réglage : l'assistant est lui-même le modèle. `consigne_claude` lui donne la consigne que le moteur aurait envoyée, il écrit la réponse, et `soumettre_reponse` la fait contrôler. Une réponse refusée revient avec sa raison, exactement comme dans la boucle normale. Le premier outil a « claude » dans son nom, mais marche avec n'importe quel assistant.

## Les outils

| Outil | Rôle |
| --- | --- |
| `etudier_site` | Étudier une page et écrire `etude.json` |
| `proposer_storyboard` | Écrire et contrôler le storyboard |
| `consigne_claude`, `soumettre_reponse` | Laisser l'assistant écrire à la place du modèle réglé |
| `lire_storyboard`, `modifier_storyboard` | Lire et remplacer le film entier |
| `ecrire_scene_libre` | Faire écrire une scène sur mesure |
| `demander_modification`, `annuler_modification` | Changer une scène en une phrase, revenir |
| `lister_marques`, `enregistrer_marque` | Kits de marque |
| `generer_media`, `choisir_media` | Images et plans générés, trois candidats |
| `analyser_reference` | Suivre la structure d'un film existant |
| `poser_facecam` | Monter une prise face caméra |
| `doubler_film` | Traduire un film |
| `rendre_film`, `statut_rendu` | Rendre et suivre |
| `lister_musiques` | Le catalogue des musiques |

## Les limites posées

Les outils n'écrivent que dans le dossier des films, et ne lisent que là, à deux exceptions près : `poser_facecam` et `analyser_reference` ouvrent la vidéo dont on leur donne le chemin, où qu'elle soit, et des images de la référence partent au modèle. Vérifie ce chemin avant d'accepter l'appel. Les plafonds de dépense valent aussi ici.

Après une mise à jour de MotionStudio, ouvre une nouvelle conversation : la liste des outils est lue au démarrage.
