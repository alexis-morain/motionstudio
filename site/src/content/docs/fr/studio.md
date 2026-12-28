---
titre: Le studio
description: Le tour de l'éditeur, écran par écran, et ce qui change entre l'app de bureau et la version dans le navigateur.
---

Le studio est la même interface partout : dans l'app, dans le navigateur, ou lancée depuis les sources avec `bun scripts/ms.ts ui`, sur `http://localhost:4317`.

## L'accueil

Tes films, une vignette chacun. Un nouveau film part d'un site, d'un brief, d'un article ou d'un PDF, d'une marque ou d'un de tes modèles. Le guide du premier film t'accompagne jusqu'au MP4 et se relance depuis « Comment ça marche ».

## L'éditeur

L'aperçu occupe le centre. « Planche » le remplace par une image par scène, la bonne vue pour relire d'un coup. La timeline est en bas, avec une piste pour les transitions, la voix, les sous-titres, les bruitages et la musique. Les réglages sont à droite, en cinq onglets.

| Onglet | Tu y règles |
| --- | --- |
| Scène | Textes, transition, fond, bruitages, phrase de voix off, demande de modification |
| Style | Couleurs, logo, appareils à plat ou en 3D, directions visuelles, fonds de temps fort |
| Audio | Voix, sous-titres, bruitages |
| Médias | Images, vidéos, prise face caméra, film de référence |
| Export | Qualité, musique, rendu, quatre formats, scène seule, pack de lancement, versions |

En haut, le format, l'état de la mise en page et la dépense du film. Un clic sur la dépense montre le plafond et permet de le changer.

## La mise en page en direct

La pastille « Mise en page vérifiée » se met à jour quand tu modifies le film. Un défaut y est compté, et la timeline marque la scène en cause. Voir [Contrôles](/docs/controles/).

## App et navigateur : les différences

| | App de bureau | Studio web |
| --- | --- | --- |
| Étudier un site | oui | non |
| Abonnement Claude ou ChatGPT | oui | non |
| Clé API, modèle local | oui | oui |
| Voix du Mac | oui, sur Mac | non |
| Voix gratuite, sous-titres | oui | oui |
| Où sont les films | un dossier de ton disque, au choix | le stockage du navigateur |
| Où sont les clés | Trousseau macOS ou DPAPI Windows | chiffrées dans le navigateur |

Dans le studio web, vider les données du site efface tes films. Exporte le projet en `.zip` avant, depuis l'onglet Export.

## Où l'app range ses fichiers

Sur Mac, `~/Library/Application Support/MotionStudio`. Sous Windows, `%APPDATA%\MotionStudio`. Le dossier des films se change dans les réglages de l'app, par exemple pour le mettre sur un disque externe.

L'interface existe en français et en anglais. La langue du film est indépendante : elle suit celle du site ou du brief.
