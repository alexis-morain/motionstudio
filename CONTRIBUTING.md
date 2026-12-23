# Contribuer

Le code, les commentaires et les messages de commit sont en français. Un ticket ou une demande de fusion en anglais est
bienvenu aussi.

## Installer

Il faut [Bun](https://bun.sh) 1.3 ou plus récent, `ffmpeg` et `ffprobe` dans le PATH, et un Mac ou un Windows pour
l'app de bureau. Linux n'est pas testé.

```bash
bun install
bun scripts/bruitages.ts     # fabrique les bruitages (ffmpeg), hors git
bun scripts/musiques.ts      # télécharge les trois musiques CC BY, hors git
bun scripts/ms.ts ui         # studio local sur http://localhost:4317
```

Un modèle d'IA écrit le storyboard : Claude Code installé et connecté (`claude`), un abonnement ChatGPT, une clé API
ou un modèle local. Les réglages sont dans le README (« Brancher ton modèle ») ; `bun scripts/ms.ts modeles tester`
vérifie le branchement.

## Tests

```bash
bun run test                          # toute la suite, un processus par fichier lourd (plus de 10 minutes)
bun scripts/tests.ts --liste          # les tranches
bun scripts/tests.ts --de 1 --a 5     # quelques tranches
bun test tests/typographie.test.ts    # un fichier
```

Ne lance pas `bun test tests` : les rendus se marchent dessus dans un seul processus. Un rendu à la fois.

## Avant une demande de fusion

- Un test qui échoue sans ton changement et passe avec.
- Pas de dépendance ajoutée sans raison écrite dans la description.
- Une scène ou un gabarit nouveau passe le contrôle de mise en page (`bun scripts/ms.ts lint <film>`) dans les
  quatre formats.
- Un texte d'interface existe en français et en anglais (`ui/src/i18n/`, `src/i18n/`).

## Licence des contributions

Le projet est sous AGPL-3.0-or-later, avec une permission additionnelle pour Remotion (`NOTICE.md`). En proposant un
changement, tu acceptes qu'il soit publié sous cette licence et cette permission.

## Sécurité

Une faille (bac à sable des scènes libres, garde des téléchargements, clé API) se signale en privé à
alexis@morain.fr, pas dans un ticket public.
