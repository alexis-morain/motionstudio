// Filigrane du rendu serveur (lot 1.3, retour du checker) : la pastille est rendue seule (composition « filigrane »,
// aucune scène), en PNG transparent à la taille des images, puis incrustée par ffmpeg sur la vidéo finie. Une scène
// libre, son CSS compris, n'existe plus à ce moment-là : elle ne peut ni la cacher ni la recouvrir. Contrôle après
// coup : la zone de la pastille de la vidéo est comparée à l'image attendue, à trois instants ; un écart fait échouer
// le rendu (le film n'est pas livré).
import { existsSync, renameSync } from "node:fs";
import type { DA, Format } from "../film/schema";
import { dimensionsRendues, type Qualite } from "./qualite";
import { imagesDeControle, SEUIL_ECART, tirageSur } from "../film/filigrane-controle";

/** Image de la pastille (PNG transparent de la taille des images rendues), tirée du bundle du film. */
export async function imageFiligrane(serveUrl: string, da: DA, format: Format, qualite: Qualite, sortie: string): Promise<void> {
  const { renderStill, selectComposition } = await import("@remotion/renderer");
  const { ouvrirSessionImages } = await import("./bac-a-sable");
  const { largeur, hauteur } = dimensionsRendues(format, qualite);
  const inputProps = { da, format, largeur, hauteur };
  const session = await ouvrirSessionImages(3);
  try {
    const { navigateur, chromiumOptions } = session;
    const composition = await session.avecPort((port) => selectComposition({ serveUrl, id: "filigrane", inputProps, puppeteerInstance: navigateur, chromiumOptions, port }));
    await session.avecPort((port) => renderStill({ serveUrl, composition, frame: 0, inputProps, output: sortie, imageFormat: "png", puppeteerInstance: navigateur, chromiumOptions, port, onDownload: session.onDownload }));
  } finally {
    await session.fermer();
  }
  if (!existsSync(sortie)) throw new Error("image du filigrane non produite");
}

function executer(cmd: string[]) {
  const r = Bun.spawnSync(cmd, { stdout: "pipe", stderr: "pipe" });
  if (r.exitCode !== 0) throw new Error(`${cmd[0]} : ${r.stderr.toString().slice(-600)}`);
  return r.stdout;
}

/** Incruste l'image sur la vidéo (remplacée sur place). MP4 : H.264 crf 18, plage et couleurs gardées ; WebM : alpha gardé. */
export function incrusterFiligrane(video: string, png: string) {
  const webm = video.endsWith(".webm");
  const temp = video.replace(/(\.\w+)$/, ".filigrane$1");
  const codec = webm ? ["-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p", "-b:v", "0", "-crf", "24"]
    : ["-c:v", "libx264", "-crf", "18", "-pix_fmt", "yuv420p", "-color_range", "tv", "-color_primaries", "bt709", "-color_trc", "iec61966-2-1", "-colorspace", "bt709", "-movflags", "+faststart"];
  executer(["ffmpeg", "-v", "error", "-y", "-i", video, "-i", png, "-filter_complex", "[0:v][1:v]overlay=0:0:format=auto[v]", "-map", "[v]", "-map", "0:a?", ...codec, "-c:a", "copy", temp]);
  renameSync(temp, video);
}

// Pixels RGB d'une image (PNG ou image d'une vidéo à l'instant t), recadrée. Conversion avant le recadrage : sur une
// vidéo yuv420p, ffmpeg arrondit sinon une taille impaire au pair (27 lignes devenaient 26, vu au premier rendu).
function pixels(fichier: string, r: { x: number; y: number; l: number; h: number }, t?: number, format = "rgb24"): Uint8Array {
  return new Uint8Array(executer(["ffmpeg", "-v", "error", ...(t !== undefined ? ["-ss", String(t)] : []), "-i", fichier, "-frames:v", "1",
    "-vf", `format=${format},crop=${r.l}:${r.h}:${r.x}:${r.y}:exact=1`, "-f", "rawvideo", "-pix_fmt", format, "-"]));
}

