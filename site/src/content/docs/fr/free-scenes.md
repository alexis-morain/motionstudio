---
titre: Les scènes libres
court: Scènes libres
description: Quand aucun gabarit ne convient, le modèle écrit le code de la scène. Comment il est encadré, relu et isolé.
---

<img src="/medias/docs/libre.jpg" width="640" height="360" alt="Une scène libre : une interface animée, écrite en code par le modèle" />

Quinze types de scènes sont des gabarits. Le seizième, `libre`, est une page blanche : tu décris ce qu'on doit voir et le modèle écrit un composant React animé, avec une boîte à outils nommée [ms-kit](/docs/ms-kit/).

## En demander une

```bash
bun scripts/ms.ts libre films/exemple 3 "Un tableau kanban à trois colonnes. La carte « Devis Martin » glisse de À faire à Signé." --inserer
```

Sans `--inserer`, la scène 3 est remplacée. Dans le studio, ajoute une scène libre, écris l'intention, puis « Écrire la scène ». Compte une à trois minutes.

Une bonne intention dit ce qui bouge et donne les textes exacts. « Quelque chose de dynamique sur la productivité » échouera, ou pire, réussira.

## La boucle d'écriture

1. Le modèle écrit le code et les textes de la scène, séparément.
2. Le compilateur refuse tout import ou mot hors de la liste.
3. La scène tourne dans le bac à sable et sa mise en page est mesurée.
4. Si le modèle lit les images, il relit trois images de la scène et note les défauts.
5. En cas de refus, il recommence avec la raison.

Il a quatre essais : deux avec le modèle standard, deux avec le modèle fort. À partir du troisième, il peut simplifier l'intention, et le journal dit ce qu'il a retiré. Après quatre échecs, un gabarit prend la place si le storyboard en avait prévu un.

La scène est vérifiée dans le format du film. `--tous-formats` la vérifie dans les quatre.

## Le bac à sable

Ce code est écrit par une machine à partir d'une page web que tu ne contrôles pas forcément. Une page peut contenir des instructions cachées à destination du modèle. MotionStudio traite donc chaque scène libre comme du code hostile.

- Imports permis : `react`, `remotion`, `ms-kit`. Rien d'autre.
- Mots refusés partout, même dans une chaîne : `fetch`, `window`, `document`, `eval`, `process`, `constructor` et leurs voisins. La liste complète est dans [ms-kit](/docs/ms-kit/#ce-qui-est-refusé).
- Politique de sécurité de la page : `unsafe-eval` ne sert qu'à compiler, il est retiré avant que la scène s'exécute.
- Navigateur de rendu derrière une garde, qui refuse toute requête hors du port du rendu.
- Soixante secondes par image au plus : une boucle infinie est tuée.
- Dans le studio, l'aperçu vit dans un cadre isolé.

Si une de ces protections ne peut pas se mettre en place, la scène n'est pas exécutée. Une faille se signale en privé, l'adresse est dans [Contribuer](/docs/contribuer/#signaler-une-faille).

## Réemployer une scène

Une scène réussie peut entrer dans ta bibliothèque. Ses textes deviennent des emplacements à remplir, et le storyboard d'un autre film peut s'en servir sans écrire une ligne de code.

```bash
bun scripts/ms.ts bibliotheque ajouter films/exemple 3 --nom kanban
bun scripts/ms.ts bibliotheque valider kanban
```

La validation est à toi. Tant qu'elle n'est pas faite, le modèle ne voit pas la scène.

## L'écrire toi-même

Le code est un fichier ordinaire dans `libres/`. Modifie-le, l'aperçu du studio suit. Les règles du bac à sable valent aussi pour toi.
