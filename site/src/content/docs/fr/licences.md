---
titre: Licences
description: Ce que l'AGPL te permet, pourquoi Remotion change la donne pour une entreprise, et les crédits à citer dans tes vidéos.
---

## Tes films

Ils sont à toi. MotionStudio ne réclame rien sur ce que tu produis et n'ajoute aucun filigrane. Deux éléments demandent un crédit : les musiques du catalogue et la voix gratuite française, toutes sous CC BY 4.0. Le texte exact est dans le `CREDITS.txt` de chaque film.

## MotionStudio

Le code est sous [AGPL-3.0-or-later](https://github.com/alexis-morain/motionstudio/blob/main/LICENSE). Tu peux t'en servir, y compris pour un client, le modifier et le redistribuer. Si tu distribues une version modifiée, ou si tu la proposes à d'autres par le réseau, tu dois leur donner accès à son code source, sous la même licence.

## Remotion n'est pas libre

Le rendu passe par [Remotion](https://www.remotion.dev), dont la licence a ses propres conditions :

| Tu es | Remotion |
| --- | --- |
| Un particulier | gratuit |
| Une organisation à but non lucratif | gratuit |
| Une entreprise de trois personnes au plus | gratuit |
| Une entreprise plus grande | licence payante, à prendre chez Remotion avant usage |

Vérifie les [conditions à jour](https://www.remotion.dev/license) : elles peuvent changer sans que cette page le sache.

C'est la plus grosse entorse du projet au logiciel libre, et elle est assumée. Il n'existe pas d'équivalent libre aussi complet pour rendre des composants React en vidéo.

## Claude Agent SDK et Claude Code

La voie « abonnement Claude » passe par deux programmes d'Anthropic, propriétaires, sous [ses conditions](https://code.claude.com/docs/en/legal-and-compliance). MotionStudio marche sans eux, avec une clé API, un modèle local ou un assistant MCP.

## Pourquoi une permission en plus

L'AGPL interdit en principe de distribuer un programme lié à des composants propriétaires. Le fichier [`NOTICE.md`](https://github.com/alexis-morain/motionstudio/blob/main/NOTICE.md) ajoute une permission, prévue par l'article 7 de la licence, pour Remotion et pour le Claude Agent SDK. Elle ne te donne aucun droit sur ces deux produits.

## Les autres éléments

| Élément | Licence |
| --- | --- |
| Voix française `fr_FR-siwis-medium` | CC BY 4.0, crédit obligatoire |
| Voix anglaise `en_US-john-medium` | domaine public |
| Piper | MIT |
| espeak-ng, dans le phonétiseur de Piper | GPL-3.0 ou plus |
| Musiques de Kevin MacLeod | CC BY 4.0, crédit obligatoire |

La liste complète est dans [`LICENCES-TIERCES.md`](https://github.com/alexis-morain/motionstudio/blob/main/LICENCES-TIERCES.md).

MotionStudio est un projet indépendant, sans lien avec Anthropic, OpenAI ni Remotion.