/** Boîte de la pastille dans l'image (alpha opaque), resserrée de 3 px pour laisser les bords lissés. */
export function boitePastille(png: string): { x: number; y: number; l: number; h: number } {
  const dims = JSON.parse(executer(["ffprobe", "-v", "error", "-show_entries", "stream=width,height", "-of", "json", png]).toString()).streams[0];
  const a = pixels(png, { x: 0, y: 0, l: dims.width, h: dims.height }, undefined, "rgba");
  let [x0, y0, x1, y1] = [Infinity, Infinity, -1, -1];
  for (let y = 0; y < dims.height; y++) for (let x = 0; x < dims.width; x++) {
    if (a[(y * dims.width + x) * 4 + 3] > 250) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  }
  if (x1 < 0) throw new Error("image du filigrane vide");
  const m = 3;
  // Pastille arrondie : la boîte est prise au milieu de sa hauteur, sans les demi-cercles.
  const h = y1 - y0 + 1, rayon = h / 2;
  return { x: Math.round(x0 + rayon), y: y0 + m, l: Math.max(4, Math.round(x1 - x0 + 1 - 2 * rayon)), h: Math.max(4, h - 2 * m) };
}

/**
 * Le filigrane est-il dans la vidéo FINALE ? (quatrième retour du checker) Images contrôlées : une par seconde au moins
 * et la dernière, plus 10 positions tirées ici au hasard (`tirer`, cryptographique par défaut : la page qui a rendu ne
 * peut pas savoir lesquelles). Écart moyen (0 à 255) entre la zone de la pastille de chaque image et l'image attendue ;
 * le pire au-dessus de `seuil`, ou une image manquante, et le film est refusé. La compression H.264 laisse 2 à 4.
 */
export function controlerFiligrane(video: string, png: string, seuil = SEUIL_ECART, tirer: () => number = tirageSur): string | null {
  const s = JSON.parse(executer(["ffprobe", "-v", "error", "-select_streams", "v:0", "-count_packets", "-show_entries", "stream=nb_read_packets,r_frame_rate", "-of", "json", video]).toString()).streams[0];
  const [a, b] = String(s.r_frame_rate).split("/").map(Number);
  const fps = b ? a / b : a, images = Number(s.nb_read_packets);
  const choix = imagesDeControle(images, fps, 10, tirer);
  const r = boitePastille(png);
  const attendu = pixels(png, r);
  const selection = choix.map((n) => `eq(n\\,${n})`).join("+");
  const vu = new Uint8Array(executer(["ffmpeg", "-v", "error", "-i", video, "-vf", `select='${selection}',format=rgb24,crop=${r.l}:${r.h}:${r.x}:${r.y}:exact=1`,
    "-fps_mode", "passthrough", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]));
  const taille = attendu.length;
  if (vu.length !== taille * choix.length) return `filigrane : ${Math.floor(vu.length / taille)} image(s) lue(s) sur ${choix.length} contrôlée(s) : film refusé`;
  let pire = 0, ou = 0;
  for (let k = 0; k < choix.length; k++) {
    let e = 0;
    for (let i = 0; i < taille; i++) e += Math.abs(vu[k * taille + i] - attendu[i]);
    if (e / taille > pire) { pire = e / taille; ou = choix[k]; }
  }
  return pire > seuil ? `filigrane du forfait gratuit absent ou altéré dans la vidéo (écart ${pire.toFixed(1)} sur 255, ${seuil} au plus, image ${ou}) : film refusé` : null;
}

/** Les trois étapes, pour un fichier rendu ; rend le problème ou null. */
export async function poserEtControler(serveUrl: string, da: DA, format: Format, qualite: Qualite, video: string, png: string): Promise<string | null> {
  await imageFiligrane(serveUrl, da, format, qualite, png);
  incrusterFiligrane(video, png);
  return controlerFiligrane(video, png);
}
