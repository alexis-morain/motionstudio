---
titre: Données et coûts
description: Ce qui quitte ta machine, vers qui, et combien coûte un film selon le modèle que tu as branché.
---

## Ce qui quitte ta machine

| Destinataire | Ce qu'il reçoit | Quand |
| --- | --- | --- |
| Ton fournisseur de modèle | Les textes et images que le modèle lit : page étudiée, brief, captures | À chaque écriture ou retouche |
| Le site étudié | Une visite ordinaire, depuis ton adresse | Pendant l'étude |
| Remotion | Ton adresse IP et un nom de domaine | À chaque rendu dans une page (app et studio web) |
| Google Fonts | Ton adresse IP et le nom d'une police | Si la charte en demande une |
| ElevenLabs | Le texte de la voix off | Si tu as mis ta clé |

Les appels au modèle partent directement de ta machine. Aucun serveur de MotionStudio ne les voit passer. Avec Ollama ou LM Studio, ils ne quittent pas l'ordinateur.

Le logiciel n'a ni compte ni mesure d'audience. La [page de confidentialité](/confidentialite/) donne la version complète, avec le stockage des clés et l'hébergement du studio web.

## Combien coûte un film

MotionStudio ne facture rien. Tu paies ton modèle. Voici les six films de la galerie, faits avec un abonnement Claude, et ce qu'ils auraient coûté au prix public de l'API :

| Film | Appels au modèle | Équivalent API |
| --- | --- | --- |
| Post social de 18 s, sans retouche | 1 | 0,17 $ |
| Explainer de 50 s avec voix, sans retouche | 1 | 0,20 $ |
| Présentation, une retouche | 2 | 0,28 $ |
| Lancement, deux retouches par le modèle et une à la main | 3 | 0,38 $ |
| Témoignage, une scène libre | 4 | 0,58 $ |
| Annonce, une scène libre, un storyboard refusé | 5 | 0,74 $ |

Une scène libre coûte plus cher que le reste du storyboard. Le rendu, la voix gratuite et les sous-titres ne coûtent que de l'électricité.

## Les plafonds

| Dépense | Plafond par film | Se change avec |
| --- | --- | --- |
| Modèle payé à l'appel | 2 $ | `MS_PLAFOND_FILM`, `plafondModele` dans `projet.json`, en-tête du studio, page Réglages |
| Images et plans générés | 0,50 € | page Réglages |
| Musique générée | 0,25 $ | page Réglages |

Le plafond du modèle est vérifié avant chaque appel : un appel qui pourrait le dépasser n'est pas lancé. `0` enlève un plafond.

> Le plafond a deux trous. Si le prix du modèle est inconnu, il ne compte que ce que le fournisseur annonce, donc parfois rien. Et si `ANTHROPIC_API_KEY` est posée, Claude Code s'en sert hors de sa vue. Une limite de dépense chez ton fournisseur couvre les deux.

Le détail de chaque appel est dans `couts.json`, dans le dossier du film.
