# clics

Journalise le curseur et les clics souris pendant un enregistrement d'écran (macOS), pour le zoom automatique.

```bash
./compiler.sh                         # construit bin/clics (swiftc)
bin/clics --sortie /tmp/clics.jsonl   # Ctrl+C ou SIGTERM pour arrêter ; sans --sortie, stdout
```

Sortie JSON lignes : une ligne `{"ecran":{"largeur":1512,"hauteur":982}}` (points), puis `{"t":1.234,"x":640.0,"y":300.5,"clic":true}`
(`t` en secondes depuis le lancement, `x`/`y` en points, origine en haut à gauche, positions limitées à 30 par seconde).

Permission : Réglages Système > Confidentialité et sécurité > Accessibilité (et Surveillance de l'entrée si besoin) pour l'app
qui lance l'outil. Sans elle, il le dit sur stderr et sort avec le code 3.

À lancer juste avant `screencapture` : le décalage entre les deux se règle avec `decalage` dans `lireClicsEcran`
(`src/zoom/clics-ecran.ts`).
