---
titre: Les contrôles
court: Contrôles
description: Ce que le moteur refuse, comment il mesure la mise en page, et ce qu'il laisse volontairement passer.
---

Un modèle d'IA se trompe avec aplomb. MotionStudio part de là : aucune réponse n'est rendue sans être vérifiée par du code. Un refus renvoie la raison au modèle, qui corrige. Le storyboard a droit à trois essais.

## Les faits

| Contrôle | Règle |
| --- | --- |
| Chiffres | Chaque nombre affiché existe dans la page étudiée, le brief ou l'article. « 2 000 » et « 2000 » sont le même nombre, « 1,4 » et « 14 » non |
| Citations | Le texte se retrouve mot pour mot dans la source |
| Noms sur une capture | Un nom propre posé sur une capture du site doit figurer sur ce site |
| Mots interdits | Les superlatifs de brochure sont refusés, dans les textes et dans la voix |

Le contrôle des chiffres vérifie qu'un nombre existe, pas qu'il est bien employé. Si ta page dit « 120 chantiers » et que le film dit « 120 clients », le nombre passe. Relis les chiffres : c'est la partie de la relecture que rien ne remplace.

## La lecture

Chaque texte reste affiché une demi-seconde plus trois dixièmes par mot. Les scènes trop courtes sont allongées sans redemander au modèle.

## La mise en page

Le moteur ouvre chaque scène dans un navigateur, se place aux trois quarts de sa durée et mesure chaque bloc de texte. À cet instant, tout doit être en place.

| Défaut | Sens |
| --- | --- |
| `hors-cadre` | Un texte sort de l'image |
| `coupe` | Un conteneur en cache une partie |
| `chevauchement` | Deux textes se recouvrent de plus de 15 % |
| `mot-coupe` | Un mot passe à la ligne en son milieu |
| `sous-titres` | La pastille des sous-titres tombe sur du contenu |
| `zone-masquee` | En 9:16, l'interface de TikTok, Reels ou Shorts couvre le texte |

Les cinq premiers bloquent un storyboard. `zone-masquee` est un avis, parce que ces zones changent d'une application à l'autre.

Au rendu, un défaut devient un avertissement. Tu as peut-être modifié la scène exprès, et le moteur ne te retient pas. Les défauts sont listés dans `rendu.json`.

```bash
bun scripts/ms.ts lint films/exemple --format 9:16
```

Lance cette commande avant de changer de format. Un titre à l'aise en 16:9 peut manquer de place en 9:16.

## Les scènes libres

Leur code passe des contrôles en plus : compilation, liste fermée d'imports, exécution isolée, mesure de mise en page, puis relecture d'une image par le modèle s'il sait les lire. Seuls les défauts bloquants refusent la scène. Le détail est dans [Scènes libres](/docs/scenes-libres/).

## Ce qui n'est pas contrôlé

- Le sens d'un chiffre, comme on l'a vu.
- La qualité de l'idée. Un film exact peut être plat.
- Ce que tu écris toi-même dans le studio. Tu es libre d'y mettre un chiffre absent du site, sous ta responsabilité.
- Les droits sur les images que tu apportes.

## Débrancher la mise en page

`MS_LINT=0` éteint le contrôle bloquant de mise en page pendant l'écriture du storyboard. C'est utile pour savoir si un échec vient de lui. Les contrôles de faits restent actifs.
