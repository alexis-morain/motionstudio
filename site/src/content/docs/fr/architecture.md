---
titre: Architecture
description: Comment le code est rangé, les choix techniques et leurs raisons, et par où entrer selon ce que tu veux changer.
---

MotionStudio est un dépôt unique en TypeScript, exécuté par Bun. Le moteur ne connaît pas l'interface : la ligne de commande, le serveur MCP, le studio et l'app appellent le même code.

## Les dossiers

| Dossier | Contenu |
| --- | --- |
| `src/` | Le moteur |
| `ui/` | Le studio (Vite, React). `ui/web/` est la version du navigateur |
| `app/` | L'app de bureau (Electron) |
| `scripts/` | `ms.ts` (ligne de commande), `mcp.ts` (serveur MCP), `tests.ts` |
| `service/` | Un service facultatif à héberger soi-même sur Cloudflare. Rien n'en dépend |
| `site/` | Ce site et cette documentation (Astro) |
| `tests/` | La suite de tests |

## Dans le moteur

| Module | Rôle |
| --- | --- |
| `src/etude/` | Ouvrir une page, relever la charte et les textes (Playwright) |
| `src/prompts/` | Les consignes envoyées au modèle |
| `src/claude/` | Appeler un modèle, quel que soit le fournisseur, et noter le coût |
| `src/storyboard/` | Assembler, contrôler, retoucher |
| `src/film/` | Le schéma, la composition, les transitions, la mesure de mise en page |
| `src/scenes/` | Les gabarits |
| `src/libre/` | ms-kit, le compilateur et la boucle d'écriture des scènes libres |
| `src/voix/`, `src/son/` | Synthèse, sous-titres, mixage |
| `src/rendu/` | Rendu, bac à sable, exports, versions |
| `src/web/` | Ce qui remplace le disque et ffmpeg dans un navigateur |

## Les choix qui comptent

### Un fichier au milieu

Tout converge vers `storyboard.json`, validé par un schéma zod. Ce qui écrit et ce qui rend ne se parlent jamais directement. Ajouter une façon d'écrire, comme le serveur MCP, n'a pas touché au rendu.

### Des gabarits en code

Une scène est un composant React qui calcule une image à partir du temps. Le texte reste du texte, net en 4K et modifiable, et le même film donne deux fois les mêmes images. Le prix à payer est Remotion, qui n'est pas un logiciel libre.

### Mesurer là où on dessine

Le contrôle de mise en page tourne dans le même navigateur, avec les mêmes composants et la même police que le rendu. Une estimation à partir du nombre de caractères se trompait trop souvent.

### Des fonctions pures au centre

Les règles (chiffres sourcés, durées, coupes de sous-titres) ne touchent ni au disque ni au réseau. Elles servent telles quelles sur ta machine, dans le navigateur et dans le service, et se testent en quelques millisecondes.

### Échouer fermé

Une réponse du modèle qui ne passe pas n'est pas réparée en silence. Un bac à sable qui ne démarre pas n'exécute rien. Un prix inconnu est affiché comme inconnu.

## Par où entrer

| Tu veux | Ouvre |
| --- | --- |
| Changer un gabarit | `src/scenes/`, puis `ms lint` dans les quatre formats |
| Ajouter un type de scène | `src/film/schema.ts`, `src/scenes/`, les consignes, l'éditeur |
| Ajouter un fournisseur | `src/claude/` |
| Ajouter un contrôle | `src/storyboard/controles.ts` ou `src/film/mise-en-page.ts` |
| Ajouter une commande | `scripts/ms.ts` |
| Corriger cette doc | `site/src/content/docs/` |

Les noms et les commentaires sont en français. Les commentaires racontent souvent pourquoi, parfois avec la date du bug.
