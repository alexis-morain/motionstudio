# ms-kit : la boîte à outils des scènes libres

Tu écris une scène de film Remotion en TSX. Le film fait 30 images par seconde. La scène est un composant React
exporté par défaut, qui ne lit le temps que par les fonctions du kit (ou `useCurrentFrame` de `remotion`).

## Contrat

```tsx
import { Fond, MotsMontants, Carte, useZone, titre } from "ms-kit";

export default function Scene({ duree, props }: { duree: number; props: { titre: string; items: string[] } }) {
  const z = useZone();
  return (
    <Fond dureeScene={duree}>
      <div style={{ position: "absolute", left: z.left, top: z.top, width: z.largeur }}>
        <MotsMontants texte={props.titre} debut={0.3} style={{ ...titre, fontSize: 72 }} />
      </div>
    </Fond>
  );
}
```

- Imports permis : `react`, `remotion`, `ms-kit`. Rien d'autre : pas de réseau. Ces mots sont refusés partout dans le
  code, même dans une chaîne ou un nom de picto : `window`, `document`, `fetch`, `globalThis`, `process`, `require`,
  `navigator`, `location`, `constructor`, `prototype`, `setTimeout`, `setInterval`, `cookie`, `eval`, `Function`,
  `innerHTML`, `dangerouslySetInnerHTML`, `ownerDocument`. La scène tourne dans un bac à sable sans réseau.
- Tout texte affiché vient de `props` (jamais écrit en dur dans le code) : la scène pourra servir à une autre marque.
- Aucune couleur en dur : prends-les dans `useDA()` (fond, texte, accent) et `useCharte()` (surface, palette…).
- Enveloppe toujours la scène dans `Fond` : fond de la marque, trame et léger travelling.
- Le cadre change selon le format (16:9, 4:5, 1:1, 9:16) : place tout depuis `useZone()` ou `useCadre()`, jamais
  avec des positions pensées pour un seul format. Rien ne doit sortir du cadre ni se chevaucher : un contrôle mesure
  chaque texte et refuse la scène sinon.
- Temps en secondes depuis le début de la scène. Les textes sont posés avant les trois quarts de `duree`.

## Cadre et charte

- `useCadre()` : `{ largeur, hauteur, forme, vertical, marge, utile }`. `forme` vaut `paysage` (1920×1080),
  `portrait` (1080×1350), `carre` (1080×1080) ou `vertical` (1080×1920). `utile` = largeur moins les deux marges.
- `useZone()` : la zone sûre `{ left, top, largeur, hauteur, bas, forme, vertical }`, où poser tout le contenu. Elle
  s'arrête au-dessus des sous-titres quand le film en a (et, en 9:16, hors des 18 % du bas) : sous `bas`, rien
  (ni carte, ni texte, ni bouton). Répartis les éléments dans `z.hauteur`, pas dans `useCadre().hauteur`.
- `gabarit(cadre)` : positions des gabarits du moteur (`titreTop`, `titre`, `demo`, `tel`) si tu veux t'aligner.
- `useDA()` : `{ fond, texte, accent, famille, maquettes, logo }`.
- `useCharte()` : `{ surface, barre, pastilles, anneau, texteSecondaire, opaciteSecondaire, rayonCarte, rayonFenetre,
  rayonBouton, ombreCarte, ombreFenetre, ombreEtiquette, palette }` (palette : 6 couleurs de série, l'accent d'abord).
- `useEncre(fond)` : couleur de texte lisible sur `fond`.
- `useTailleUI()` : taille de texte d'interface par défaut des éléments du kit (34 px en 16:9, 40 px sinon).
- `alpha(hex, a)` : une couleur `#rrggbb` avec transparence (`alpha(da.texte, 0.1)`).
- `titre` et `corps` : styles de texte de base (titre gras serré, corps courant), à étendre (`{ ...titre, fontSize: 80 }`).

## Temps et mouvement

- `useTemps()` : secondes écoulées dans la scène.
- `useProgres(debut, duree, courbe?)` : 0 → 1 entre `debut` et `debut + duree`, `expoOut` par défaut.
- Courbes qui finissent exactement à 1 : `expoOut` (arrivée franche), `cubicOut` (douce), `cubicInOut` (aller-retour).
- `borne(x)` : ramène x entre 0 et 1.
- `ENTREE` : 0,35 s, instant habituel où le premier texte se pose.

## Texte

- `MotsMontants({ texte, debut, motCle?, style })` : les mots montent un à un ; `motCle` est surligné.
- `Lettres({ texte, debut, style })` : lettre à lettre (un nom de marque).
- `MotAMot({ texte, debut, style })` : du gris à l'encre, mot après mot (une citation).
- `SortDuFlou({ debut, children, style })` : un bloc sort du flou.
- `Masque({ debut, children, style })` : révélation de bas en haut derrière un masque.
- `TexteAjuste({ texte, largeur, hauteur, max, min?, lignesMax?, poids?, style })` : la plus grande taille qui tient
  dans la boîte. À préférer dès qu'un texte vient de `props` (sa longueur varie). `style` habille le texte (couleur,
  espacement) ; taille, interligne et graisse restent celles du calcul (graisse : `poids`).
- `tailleAjustee(texte, { largeur, hauteur, max, min?, lignesMax? })` : la même taille, en nombre, pour un style à toi.
- `useFrappe(texte, debut, cps?)` : frappe au clavier, rend `{ texte, fini, caret }`.
- `finFrappe(texte, debut, cps?)` : instant où la frappe se termine, pour enchaîner.

