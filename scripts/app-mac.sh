#!/bin/zsh
# Construit « MotionStudio.app » dans ~/Applications (et remplace l'ancien « Motion Studio.app ») : un clic lance le studio (s'il ne tourne pas déjà)
# et l'ouvre dans le navigateur. Journal du serveur : ~/Library/Logs/motion-studio.log
set -e
PROJET="${0:A:h:h}"
APP="$HOME/Applications/MotionStudio.app"
ANCIENNE="$HOME/Applications/Motion Studio.app"
BUN="$(command -v bun || echo "$HOME/.bun/bin/bun")"
TRAVAIL="$(mktemp -d)"
mkdir -p "$HOME/Applications"

cat > "$TRAVAIL/lanceur.applescript" <<EOF
on run
  set chemins to "/opt/homebrew/bin:/usr/local/bin:$HOME/.bun/bin:/usr/bin:/bin:/usr/sbin:/sbin"
  do shell script "export PATH=" & chemins & "; cd " & quoted form of "$PROJET" & " && (lsof -nP -iTCP:4317 -sTCP:LISTEN >/dev/null 2>&1 || (nohup $BUN scripts/ms.ts ui --sans-navigateur >> \$HOME/Library/Logs/motion-studio.log 2>&1 &)); for i in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20 21 22 23 24 25 26 27 28 29 30; do curl -s -o /dev/null http://localhost:4317/api/films && break; sleep 0.5; done"
  try
    do shell script "curl -s -o /dev/null http://localhost:4317/api/films"
    open location "http://localhost:4317"
  on error
    display dialog "Le studio ne répond pas encore." & return & return & "Au premier lancement, macOS demande l'accès au dossier Documents pour « MotionStudio » : clique sur Autoriser, puis rouvre l'app." & return & return & "Journal : ~/Library/Logs/motion-studio.log" buttons {"OK"} default button "OK" with title "MotionStudio"
  end try
end run
EOF

rm -rf "$APP"
[ -d "$ANCIENNE" ] && rm -rf "$ANCIENNE"
osacompile -o "$APP" "$TRAVAIL/lanceur.applescript"

# Icône : la barre d'accent orange sur l'encre, comme la marque du studio.
ffmpeg -v error -y -f lavfi -i "color=c=0x1c1410:s=1024x1024" \
  -vf "drawbox=x=232:y=452:w=560:h=120:color=0xff5b2e:t=fill" -frames:v 1 "$TRAVAIL/icone.png"
mkdir -p "$TRAVAIL/icone.iconset"
for t in 16 32 128 256 512; do
  sips -z $t $t "$TRAVAIL/icone.png" --out "$TRAVAIL/icone.iconset/icon_${t}x${t}.png" >/dev/null
  sips -z $((t*2)) $((t*2)) "$TRAVAIL/icone.png" --out "$TRAVAIL/icone.iconset/icon_${t}x${t}@2x.png" >/dev/null
done
iconutil -c icns "$TRAVAIL/icone.iconset" -o "$APP/Contents/Resources/applet.icns"
touch "$APP"
rm -rf "$TRAVAIL"
# Installer, c'est aussi charger le nouveau code : un studio déjà lancé garde l'ancien jusqu'à son arrêt.
PID=$(lsof -nP -t -iTCP:4317 -sTCP:LISTEN 2>/dev/null || true)
if [ -n "$PID" ]; then kill $PID && echo "Studio arrêté (pid $PID) : le prochain lancement prend le nouveau code"; fi
echo "Application : $APP"
