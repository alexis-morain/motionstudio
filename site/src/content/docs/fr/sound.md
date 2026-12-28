---
titre: Voix, sous-titres et musique
description: Trois sortes de voix off, des sous-titres calés au mot, des bruitages, de la musique, et un mixage au niveau des réseaux.
---

Un film sans son marche très bien sur un réseau où tout le monde regarde en muet. Rien n'est activé d'office, sauf la voix du modèle de film « explainer ».

## La voix off

| Voix | Où | Coût | Qualité |
| --- | --- | --- | --- |
| Voix du Mac | App et ligne de commande sur Mac | gratuit | Correcte. Les voix « premium » à télécharger dans macOS sont nettement meilleures |
| Voix gratuite (Piper) | App et studio web | gratuit, calculée sur ta machine | Correcte, en français et en anglais |
| ElevenLabs | App et ligne de commande, avec ta clé | ton compte ElevenLabs | La meilleure |

```bash
bun scripts/ms.ts film https://exemple.fr films/exemple --modele explainer --voix mac:Thomas
bun scripts/ms.ts voix films/exemple --voix elevenlabs:<id>
```

Depuis les sources, la clé ElevenLabs se lit dans `ELEVENLABS_API_KEY`. Chaque phrase est gardée sous l'empreinte de son texte : une phrase inchangée n'est ni resynthétisée ni repayée.

### Quand la voix est trop longue

Le modèle connaît le débit de la voix et reçoit un budget de mots. Si la synthèse dépasse quand même la durée voulue de plus de 10 %, les phrases les plus longues sont raccourcies une fois. `--garder-voix` l'interdit. Si les phrases sont déjà courtes, le moteur propose de retirer une scène, et `--ajuster-scenes` accepte.

### Une prononciation ratée

Les noms de marque passent mal dans toutes les voix. Le lexique `src/voix/prononciation.txt` contient une ligne par mot, sous la forme `mot = lecture`. Il change ce qui est dit, jamais ce qui est écrit dans les sous-titres.

## Les sous-titres

```bash
bun scripts/ms.ts rendre films/exemple --sous-titres
```

Whisper écoute la voix sur ta machine pour savoir quand chaque mot est dit. Le texte affiché reste celui du storyboard, donc sans faute de transcription. Le mot dit est surligné et les lignes évitent de couper après un article.

Deux fichiers sortent avec le film, `film.srt` et `film.vtt`. Le modèle d'écoute pèse 466 Mo et se télécharge au premier usage. Depuis les sources, installe aussi `whisper-cli` (whisper.cpp).

## Les bruitages

`--bruitages` ajoute un souffle aux transitions, un petit son sur les étiquettes et une montée vers la fin. Les sons sont fabriqués avec ffmpeg par le projet : aucun droit à vérifier.

Par scène, `sfx` vaut `"auto"`, `"aucun"` ou une liste datée :

```json
"sfx": [{ "t": 0.8, "nature": "impact" }, { "t": 2.1, "nature": "clic" }]
```

Les natures sont `whoosh`, `impact`, `clic`, `pop` et `montee`.

## La musique

| Nom | Caractère |
| --- | --- |
| `wallpaper` | électro légère, pulsée |
| `inspired` | piano et cordes, montée positive |
| `daily-beetle` | pop guillerette, rythmée |

Les trois sont de Kevin MacLeod, sous licence CC BY 4.0. Le crédit est obligatoire : recopie `CREDITS.txt` dans la description de ta vidéo.

`--musique generee --humeur "…"` compose une musique à la durée du film avec un service payant, sous un plafond de 0,25 $. Il faut avoir branché ce service.

## Le mixage

La musique baisse pendant la voix. Le tout est ramené à −15 LUFS avec un limiteur, un niveau proche de ce que les réseaux attendent. Le niveau mesuré est écrit dans `rendu.json`.
