---
titre: Documentation de MotionStudio
court: Introduction
description: MotionStudio fait des films courts à partir d'un site ou d'un brief. Ton modèle d'IA écrit, le moteur contrôle, ta machine rend le MP4.
---

<video controls playsinline preload="none" poster="/medias/exemples/lancement-motionstudio.jpg" src="/medias/exemples/lancement-motionstudio.mp4" aria-label="Film de lancement de MotionStudio, en 16:9"></video>
<p class="legende">Le film de lancement de MotionStudio, tiré de son propre site : 28 secondes, fait en 1 min 41 de calcul et trois retouches.</p>

Tu donnes une adresse. Une à deux minutes plus tard, tu as un storyboard : des scènes, leurs textes, leurs durées, aux couleurs du site. Tu corriges ce qui ne va pas, tu lances le rendu, tu récupères un fichier vidéo de 15 secondes à 2 minutes.

<ol class="chaine">
<li><b>Étude</b>Couleurs, police, logo, captures, chiffres de la page.</li>
<li><b>Storyboard</b>Ton modèle d'IA choisit les scènes et écrit les textes.</li>
<li><b>Contrôle</b>Chiffres sourcés, citations exactes, textes dans le cadre.</li>
<li><b>Retouche</b>À la main ou en une phrase. C'est toi qui valides.</li>
<li><b>Rendu</b>Un MP4 calculé sur ta machine, sans filigrane.</li>
</ol>

Le logiciel est libre (AGPL-3.0-or-later) et gratuit. Il n'a pas de compte utilisateur et ne contient pas de modèle d'IA : tu branches le tien, un abonnement, une clé API ou un modèle local.

## Par où commencer

- Tu veux un film maintenant : [Premier film](/docs/premier-film/).
- Tu veux savoir si l'outil est pour toi : [Pourquoi MotionStudio](/docs/pourquoi/). La page dit aussi ce qu'il fait mal.
- Tu veux comprendre ce qui se passe entre l'adresse et le MP4 : [Comment ça marche](/docs/comment-ca-marche/).
- Tu veux le piloter depuis Claude Code ou un autre assistant : [Serveur MCP](/docs/mcp/).
- Tu veux lire ou modifier le code : [Architecture](/docs/architecture/), puis [Contribuer](/docs/contribuer/).

## Trois façons de s'en servir

| | Pour | Modèle d'IA | Étude d'un site |
| --- | --- | --- | --- |
| App de bureau (Mac Apple Silicon, Windows x64) | Le cas général | Abonnement Claude ou ChatGPT, clé API, modèle local, MCP | Oui |
| [Studio web](https://studio.motionstudio.morain.fr) | Essayer sans installer | Clé API ou modèle local | Non : brief et images |
| Ligne de commande et MCP | Automatiser, scripter | Abonnement Claude ou ChatGPT, clé API, modèle local | Oui |

Les trois partagent le même moteur et le même format de film. Un projet exporté du studio reste un dossier de fichiers lisibles.

## Ce que cette doc suppose

Rien pour l'app et le studio web. Pour la ligne de commande, il faut savoir ouvrir un terminal et poser une variable d'environnement. Pour les [scènes libres](/docs/scenes-libres/) écrites à la main, un peu de React.
