---
titre: Types de scènes
description: Les seize types de scènes, leurs champs, leurs durées minimales et leurs longueurs de texte maximales.
---

<div class="vignettes">
<figure><img src="/medias/docs/ouverture.jpg" width="640" height="360" loading="lazy" alt="Scène de type ouverture" /><figcaption><code>ouverture</code></figcaption></figure>
<figure><img src="/medias/docs/accroche.jpg" width="640" height="360" loading="lazy" alt="Scène de type accroche" /><figcaption><code>accroche</code></figcaption></figure>
<figure><img src="/medias/docs/site.jpg" width="640" height="360" loading="lazy" alt="Scène de type site" /><figcaption><code>site</code></figcaption></figure>
<figure><img src="/medias/docs/mobile.jpg" width="640" height="360" loading="lazy" alt="Scène de type mobile" /><figcaption><code>mobile</code></figcaption></figure>
<figure><img src="/medias/docs/appareils.jpg" width="640" height="360" loading="lazy" alt="Scène de type appareils" /><figcaption><code>appareils</code></figcaption></figure>
<figure><img src="/medias/docs/sections.jpg" width="640" height="360" loading="lazy" alt="Scène de type sections" /><figcaption><code>sections</code></figcaption></figure>
<figure><img src="/medias/docs/points.jpg" width="640" height="360" loading="lazy" alt="Scène de type points" /><figcaption><code>points</code></figcaption></figure>
<figure><img src="/medias/docs/etapes.jpg" width="640" height="360" loading="lazy" alt="Scène de type etapes" /><figcaption><code>etapes</code></figcaption></figure>
<figure><img src="/medias/docs/chiffre.jpg" width="640" height="360" loading="lazy" alt="Scène de type chiffre" /><figcaption><code>chiffre</code></figcaption></figure>
<figure><img src="/medias/docs/graphique.jpg" width="640" height="360" loading="lazy" alt="Scène de type graphique" /><figcaption><code>graphique</code></figcaption></figure>
<figure><img src="/medias/docs/citation.jpg" width="640" height="360" loading="lazy" alt="Scène de type citation" /><figcaption><code>citation</code></figcaption></figure>
<figure><img src="/medias/docs/image.jpg" width="640" height="360" loading="lazy" alt="Scène de type image" /><figcaption><code>image</code></figcaption></figure>
<figure><img src="/medias/docs/video.jpg" width="640" height="360" loading="lazy" alt="Scène de type video" /><figcaption><code>video</code></figcaption></figure>
<figure><img src="/medias/docs/libre.jpg" width="640" height="360" loading="lazy" alt="Scène de type libre" /><figcaption><code>libre</code></figcaption></figure>
<figure><img src="/medias/docs/fin.jpg" width="640" height="360" loading="lazy" alt="Scène de type fin" /><figcaption><code>fin</code></figcaption></figure>
</div>

Il manque `facecam` dans les images, parce qu'elle montre une vraie personne.

## Les gabarits et leurs champs

Entre parenthèses, la longueur maximale en caractères. Les champs communs à toutes les scènes sont plus bas.

| Type | Durée minimale | Champs | Ce qu'on voit |
| --- | --- | --- | --- |
| `ouverture` | 1,5 s | `nom` (40) | Le logo ou le nom de la marque se pose. |
| `accroche` | 1,5 s | `lignes` (1 ou 2, 80 chacune), `motCle` | Une phrase en grand, un mot surligné. |
| `site` | 3 s | `titre` (70), `capture`, `defilement` (0 à 0,85), `etiquettes` (3 au plus, 30) | La page défile dans une fenêtre de navigateur. |
| `mobile` | 3 s | `titre` (70), `capture`, `etiquettes` (2 au plus, 30) | La page sur un téléphone. |
| `appareils` | 3 s | `titre` (70), `desktop`, `mobile` | Ordinateur et téléphone ensemble, à plat ou en 3D. |
| `sections` | 3 s | `titre` (60), `cartes` (2 à 4 : `image`, `legende` 40) | Des morceaux de la page en cartes. |
| `points` | 3 s | `points` (1 à 3 : `titre` 40, `detail` 90) | Des arguments, l'un après l'autre. |
| `etapes` | 3 s | `titre` (60), `etapes` (2 à 5 : `titre` 30, `detail` 70, `icone`) | Un parcours, avec un picto par étape. |
| `chiffre` | 2 s | `valeur` (12), `legende` (60) | Un nombre qui compte jusqu'à sa valeur. |
| `graphique` | 3 s | `titre` (60), `forme`, `series` (2 à 6 : `etiquette` 24, `valeur`), `unite` (6) | Barres, courbe, anneau ou compteurs. |
| `citation` | 2,5 s | `texte` (220), `auteur` (60) | Les mots d'un client, tels quels. |
| `image` | 2 s | `image`, `titre` (70), `legende` (90) | Une photo à toi, avec un mouvement lent. |
| `video` | 3 s | `titre` (70), `fichier`, `debut`, `zoom` (1 à 1,8), `zoomAuto` | Un enregistrement d'écran, zoomé sur les clics. |
| `libre` | 2,5 s | `intention` (10 à 600), `props`, `repli` | Une scène écrite en code. Voir [Scènes libres](/docs/scenes-libres/). |
| `fin` | 2,5 s | `marque` (40), `phrase` (70), `cta` (60) | La marque, une phrase, l'appel à l'action. Obligatoire en dernier. |
| `facecam` | 1,5 s | `fichier`, `mots`, `reperes`, `insert` | Une prise face caméra montée. Écrite par `ms facecam`, 180 s au plus |

## Les champs communs

| Champ | Rôle |
| --- | --- |
| `duree` | En secondes, 20 au plus hors `facecam` |
| `transition` | Entrée dans la scène, voir [Le storyboard](/docs/storyboard/#les-transitions) |
| `voix` | `{ "texte": "…" }`, la phrase dite, 400 caractères au plus |
| `sfx` | Bruitages, voir [Voix, sous-titres et musique](/docs/son/#les-bruitages) |
| `fond` | `normal` ou `fort`, sur `ouverture`, `accroche`, `citation`, `points`, `chiffre` et `fin` |

## Choisir la forme d'un graphique

| `forme` | Pour | Limite |
| --- | --- | --- |
| `barres` | Comparer | |
| `courbe` | Une évolution dans le temps | |
| `anneau` | Les parts d'un tout | Valeurs positives |
| `compteurs` | Deux ou trois chiffres clés | Trois séries au plus |

```json
{
  "type": "graphique", "duree": 5, "titre": "Le catalogue",
  "forme": "barres", "unite": "",
  "series": [{ "etiquette": "Outils", "valeur": 120 }, { "etiquette": "Catégories", "valeur": 18 }]
}
```

Les valeurs sont contrôlées comme le reste : elles doivent venir de la page ou du brief.

## Les pictos

`icone` prend un de ces noms : recherche, maison, utilisateur, equipe, reglages, cloche, calendrier, horloge, message, mail, coeur, etoile, coche, croix, plus, fleche, graphique, courbe, dossier, fichier, panier, cadenas, eclair, globe, lieu, lien, telechargement, lecture, telephone, ia.

La référence exacte est le schéma, [`src/film/schema.ts`](https://github.com/alexis-morain/motionstudio/blob/main/src/film/schema.ts).
