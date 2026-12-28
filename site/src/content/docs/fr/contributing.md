---
titre: Contribuer
description: Installer le projet, lancer les tests, proposer un changement, signaler un problème ou une faille.
---

Une personne maintient MotionStudio sur son temps libre. Les réponses peuvent prendre quelques jours, et un ticket précis avance plus vite qu'une grosse demande de fusion.

## Sans écrire de code

- Dis ce que donne un modèle qui n'est pas Claude. Personne ne l'a mesuré.
- Essaie l'app sur un vrai PC Windows, ou la ligne de commande sous Linux.
- Signale une phrase de cette doc qui t'a perdu.
- Montre un film raté, avec son `storyboard.json`. C'est ainsi que naissent les contrôles.

Tout passe par les [tickets](https://github.com/alexis-morain/motionstudio/issues), en français ou en anglais.

## Installer

Il faut Bun 1.3 ou plus récent, `ffmpeg` et `ffprobe`.

```bash
git clone https://github.com/alexis-morain/motionstudio && cd motionstudio
bun install
bun scripts/bruitages.ts
bun scripts/musiques.ts
bun scripts/ms.ts ui
```

## Tester

```bash
bun test tests/typographie.test.ts    # un fichier, quelques secondes
bun scripts/tests.ts --liste          # les tranches
bun scripts/tests.ts --de 1 --a 5     # quelques tranches
bun run test                          # tout, plus de 10 minutes
```

Ne lance pas `bun test tests` : les rendus se marchent dessus dans un seul processus.

## Proposer un changement

Pour plus que quelques lignes, ouvre un ticket d'abord. Ensuite :

- un test qui échoue sans ton changement et passe avec ;
- pas de dépendance ajoutée sans raison écrite ;
- un gabarit nouveau ou modifié passe `ms lint` dans les quatre formats ;
- un texte d'interface existe en français et en anglais.

Le code, les commentaires et les messages de commit sont en français. Si tu ne le parles pas, écris en anglais, ce n'est pas un motif de refus.

Ta contribution est publiée sous la licence du projet, avec ses permissions pour Remotion et le Claude Agent SDK. Voir [Licences](/docs/licences/).

## Ce qui sera refusé

- Un contrôle rendu facultatif parce qu'un modèle n'y arrive pas.
- Une règle du bac à sable assouplie pour une scène.
- Une fonction réservée à qui paie, un compte obligatoire, un traceur.

## Améliorer la doc

Chaque page est un fichier Markdown, dans `site/src/content/docs/fr/` et `site/src/content/docs/en/`. Le lien en bas de page y mène. Si tu ne modifies qu'une langue, dis-le, l'autre sera alignée.

## Signaler une faille

Le bac à sable, les téléchargements et les clés API sont les endroits sensibles. Écris à alexis@morain.fr, pas dans un ticket public.
