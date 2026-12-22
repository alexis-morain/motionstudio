"""Serveur du conteneur « film de référence par lien » (lot W8).

  GET  /health         200 « ok » quand le serveur écoute
  POST /telecharger    {"url": "https://…"}
       200  la vidéo (MP4, 720p au plus, 3 min au plus), en-têtes x-duree (secondes) ; le corps est le fichier
       422  {"echec": {"sortie": "<fin de la sortie de yt-dlp>", "code": <code de sortie>, "delai": <bool>}}
            le Worker classe l'échec (service/src/reference.ts) : bloqué, privé, trop long, introuvable, autre
       400  requête illisible ; 429 un téléchargement est déjà en cours dans ce conteneur

Un seul téléchargement à la fois, dossier de travail supprimé après l'envoi, aucun cookie de compte, aucun fichier gardé.
"""
import json
import os
import shutil
import subprocess
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

DUREE_MAX_S = int(os.environ.get("DUREE_MAX_S", "180"))
TAILLE_MAX = os.environ.get("TAILLE_MAX", "150M")
DELAI_S = int(os.environ.get("DELAI_S", "170"))
OCCUPE = threading.Lock()


def arguments(url: str, sortie: str) -> list[str]:
    return [
        "yt-dlp", "--ignore-config", "--no-playlist", "--no-progress", "--no-warnings", "--no-cache-dir", "--no-exec",
        "--max-downloads", "1", "--socket-timeout", "20", "--retries", "2", "--js-runtimes", "node",
        # 720p au plus, de préférence en H.264/AAC (lisible partout sans conversion), sinon ce qui existe.
        "-f", "bv*[height<=720][vcodec^=avc1]+ba[ext=m4a]/b[height<=720][ext=mp4]/bv*[height<=720]+ba/b[height<=720]/b",
        "--merge-output-format", "mp4",
        # Durée inconnue passe (« ? » dans le filtre), la sonde ci-dessous tranche ensuite.
        "--match-filters", f"duration<=?{DUREE_MAX_S}", "--max-filesize", TAILLE_MAX,
        "-o", os.path.join(sortie, "video.%(ext)s"), "--", url,
    ]


def duree(fichier: str) -> float:
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", fichier],
                       capture_output=True, text=True, timeout=30)
    try:
        return float(r.stdout.strip())
    except ValueError:
        return 0.0


class Gestionnaire(BaseHTTPRequestHandler):
    server_version = "ms-reference"

    def log_message(self, fmt, *args):  # journaux sur stderr, sans l'adresse du client
        print("%s %s" % (self.command, self.path), flush=True)

    def json(self, statut: int, corps: dict):
        brut = json.dumps(corps).encode()
        self.send_response(statut)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(brut)))
        self.end_headers()
        self.wfile.write(brut)

    def do_GET(self):
        if self.path == "/health":
            self.json(200, {"ok": True})
        else:
            self.json(404, {"erreur": "route inconnue"})

    def do_POST(self):
        if self.path != "/telecharger":
            return self.json(404, {"erreur": "route inconnue"})
        try:
            n = int(self.headers.get("content-length") or 0)
            if n <= 0 or n > 8192:
                raise ValueError("corps")
            url = json.loads(self.rfile.read(n))["url"]
            adresse = urlparse(url)
            if adresse.scheme not in ("http", "https") or not adresse.hostname:
                raise ValueError("adresse")
        except Exception:
            return self.json(400, {"erreur": "requête illisible : {\"url\": \"https://…\"} attendu"})
        if not OCCUPE.acquire(blocking=False):
            return self.json(429, {"erreur": "un téléchargement est déjà en cours"})
        dossier = tempfile.mkdtemp(prefix="ref-")
        try:
            self.telecharger(url, dossier)
        finally:
            shutil.rmtree(dossier, ignore_errors=True)
            OCCUPE.release()

    def telecharger(self, url: str, dossier: str):
        delai = False
        try:
            r = subprocess.run(arguments(url, dossier), capture_output=True, text=True, timeout=DELAI_S)
            sortie, code = (r.stderr + "\n" + r.stdout).strip(), r.returncode
        except subprocess.TimeoutExpired as e:
            delai, code = True, -1
            sortie = ((e.stderr or b"").decode("utf-8", "replace") if isinstance(e.stderr, bytes) else (e.stderr or "")).strip()
        fichiers = [f for f in os.listdir(dossier) if f.startswith("video.") and not f.endswith((".part", ".ytdl"))]
        if not fichiers or (code not in (0, 101)):
            return self.json(422, {"echec": {"sortie": sortie[-2500:], "code": code, "delai": delai}})
        chemin = os.path.join(dossier, fichiers[0])
        d = duree(chemin)
        if d > DUREE_MAX_S + 5:
            return self.json(422, {"echec": {"sortie": "does not pass filter (duration<=%d) : durée mesurée %.0f s" % (DUREE_MAX_S, d), "code": 0, "delai": False}})
        taille = os.path.getsize(chemin)
        self.send_response(200)
        self.send_header("content-type", "video/mp4")
        self.send_header("content-length", str(taille))
        self.send_header("x-duree", "%.2f" % d)
        self.end_headers()
        with open(chemin, "rb") as f:
            shutil.copyfileobj(f, self.wfile, 1 << 20)


if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", int(os.environ.get("PORT", "8080"))), Gestionnaire).serve_forever()
