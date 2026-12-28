---
titre: Dépannage
description: Les pannes connues, leur cause et la commande qui répare. À lire avant d'ouvrir un ticket.
---

Commence toujours par là, si tu pars des sources :

```bash
bun scripts/ms.ts verifier
```

La commande contrôle Bun, ffmpeg, Chrome, le modèle, les bruitages, les musiques et le disque, et donne la réparation de chaque ✗.

## Le storyboard échoue

### Refusé trois fois

Lis la dernière raison dans le journal. Un chiffre non sourcé veut souvent dire que le film a besoin d'un nombre absent de la page : ajoute-le au brief. Un film trop long pour ses textes veut dire que la durée demandée est trop courte pour ce que tu veux raconter.

### Avec un modèle local, la réponse est coupée ou n'est pas du JSON

Le contexte est trop petit. Relance Ollama avec `OLLAMA_CONTEXT_LENGTH=65536 ollama serve`.

### Le plafond de dépense est atteint

Le film a dépensé son plafond. Regarde `couts.json` pour voir où. Relève-le dans l'en-tête du studio si la dépense te paraît normale.

## L'étude est vide ou fausse

- Le site bloque les robots, ou demande une connexion : pars d'un brief et de tes captures.
- Les couleurs ne sont pas les bonnes : corrige-les dans l'onglet Style. L'accent est deviné d'après les boutons et les liens.
- La police a changé : le fichier du site n'était pas lisible, une police proche ou de repli l'a remplacée.

## Une scène libre ne passe pas

Simplifie l'intention : une idée, trois éléments, les textes exacts. Si le modèle est petit ou local, prends un gabarit. Voir [Brancher un modèle](/docs/brancher-un-modele/#ce-quon-a-mesuré).

## Le rendu

### Il bloque au démarrage

Certaines versions du Chrome de rendu se figent sur certains Mac. Le moteur bascule en principe seul sur un autre. Pour en imposer un, donne son chemin complet dans `MS_CHROME`.

### Il échoue avec une erreur de mémoire ou de disque

Ferme les autres rendus et regarde la place libre. Les caches de rendu peuvent grossir : ce sont les dossiers `remotion-webpack-bundle-*` du dossier temporaire du système, supprimables quand rien ne tourne.

### Le film est plus long que demandé

C'est voulu. Le temps de lecture ou la voix l'emporte, et la fin du rendu dit lequel. Raccourcis des textes.

### Un défaut de mise en page dans un seul format

Raccourcis le texte en cause, ou fais une copie du film pour ce format. Voir [Retoucher](/docs/retoucher/#un-autre-format).

## Dans le studio web

- Le rendu ralentit ou s'arrête : l'onglet est passé en arrière-plan. Garde-le visible.
- Un modèle local ne répond pas : le serveur doit autoriser l'adresse du studio (CORS). L'app de bureau n'a pas cette contrainte.
- Les films ont disparu : les données du site ont été effacées, ou tu es dans un autre navigateur. Il n'y a pas de copie ailleurs.

## Sous Windows

SmartScreen avertit parce que l'installeur n'est pas signé. Prends-le uniquement sur la page des [releases](https://github.com/alexis-morain/motionstudio/releases/latest). L'app n'a pas encore été essayée sur un vrai PC par le projet : si elle marche chez toi, dis-le, et si elle casse, encore plus.

## Ouvrir un ticket

Donne la version, le système, la commande ou l'écran, et la fin du journal. Joins `storyboard.json` si le problème est visuel. Relis ce que tu colles : un journal peut contenir le texte d'un site privé, et une clé n'a rien à faire dans un [ticket public](https://github.com/alexis-morain/motionstudio/issues).
