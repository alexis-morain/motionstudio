# Image du conteneur « film de référence par lien » (lot W8, décision W-6) : yt-dlp et ffmpeg derrière un petit serveur
# HTTP (serveur.py). Lancée par le Worker (Cloudflare Containers, instance basic) ; plateforme linux/amd64.
# Versions épinglées : une mise à jour de yt-dlp se fait ici, à la main, après un essai sur les liens de
# service/scripts/essai-reference.ts (les plateformes changent souvent : un yt-dlp trop vieux échoue sur YouTube).
FROM python:3.13.1-slim-bookworm

ENV DEBIAN_FRONTEND=noninteractive PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1
# ffmpeg (assemblage vidéo + audio, sonde de durée) et nodejs (calcul des défis de YouTube par yt-dlp).
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg nodejs ca-certificates \
 && rm -rf /var/lib/apt/lists/*
# yt-dlp[default,curl-cffi] : yt-dlp, yt-dlp-ejs (défis YouTube), et curl-cffi (imite un vrai navigateur, que Vimeo exige).
RUN pip install "yt-dlp[default,curl-cffi]==2026.12.12"

RUN useradd --create-home --uid 10001 ms
USER ms
WORKDIR /home/ms
COPY --chown=ms:ms serveur.py /home/ms/serveur.py

EXPOSE 8080
CMD ["python", "/home/ms/serveur.py"]
