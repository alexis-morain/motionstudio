---
titre: Scene types
description: All sixteen scene types, their fields, minimum durations and maximum text lengths.
---

<div class="vignettes">
<figure><img src="/medias/docs/ouverture.jpg" width="640" height="360" loading="lazy" alt="Scene of type ouverture" /><figcaption><code>ouverture</code></figcaption></figure>
<figure><img src="/medias/docs/accroche.jpg" width="640" height="360" loading="lazy" alt="Scene of type accroche" /><figcaption><code>accroche</code></figcaption></figure>
<figure><img src="/medias/docs/site.jpg" width="640" height="360" loading="lazy" alt="Scene of type site" /><figcaption><code>site</code></figcaption></figure>
<figure><img src="/medias/docs/mobile.jpg" width="640" height="360" loading="lazy" alt="Scene of type mobile" /><figcaption><code>mobile</code></figcaption></figure>
<figure><img src="/medias/docs/appareils.jpg" width="640" height="360" loading="lazy" alt="Scene of type appareils" /><figcaption><code>appareils</code></figcaption></figure>
<figure><img src="/medias/docs/sections.jpg" width="640" height="360" loading="lazy" alt="Scene of type sections" /><figcaption><code>sections</code></figcaption></figure>
<figure><img src="/medias/docs/points.jpg" width="640" height="360" loading="lazy" alt="Scene of type points" /><figcaption><code>points</code></figcaption></figure>
<figure><img src="/medias/docs/etapes.jpg" width="640" height="360" loading="lazy" alt="Scene of type etapes" /><figcaption><code>etapes</code></figcaption></figure>
<figure><img src="/medias/docs/chiffre.jpg" width="640" height="360" loading="lazy" alt="Scene of type chiffre" /><figcaption><code>chiffre</code></figcaption></figure>
<figure><img src="/medias/docs/graphique.jpg" width="640" height="360" loading="lazy" alt="Scene of type graphique" /><figcaption><code>graphique</code></figcaption></figure>
<figure><img src="/medias/docs/citation.jpg" width="640" height="360" loading="lazy" alt="Scene of type citation" /><figcaption><code>citation</code></figcaption></figure>
<figure><img src="/medias/docs/image.jpg" width="640" height="360" loading="lazy" alt="Scene of type image" /><figcaption><code>image</code></figcaption></figure>
<figure><img src="/medias/docs/video.jpg" width="640" height="360" loading="lazy" alt="Scene of type video" /><figcaption><code>video</code></figcaption></figure>
<figure><img src="/medias/docs/libre.jpg" width="640" height="360" loading="lazy" alt="Scene of type libre" /><figcaption><code>libre</code></figcaption></figure>
<figure><img src="/medias/docs/fin.jpg" width="640" height="360" loading="lazy" alt="Scene of type fin" /><figcaption><code>fin</code></figcaption></figure>
</div>

`facecam` is missing from the pictures because it shows a real person.

Type and field names are in French, like the rest of the code. The tables below say what each one does.

## Templates and their fields

The number in brackets is the maximum length in characters. Fields shared by every scene are further down.

| Type | Minimum | Fields | What you see |
| --- | --- | --- | --- |
| `ouverture` | 1.5 s | `nom` (40) | The logo or brand name settles in. |
| `accroche` | 1.5 s | `lignes` (1 or 2, 80 each), `motCle` | The hook: one large sentence, one highlighted word. |
| `site` | 3 s | `titre` (70), `capture`, `defilement` (0 to 0.85), `etiquettes` (up to 3, 30) | The page scrolls inside a browser window. |
| `mobile` | 3 s | `titre` (70), `capture`, `etiquettes` (up to 2, 30) | The page on a phone. |
| `appareils` | 3 s | `titre` (70), `desktop`, `mobile` | Computer and phone together, flat or in 3D. |
| `sections` | 3 s | `titre` (60), `cartes` (2 to 4: `image`, `legende` 40) | Pieces of the page as cards. |
| `points` | 3 s | `points` (1 to 3: `titre` 40, `detail` 90) | Arguments, one after the other. |
| `etapes` | 3 s | `titre` (60), `etapes` (2 to 5: `titre` 30, `detail` 70, `icone`) | A path, with one icon per step. |
| `chiffre` | 2 s | `valeur` (12), `legende` (60) | A number counting up to its value. |
| `graphique` | 3 s | `titre` (60), `forme`, `series` (2 to 6: `etiquette` 24, `valeur`), `unite` (6) | Bars, line, ring or counters. |
| `citation` | 2.5 s | `texte` (220), `auteur` (60) | A customer's words, untouched. |
| `image` | 2 s | `image`, `titre` (70), `legende` (90) | Your own photo, with a slow move. |
| `video` | 3 s | `titre` (70), `fichier`, `debut`, `zoom` (1 to 1.8), `zoomAuto` | A screen recording that zooms on clicks. |
| `libre` | 2.5 s | `intention` (10 to 600), `props`, `repli` | A scene written in code. See [Free scenes](/en/docs/free-scenes/). |
| `fin` | 2.5 s | `marque` (40), `phrase` (70), `cta` (60) | Brand, one sentence, call to action. Required last. |
| `facecam` | 1.5 s | `fichier`, `mots`, `reperes`, `insert` | An edited talking-head take. Written by `ms facecam`, up to 180 s. |

## Shared fields

| Field | Role |
| --- | --- |
| `duree` | Duration in seconds, up to 20 except for `facecam` |
| `transition` | How the scene comes in, see [The storyboard](/en/docs/storyboard/#transitions) |
| `voix` | `{ "texte": "…" }`, the spoken sentence, up to 400 characters |
| `sfx` | Sound effects, see [Voice, subtitles and music](/en/docs/sound/#sound-effects) |
| `fond` | Background, `normal` or `fort` (strong), on `ouverture`, `accroche`, `citation`, `points`, `chiffre` and `fin` |

## Picking a chart

| `forme` | For | Limit |
| --- | --- | --- |
| `barres` (bars) | Comparing | |
| `courbe` (line) | Change over time | |
| `anneau` (ring) | Parts of a whole | Positive values |
| `compteurs` (counters) | Two or three key figures | Three series at most |

```json
{
  "type": "graphique", "duree": 5, "titre": "The catalogue",
  "forme": "barres", "unite": "",
  "series": [{ "etiquette": "Tools", "valeur": 120 }, { "etiquette": "Categories", "valeur": 18 }]
}
```

Values are checked like everything else: they have to come from the page or the brief.

## Icons

`icone` takes one of these names: recherche (search), maison (home), utilisateur (user), equipe (team), reglages (settings), cloche (bell), calendrier (calendar), horloge (clock), message, mail, coeur (heart), etoile (star), coche (check), croix (cross), plus, fleche (arrow), graphique (chart), courbe (line), dossier (folder), fichier (file), panier (cart), cadenas (lock), eclair (bolt), globe, lieu (place), lien (link), telechargement (download), lecture (play), telephone (phone), ia (AI).

The exact reference is the schema, [`src/film/schema.ts`](https://github.com/alexis-morain/motionstudio/blob/main/src/film/schema.ts).
