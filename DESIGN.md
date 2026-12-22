# Design : Motion Studio (éditeur)

Monde : l'éditeur clair et neutre des outils vidéo connus (Screen Studio, Descript, Canva), exécuté avec retenue.

## Structure

- Accueil : galerie de projets (vignette 16:10, titre, format, date), bouton « Nouveau film » en haut à droite.
- Nouveau film : panneau latéral (pas de modale) : source (site ou sans site), modèle, format, voix off, maquettes, musique.
- Éditeur : barre du haut (retour, nom du projet, format, Exporter) ; au centre l'aperçu sur fond gris ; en bas la
  bande des scènes ; à droite l'inspecteur à onglets (Scène, Marque, Audio).

## Tokens

- Fond de l'application `#f4f4f2`, panneaux `#ffffff`, zone d'aperçu `#e9e9e6`.
- Encre `#17171a`, secondaire `#64646b` (5,6:1 sur blanc), filets `#e2e2de`, filet appuyé `#cfcfca`.
- Accent `#ff5b2e` (action principale, sélection), accent appuyé `#e2471c`, texte sur accent `#17171a`.
- Danger `#c4321c`, succès `#2f6b3c`.
- Police : Figtree (OFL, auto-hébergée), une seule famille, graisses 400, 500, 600, 700. Chiffres tabulaires.
- Échelle : 12, 13, 14 (corps), 16, 20, 28. Interligne 1,45.
- Rayon : 12 px pour panneaux et vignettes, 8 px pour champs et boutons, 999 px pour les commutateurs segmentés.
  Pas d'ombre sauf l'aperçu et les menus flottants (0 8px 24px -8px, faible).
- Mouvement : 150 à 200 ms, ease-out, uniquement pour les changements d'état.

## Composants

Boutons : primaire (accent), secondaire (bordure), discret (texte). Commutateur segmenté pour format et modes.
Icônes : SVG maison, trait 1,5 px, 16 px.
