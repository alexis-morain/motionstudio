---
titre: Ligne de commande
description: Toutes les commandes de ms, rangées par usage, avec leurs options.
---

Les commandes se lancent depuis la racine du dépôt avec `bun scripts/ms.ts <commande>`. Un alias évite de le retaper :

```bash
alias ms="bun scripts/ms.ts"
ms aide
```

`ms aide` fait foi : cette page suit la version 0.3.4. Les scènes se numérotent à partir de 1.

## Faire un film

| Commande | Effet |
| --- | --- |
| `ms film <url> <dossier>` | Étude puis storyboard |
| `ms film --sans-site <dossier> --brief "…"` | Film depuis un brief, images dans `<dossier>/images/` |
| `ms film --marque <slug> <dossier> --brief "…"` | Film depuis un kit de marque |
| `ms etudier <url> <dossier>` | L'étude seule |
| `ms storyboard <dossier> [--brief "…"]` | Le storyboard seul, sur une étude existante |
| `ms rendre <dossier>` | Le rendu |
| `ms lot <fichier> <dossier-racine>` | Une série, une ligne « url ; nom ; brief » par film |

### Options de `film`

| Option | Valeurs |
| --- | --- |
| `--brief` | L'angle, le public, l'appel à l'action |
| `--modele` | `lancement`, `explainer`, `entreprise`, `social`, `temoignage`, `annonce` |
| `--duree` | 15 à 120, ou `auto` |
| `--format` | `16:9`, `4:5`, `1:1`, `9:16` |
| `--voix` | `mac:<nom>` ou `elevenlabs:<id>` |
| `--maquettes` | `3d` |
| `--histoire`, `--rythme`, `--look`, `--fin` | Précisions libres sur chaque point |
| `--exemple <url>` | Seconde page à étudier |
| `--article <fichier>` | Avec `--sans-site` : un `.txt` ou un `.md` |
| `--auto` | Enchaîne le rendu sans attendre ta relecture |

### Options de `rendre`

| Option | Valeurs |
| --- | --- |
| `--musique` | Un nom du catalogue, ou `generee` avec `--humeur "…"` |
| `--format` | Un des quatre formats |
| `--tous-formats` | Les quatre à la suite, dans `exports/` |
| `--qualite` | `720p`, `1080p`, `4k` |
| `--sous-titres`, `--bruitages` | |
| `--moteur` | `serveur` ou `web`, avec `--navigateur chrome` ou `safari` |

## Retoucher

| Commande | Effet |
| --- | --- |
| `ms demande <dossier> <n> "…"` | Change la scène n |
| `ms annuler <dossier>` | Défait la dernière demande |
| `ms libre <dossier> <n> "…" [--inserer] [--tous-formats]` | Écrit une scène libre |
| `ms variantes <dossier> [n]` | Trois accroches à comparer |
| `ms directions <dossier>` | Trois directions visuelles |
| `ms voix <dossier> [--voix …] [--garder-voix] [--ajuster-scenes]` | Synthétise la voix off |
| `ms doubler <dossier> <langue> [--voix …]` | Copie traduite |
| `ms copier <film> <copie> [--format …]` | Copie sans rendus |
| `ms revenir <dossier> <n>` | Reprend le storyboard du rendu n |
| `ms lint <dossier> [--format …]` | Contrôle la mise en page |

## Apporter de la matière

| Commande | Effet |
| --- | --- |
| `ms visite <url> <dossier> [--secondes 12]` | Filme la page qui défile |
| `ms ecran <dossier> [--secondes 15]` | Enregistre l'écran |
| `ms facecam <dossier> <prise> [--insert <image>]` | Monte une prise face caméra |
| `ms reference <dossier> <fichier ou lien>` | Analyse un film à suivre |
| `ms generer <dossier> <n> image` ou `plan` | Trois candidats générés |
| `ms choisir <dossier> <n> <chemin>` | Retient un candidat |
| `ms marque liste`, `enregistrer`, `fait`, `images` | Kits de marque |
| `ms bibliotheque liste`, `ajouter`, `valider` | Scènes réemployables |

## Exporter

| Commande | Effet |
| --- | --- |
| `ms exporter <dossier> --scene <n> [--webm]` | Une scène seule |
| `ms exporter <dossier> --sous-titres` | Les sous-titres en calque |
| `ms pack <dossier>` | GIF, images, texte du post |
| `ms partager <dossier> [--titre "…"] [--dossier]` | Lien de partage, par un service que tu héberges |

## Installer et vérifier

| Commande | Effet |
| --- | --- |
| `ms verifier` | État de l'installation, code de sortie 1 si un point bloque |
| `ms installer chrome`, `whisper` ou `claude` | Télécharge un composant |
| `ms modeles` | Fournisseurs, clés, modèles |
| `ms modeles tester` | Un appel d'essai |
| `ms connecter chatgpt`, `ms deconnecter chatgpt` | Session ChatGPT |
| `ms musiques` | Le catalogue |
| `ms ui [--port 4317] [--sans-navigateur]` | Le studio local |
| `ms web [--port 4320]` | Le studio web en local |

## Dans un script

`--auto` enchaîne tout :

```bash
ms film https://exemple.fr films/exemple --duree 20 --auto
```

Regarde quand même le film avant de le publier. `ms lot` traite les films un par un et écrit un `rapport.csv`.
