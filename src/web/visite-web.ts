// Visite filmée par le service (lot W5) : le Worker rend les images JPEG datées du screencast de Browser Run et le
// journal des clics ; la page les assemble en MP4 H.264 à 30 images par seconde constantes, image clé toutes les 0,5 s
// (comme la visite du Mac : `-g 15`), sans son, puis range vidéo et clics dans le projet (videos/visite.mp4 et
// videos/visite.clics.json, mêmes noms que `ms visite`). Navigateur seulement (WebCodecs, createImageBitmap).
import { BufferTarget, CanvasSource, Mp4OutputFormat, Output, QUALITY_HIGH } from "mediabunny";
import { verifierSansCle } from "../claude/garde-cle";
import { imagesConstantes, lirePaquetImages } from "../etude/visite-commune";
import type { Stockage } from "../stockage/stockage";
import { lireClicsVisite } from "../zoom/journal";
import { ErreurEtudeWeb } from "./etude-web";
import type { Journal } from "./projet-web";
import { messageService } from "../i18n/erreurs-service";

export const IPS_VISITE = 30;

/** Images datées → MP4 H.264 à débit constant : chaque image de la vidéo montre la dernière image arrivée. */
export async function assemblerVisite(paquet: Uint8Array, ips = IPS_VISITE): Promise<{ mp4: Blob; duree: number; largeur: number; hauteur: number; images: number }> {
  const { largeur, hauteur, images } = lirePaquetImages(paquet);
  if (!images.length) throw new Error("la visite n'a aucune image");
  const duree = Math.max(1 / ips, images.at(-1)!.t + 1 / ips);
  const toile = new OffscreenCanvas(largeur, hauteur);
  const c = toile.getContext("2d")!;
  const target = new BufferTarget();
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target });
  const source = new CanvasSource(toile, { codec: "avc", bitrate: QUALITY_HIGH, keyFrameInterval: 0.5 });
  output.addVideoTrack(source, { frameRate: ips });
  await output.start();
  const choix = imagesConstantes(images.map((i) => i.t), duree, ips);
  let courante = -1;
  for (const [i, k] of choix.entries()) {
    if (k !== courante) {
      const bmp = await createImageBitmap(new Blob([images[k].jpeg as BlobPart], { type: "image/jpeg" }));
      c.drawImage(bmp, 0, 0, largeur, hauteur);
      bmp.close();
      courante = k;
    }
    await source.add(i / ips, 1 / ips);
  }
  source.close();
  await output.finalize();
  if (!target.buffer) throw new Error("assemblage de la visite vide");
  return { mp4: new Blob([target.buffer], { type: "video/mp4" }), duree: choix.length / ips, largeur, hauteur, images: images.length };
}

export type ContexteVisiteWeb = { s: Stockage; nom: string; service: string; session: string; journal: Journal; fetch?: typeof fetch };

/** Visite par le service, assemblée et rangée dans le projet. Rend le chemin de la vidéo. */
export async function visiteDuService(c: ContexteVisiteWeb, url: string, secondes: number): Promise<string> {
  const f = c.fetch ?? fetch;
  const base = c.service.replace(/\/$/, "");
  const entetes = { authorization: `Bearer ${c.session}`, "content-type": "application/json" };
  const corps = JSON.stringify({ url, secondes, idempotence: `visite-${c.nom.slice(0, 40).replace(/[^A-Za-z0-9_-]/g, "-")}-${crypto.randomUUID().slice(0, 8)}` });
  verifierSansCle(entetes, corps);
  c.journal(`visite de ${url} filmée par le service (Browser Run)…`);
  let r: Response;
  try { r = await f(`${base}/v1/etude/visite`, { method: "POST", headers: entetes, body: corps }); } catch (e) {
    throw new ErreurEtudeWeb("reseau", `Le service Motion Studio ne répond pas (${String((e as Error).message).slice(0, 120)}) : vérifie la connexion, puis relance.`);
  }
  const j = await r.json().catch(() => ({})) as { id?: string; fichiers?: { chemin: string }[]; images?: number; secondes?: number; erreur?: { code?: string; message?: string } };
  if (!r.ok) throw new ErreurEtudeWeb(j.erreur?.code ?? "service", messageService(j, r.status, `visite refusée par le service (erreur ${r.status})`));
  const lire = async (chemin: string) => {
    const g = await f(`${base}/v1/etude/${encodeURIComponent(String(j.id))}/${chemin}`, { headers: { authorization: `Bearer ${c.session}` } });
    if (!g.ok) throw new ErreurEtudeWeb("fichier", `fichier de l'étude introuvable (${chemin}) : relance l'étude`);
    return g;
  };
  c.journal(`  ${j.images} images reçues en ${j.secondes} s ; assemblage en MP4…`);
  const paquet = new Uint8Array(await (await lire("videos/visite.images")).arrayBuffer());
  const clics = lireClicsVisite(await (await lire("videos/visite.clics.json")).text());
  const v = await assemblerVisite(paquet);
  await c.s.ecrire(c.nom, "videos/visite.mp4", v.mp4);
  await c.s.ecrire(c.nom, "videos/visite.clics.json", JSON.stringify({ ...clics, clics: clics.clics.filter((x) => x.t <= v.duree) }, null, 2));
  c.journal(`  visite rangée : videos/visite.mp4 (${v.duree.toFixed(1)} s, ${clics.clics.length} points d'intérêt)`);
  return "videos/visite.mp4";
}