## Éléments d'interface

- `Fond({ dureeScene, children })` : le fond du film (obligatoire, une fois, à la racine de la scène).
- `Fil({ debut, style })` : la barre d'accent, fil graphique du film, à poser au-dessus d'un titre.
- `Carte({ children, debut?, padding?, style })` : carte aux couleurs, rayon et ombre du site.
- `Pastille({ texte, ton?, icone?, debut?, taille?, style })` : tag ou statut, `ton` = `accent`, `plein` ou `neutre`.
- `Etiquette({ texte, debut, style })` : étiquette encre posée sur une image (position absolue par défaut).
- `Avatar({ nom, taille?, image?, style })` : rond avec initiales sur une couleur de la palette.
- `BarreDeRecherche({ texte, debut, largeur, cps?, indication?, icone?, taille?, style })` : saisie tapée lettre à lettre.
- `Tableau({ colonnes, lignes, debut?, surligne?, largeur, taille?, style })` : lignes qui entrent l'une après
  l'autre ; `surligne` = index de la ligne mise en avant.
- `Colonne({ titre, cartes, debut?, largeur, taille?, style })` : colonne de kanban, `cartes` = `[{ titre, etiquette? }]`.
  Plusieurs colonnes côte à côte dans un `display: flex` font un tableau kanban.
- `Bulle({ texte, cote?, debut?, frappe?, largeurMax, taille?, style })` : message de discussion ; `droite` = l'utilisateur
  (accent), `gauche` = la réponse. Empile-les dans une colonne flex.
- `Compteur({ valeur, debut?, duree?, style })` : le nombre compte depuis zéro, `valeur` = le texte final (« 1 200 », « 98 % »).
- `Logo({ hauteur, largeurMax, style })` : le logo de la marque (rien s'il n'y en a pas).
- `Curseur({ trajet, taille? })` : souris qui suit `trajet` = `[{ x, y, t, clic? }]` (px dans le cadre, s) ; un clic
  presse la flèche et lance une onde. Mets le curseur en dernier, au-dessus du reste.
- `clicsDuTrajet(trajet)` : instants des clics (repères de bruitage).
- `Icone({ nom, taille?, couleur?, epaisseur?, style })` : picto au trait, couleur du texte par défaut.
  `ICONES` donne la liste des noms : recherche, maison, utilisateur, equipe, reglages, cloche, calendrier, horloge,
  message, mail, coeur, etoile, coche, croix, plus, fleche, graphique, courbe, dossier, fichier, panier, cadenas,
  eclair, globe, lieu, lien, telechargement, lecture, telephone, ia.

## Appareils

- `Navigateur({ left, top, width, hauteur, entree?, fond?, children })` : fenêtre de navigateur à plat, position
  absolue ; `entree` (0 → 1) la fait glisser en place ; `children` = le contenu de la page.
- `Portable({ largeur, capture, defilement })` et `Telephone({ largeur, capture, defilement })` : appareils dessinés,
  `capture` = image du film (`captures/desktop.png`), `defilement` 0 → 1.
- `inclinaison(mode, entree, derive, sens?)` : style de perspective d'un appareil (`mode` = `useDA().maquettes`).

## Bon usage

- Une idée par scène, lisible en un coup d'œil : un titre court, une démonstration, au plus 3 ou 4 éléments.
- Fais entrer les éléments en décalé (0,1 à 0,3 s d'écart) puis laisse-les respirer ; tout bouge un peu, rien ne saute.
- En `vertical` et `portrait`, empile (titre en haut, démonstration dessous) ; en `paysage`, titre à gauche.
- Tailles de texte : titres 64 à 96 px, textes d'interface 26 à 40 px. Jamais sous 22 px.
- Les noms et textes affichés sont recopiés des textes de la page ou du brief. Ce que les sources ne donnent pas (nom
  d'outil, note chiffrée) ne s'affiche pas : retire l'élément ou dis l'idée par une phrase des sources. Jamais de
  barre grise, de bloc vide ni d'étiquette de remplissage (« Autre outil », « Outil testé »).
- Deux cartes côte à côte en 4:5, 1:1 ou 9:16 n'ont que la moitié de `z.largeur` : titre court, `TexteAjuste`, ou
  empile-les.

## Exemple : carte au-dessus des sous-titres, dans tous les formats

```tsx
import { Fond, Carte, Pastille, TexteAjuste, useZone, useProgres, useDA } from "ms-kit";

export default function Scene({ duree, props }: { duree: number; props: { titre: string; etiquette: string } }) {
  const z = useZone();
  const da = useDA();
  const largeur = Math.min(z.largeur, 900);
  const hauteur = Math.min(z.hauteur, 520);
  const p = useProgres(0.6, 1.2);
  return (
    <Fond dureeScene={duree}>
      <div style={{ position: "absolute", left: z.left + (z.largeur - largeur) / 2, top: z.top + (z.hauteur - hauteur) / 2, width: largeur, height: hauteur }}>
        <Carte debut={0.3} style={{ height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", gap: 32 }}>
          <TexteAjuste texte={props.titre} largeur={largeur - 96} hauteur={160} max={72} lignesMax={2} />
          <div style={{ height: 16, borderRadius: 8, background: da.accent, width: `${p * 100}%` }} />
          <Pastille texte={props.etiquette} debut={1.6} />
        </Carte>
      </div>
    </Fond>
  );
}
```
