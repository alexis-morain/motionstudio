// Filigrane du studio web (lot 1.3, quatrième retour du checker) : posé et contrôlé par la PAGE DU STUDIO, d'une autre
// origine que le cadre isolé où les scènes ont tourné (elles n'atteignent ni son code ni ses intrinsèques). Le MP4 reçu
// du cadre est réencodé (mediabunny, WebCodecs) avec la pastille dessinée ici sur chaque image, le son copié tel quel ;
// puis le film FINAL est contrôlé : une image par seconde et des positions tirées ici au hasard. Écart : rendu refusé.
import { ALL_FORMATS, BufferSource, BufferTarget, CanvasSink, Conversion, Input, Mp4OutputFormat, Output, QUALITY_HIGH, type VideoSample } from "mediabunny";
import { dessinerFiligrane, type CanevasFiligrane } from "../../src/film/filigrane-dessin";
import { boiteOpaque, ecartBoite, imagesDeControle, SEUIL_ECART, tirageSur } from "../../src/film/filigrane-controle";
import { corrigerPlageCouleur } from "../../src/web/couleur";
import { dimensions, FPS, type Film } from "../../src/film/schema";

/** Délai du réencodage (cinquième retour du checker) : 20 s de calcul par seconde de film, 2 minutes au moins. */
export const delaiReencodage = (secondesDeFilm: number) => Math.max(120_000, secondesDeFilm * 20_000);

/**
 * Réencode `video` avec le filigrane sur chaque image ; rend le MP4 final (plage de couleur accordée comme au rendu).
 * Dimensions vérifiées avant (celles attendues pour le format et la qualité) et après ; délai borné (réencodage annulé).
 */
export async function incrusterFiligraneWeb(video: ArrayBuffer, film: Film, attendu: { largeur: number; hauteur: number }): Promise<{ video: ArrayBuffer; pastille: CanevasFiligrane }> {
  const input = new Input({ formats: ALL_FORMATS, source: new BufferSource(video) });
  const piste = await input.getPrimaryVideoTrack();
  if (!piste) throw new Error("filigrane : vidéo sans image");
  const [l, h] = [piste.displayWidth, piste.displayHeight];
  if (l !== attendu.largeur || h !== attendu.hauteur) throw new Error(`filigrane : film de ${l}x${h} au lieu de ${attendu.largeur}x${attendu.hauteur} : rendu refusé`);
  const { largeur, hauteur } = dimensions(film.format);
  // Pastille en Figtree embarquée, aux couleurs du film : jamais la police du film.
  const p = await dessinerFiligrane({ largeur: l, hauteur: h, base: { largeur, hauteur }, da: film.da });
  const surface = new OffscreenCanvas(l, h);
  const ctx = surface.getContext("2d")!;
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() });
  const conversion = await Conversion.init({
    input, output,
    video: {
      forceTranscode: true, codec: "avc", bitrate: QUALITY_HIGH,
      process: (image: VideoSample) => {
        ctx.clearRect(0, 0, l, h);
        image.draw(ctx, 0, 0, l, h);
        ctx.drawImage(p.canevas as CanvasImageSource, 0, 0, l, h);
        return surface;
      },
    },
  });
  if (!conversion.isValid) throw new Error(`filigrane : réencodage impossible (${conversion.discardedTracks.map((d) => d.reason).join(", ")})`);
  let minuteur: ReturnType<typeof setTimeout> | undefined;
  const delai = delaiReencodage(await input.computeDuration());
  try {
    await Promise.race([conversion.execute(), new Promise<never>((_, ko) => { minuteur = setTimeout(() => { void conversion.cancel(); ko(new Error(`filigrane : réencodage arrêté après ${Math.round(delai / 1000)} s`)); }, delai); })]);
  } finally { clearTimeout(minuteur); }
  const octets = new Uint8Array(output.target.buffer!);
  corrigerPlageCouleur(octets);
  const final = octets.buffer.slice(octets.byteOffset, octets.byteOffset + octets.byteLength) as ArrayBuffer;
  const verif = await new Input({ formats: ALL_FORMATS, source: new BufferSource(final) }).getPrimaryVideoTrack();
  if (!verif || verif.displayWidth !== l || verif.displayHeight !== h) throw new Error(`filigrane : film réencodé de ${verif?.displayWidth}x${verif?.displayHeight} au lieu de ${l}x${h} : rendu refusé`);
  return { video: final, pastille: p };
}

/** Contrôle du film final : zone de la pastille à chaque image retenue (une par seconde, plus 10 tirées ici). */
export async function controlerFiligraneWeb(video: ArrayBuffer, p: CanevasFiligrane): Promise<string | null> {
  const input = new Input({ formats: ALL_FORMATS, source: new BufferSource(video) });
  const piste = await input.getPrimaryVideoTrack();
  if (!piste) return "filigrane : vidéo sans image";
  const [l, h] = [piste.displayWidth, piste.displayHeight];
  const attendu = (p.canevas.getContext("2d") as CanvasRenderingContext2D).getImageData(0, 0, l, h).data;
  const boite = boiteOpaque(attendu, l, h);
  const duree = await input.computeDuration();
  const images = Math.round(duree * FPS);
  const puits = new CanvasSink(piste);
  let pire = 0, ou = 0;
  for (const n of imagesDeControle(images, FPS, 10, tirageSur)) {
    const image = await puits.getCanvas((n + 0.5) / FPS);
    if (!image) return `filigrane : image ${n} illisible : film refusé`;
    const vue = (image.canvas.getContext("2d") as CanvasRenderingContext2D).getImageData(0, 0, l, h).data;
    const e = ecartBoite(attendu, vue, l, boite);
    if (e > pire) { pire = e; ou = n; }
  }
  return pire > SEUIL_ECART ? `filigrane du forfait gratuit absent ou altéré dans la vidéo (écart ${pire.toFixed(1)} sur 255, ${SEUIL_ECART} au plus, image ${ou}) : film refusé` : null;
}
