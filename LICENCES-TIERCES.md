# Licences et crédits des éléments tiers

MotionStudio est sous AGPL-3.0-or-later (`LICENSE`, `NOTICE.md`). Ce fichier liste ce qui n'est pas de lui et part avec
lui : il est livré dans les ressources de l'app de bureau. Le moteur de rendu, **Remotion**, et le **Claude Agent SDK**
ont leur propre licence, qui n'est pas libre (`NOTICE.md`). La voix gratuite est **Piper**, qui tourne dans la page ou dans la fenêtre de l'app
(WebAssembly), sans service ni clé.

## Voix

| Voix | Langue | Licence | Crédit à citer |
| --- | --- | --- | --- |
| `fr_FR-siwis-medium` | français | **CC BY 4.0** | Voix off : Piper, voix fr_FR-siwis-medium, d'après la base SIWIS French Speech Synthesis Database (Yamagishi, Honnet, Garner, Lazaridis, University of Edinburgh, 2017, https://doi.org/10.7488/ds/1705), licence CC BY 4.0 |
| `en_US-john-medium` | anglais | domaine public (LibriVox) | aucun |

- Le crédit de siwis est écrit dans le `CREDITS.txt` de chaque film rendu avec la voix gratuite en français (rendu serveur,
  rendu web du moteur, rendu du studio web), à la suite du crédit de la musique. Source du crédit : `src/voix/modeles-piper.json`.
- Texte de la licence CC BY 4.0 : https://creativecommons.org/licenses/by/4.0/legalcode
- Modèles : https://huggingface.co/rhasspy/piper-voices (cartes de modèle `MODEL_CARD`), servis par nos fichiers, jamais
  par un CDN public ; SHA-256 de chaque fichier dans `src/voix/modeles-piper.json`, vérifiés avant tout usage.

## Moteur

| Élément | Rôle | Licence |
| --- | --- | --- |
| Piper (rhasspy/piper) | synthèse (réseau VITS), format des voix | MIT |
| `@diffusionstudio/piper-wasm` 1.0.0 | phonétiseur `piper_phonemize` compilé en WebAssembly | MIT pour son code ; **le binaire embarque espeak-ng (GPL-3.0 ou plus)** et ses données |
| espeak-ng (rhasspy/espeak-ng) | phonétisation du texte | **GPL-3.0 ou plus** |
| piper-phonemize (wide-video/piper-phonemize) | pont entre espeak-ng et Piper | MIT |
| onnxruntime-web | inférence du modèle dans la page | MIT |
| PDF.js (`pdfjs-dist` 6.5.438, Mozilla) | lecture du texte d'un PDF dans la page | Apache-2.0 |
| uiohook-napi 1.5.5 (app Windows seulement) | journal des clics de l'enregistrement d'écran | MIT |

### Claude Agent SDK et Claude Code (non libres)

| Élément | Rôle | Licence | Livré avec MotionStudio |
| --- | --- | --- | --- |
| `@anthropic-ai/claude-agent-sdk` 0.3.357 | lance Claude Code pour la voie « abonnement Claude » | © Anthropic PBC, tous droits réservés, [conditions d'Anthropic](https://code.claude.com/docs/en/legal-and-compliance) | oui, dans l'app de bureau, tel que publié sur npm |
| Claude Code 2.1.357 (`@anthropic-ai/claude-agent-sdk-<plateforme>`) | appelle le modèle avec le compte de l'utilisateur | les mêmes | **non** |

L'app ne contient pas Claude Code. Si aucun `claude` n'est trouvé et que l'utilisateur clique sur « Installer », elle
télécharge l'archive publiée par Anthropic sur npm, contrôle son empreinte SHA-512 (`src/installer.ts`) et garde le
programme sans le modifier. Depuis les sources, c'est `bun install` qui le télécharge, depuis npm aussi. Le studio web et
`service/` ne se servent ni de l'un ni de l'autre.

### espeak-ng (GPL-3.0 ou plus)

Le fichier `piper_phonemize.wasm` (et `piper_phonemize.data`) livré avec la page et avec l'app est un programme issu
d'espeak-ng, sous GPL-3.0 ou plus. MotionStudio l'utilise comme un programme à part : il est appelé par `callMain` avec
du texte en entrée et ses phonèmes en sortie, il n'est pas lié au reste du code. C'est la lecture usuelle de la GPL pour
un agrégat, et elle compte ici : MotionStudio est aussi distribué avec Remotion, qui n'est pas compatible avec la GPL,
et la permission de `NOTICE.md` ne vaut que pour le code de MotionStudio, pas pour espeak-ng. **Ce n'est pas une analyse
juridique.** Ce qu'il faut tenir dans tous les cas, et que ce fichier fait :

- texte de la licence : https://www.gnu.org/licenses/gpl-3.0.txt ;
- sources correspondantes : https://github.com/rhasspy/espeak-ng (code et données d'espeak-ng),
  https://github.com/wide-video/piper-phonemize et la recette de compilation de
  https://github.com/diffusionstudio/piper-wasm (version 1.0.0, Emscripten 3.1.47). Reste à faire : les mettre en miroir
  (sources figées à la version utilisée), pour ne pas dépendre de leur disponibilité.

Toute voie Piper en navigateur a la même contrainte (sherpa-onnx, onnxruntime + espeak-ng) : ce n'est pas propre au choix
de bibliothèque.
