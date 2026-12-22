#!/bin/zsh
# Extraits des films de référence pour la page, réencodés pour le web (H.264 + VP9, affiche JPEG).
# Lancer depuis la racine du dépôt : zsh site/scripts/medias.sh [exemples]  (« exemples » : seulement les deux films du champ géant)
# Source : films/ (hors git). Aucun rendu Remotion, seulement ffmpeg sur des films déjà rendus.
set -e
cd "${0:A:h}/../.."
sortie=site/public/medias
mkdir -p $sortie

# extrait <film> <nom> <début s> <durée s> <largeur> <hauteur> <son:0|1> <affiche à s>
extrait() {
  local film=$1 nom=$2 debut=$3 duree=$4 l=$5 h=$6 son=$7 affiche=$8
  local src=films/$film/film.mp4
  local vf="scale=${l}:${h}:flags=lanczos,fps=30,format=yuv420p"
  local audio_mp4=(-an) audio_webm=(-an)
  if [[ $son == 1 ]]; then
    audio_mp4=(-c:a aac -b:a 64k -ac 1)
    audio_webm=(-c:a libopus -b:a 48k -ac 1)
  fi
  ffmpeg -v error -y -ss $debut -t $duree -i $src -vf $vf -c:v libx264 -preset slow -crf 26 -profile:v high \
    -movflags +faststart $audio_mp4 $sortie/$nom.mp4
  ffmpeg -v error -y -ss $debut -t $duree -i $src -vf $vf -c:v libvpx-vp9 -crf 36 -b:v 0 -row-mt 1 \
    -deadline good -cpu-used 2 $audio_webm $sortie/$nom.webm
  ffmpeg -v error -y -ss $(( debut + affiche )) -i $src -frames:v 1 -vf "scale=${l}:${h}:flags=lanczos" -q:v 4 \
    $sortie/$nom.jpg
  echo "$nom : $(du -h $sortie/$nom.mp4 | cut -f1) mp4, $(du -h $sortie/$nom.webm | cut -f1) webm"
}

# Films du champ géant (sans son) : Atelier Ferrand (ref-phase2, 24 s) et morain.fr (24 s).
exemples() {
  extrait ref-phase2 exemple-ferrand 0 24.2 960 540 0 5
  extrait morain     exemple-morain  0 24.0 960 540 0 4
}
if [[ ${1:-} == exemples ]]; then exemples; exit 0; fi

# Le film du haut de page, en trois versions du même storyboard (SaaS Radar, ref-phase3).
extrait ref-phase3       film-16x9   0 26   1280 720 0 10.5
extrait ref-phase3-9x16  film-9x16   0 26   540  960 0 10.5
extrait ref-phase3-en    film-en     0 26.6 1280 720 0 10.8

# Démonstrations courtes.
extrait ref-phase1            scene-libre  6.0  4.5 960 540 0 3.2
extrait ref-phase1            graphique    10.6 4.0 960 540 0 3.5
extrait usage-saasradar-voix  voix         11.0 12.5 960 540 1 7.5
extrait ref-phase2            brief        0    11.0 960 540 1 9.0
extrait test-zoom             visite       0.5  9.5 960 540 0 2.5

# Bande des scènes autour du film du haut de page : une image par scène, au milieu de chaque scène.
image() { ffmpeg -v error -y -ss $2 -i films/$1/film.mp4 -frames:v 1 -vf "scale=$3:-2:flags=lanczos" -q:v 6 $sortie/reel-$4.jpg; }
i=0; for t in 1.4 3.7 6.6 10.5 14.8 18.9 23.5; do image ref-phase3 $t 480 fr-$i; i=$((i+1)); done
i=0; for t in 1.6 4.0 6.9 10.8 15.3 19.5 24; do image ref-phase3-en $t 480 en-$i; i=$((i+1)); done

exemples

# Image de partage (Open Graph), 1200 x 630, tirée du film du haut de page.
ffmpeg -v error -y -ss 4.0 -i films/ref-phase3/film.mp4 -frames:v 1 -vf "scale=1200:-2,crop=1200:630:0:(ih-630)/2" -q:v 4 site/public/og.jpg
