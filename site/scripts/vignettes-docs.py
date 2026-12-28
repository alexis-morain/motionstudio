#!/usr/bin/env python3
"""Une image par type de scène, pour la page « Types de scènes » de la documentation (public/medias/docs/).
Tirées de films déjà rendus (films/, hors git) : python3 site/scripts/vignettes-docs.py, depuis la racine du dépôt."""
import json, os, subprocess
CHOIX = {
    "ouverture": "ex-lancement-motionstudio", "accroche": "ex-lancement-motionstudio", "site": "ex-lancement-motionstudio",
    "appareils": "ex-lancement-motionstudio", "etapes": "ex-explainer-saasradar", "points": "ex-explainer-saasradar",
    "sections": "ex-explainer-saasradar", "graphique": "ex-explainer-saasradar", "chiffre": "ex-entreprise-morain",
    "mobile": "ref-phase3", "video": "ref-phase4", "image": "ref-phase5",
    "libre": "ref-phase1", "fin": "ex-lancement-motionstudio",
}
# La citation vient de la galerie (marque et cliente inventées), exportée seule en 16:9 ; jamais un vrai client :
# ms copier films/ex-temoignage-atelier films/doc-citation --format 16:9 && ms exporter films/doc-citation --scene 2
SORTIE = "site/public/medias/docs"
os.makedirs(SORTIE, exist_ok=True)
for type_, film in CHOIX.items():
    debut = 0.0
    for s in json.load(open(f"films/{film}/storyboard.json"))["scenes"]:
        if s["type"] == type_:
            t = debut + s["duree"] * 0.7
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", f"{t:.2f}", "-i", f"films/{film}/film.mp4", "-frames:v", "1",
                            "-vf", "scale=640:-2", "-q:v", "4", f"{SORTIE}/{type_}.jpg"], check=True)
            break
        debut += s["duree"] - 10 / 30
    else:
        raise SystemExit(f"{type_} absent de {film}")
subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", "6.6", "-i", "films/doc-citation/exports/scene-2.mp4", "-frames:v", "1",
                "-vf", "scale=640:-2", "-q:v", "4", f"{SORTIE}/citation.jpg"], check=True)
