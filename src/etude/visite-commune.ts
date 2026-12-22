// Visite d'un site, commune à la visite locale (Playwright filme la page, src/etude/enregistrer.ts) et à la visite par
// Browser Run (lot W5 : images de la page par le screencast du protocole Chrome, assemblées en MP4 dans le studio web).
// La page défile en douceur de haut en bas pendant `secondes`, la souris se pose sur un bouton à deux pauses (points
// d'intérêt où la scène vidéo zoome). Format des images de la visite par le service : `paquetImages`, `lirePaquetImages`.
import type { Page } from "playwright";

// Centre d'un bouton ou d'un lien bien visible dans la fenêtre : le point d'intérêt où la visite pointe la souris.
export async function pointDInteret(page: Page): Promise<{ x: number; y: number } | null> {
  return page.evaluate(() => {
    const vus = [...document.querySelectorAll("a, button, [role=button]")].map((e) => ({ e, r: e.getBoundingClientRect() }))
      .filter(({ e, r }) => r.width > 60 && r.height > 24 && r.top > 120 && r.bottom < innerHeight - 80 && (e.textContent ?? "").trim().length > 2
        && getComputedStyle(e).visibility !== "hidden");
    vus.sort((a, b) => b.r.width * b.r.height - a.r.width * a.r.height);
    const r = vus[0]?.r;
    return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
  });
}

/** Défilement calé sur l'horloge, avec deux pauses sur un point d'intérêt (noté par `noter`). Page déjà chargée. */
export async function parcourirPage(page: Page, secondes: number, noter: (x: number, y: number) => void | Promise<void>): Promise<void> {
  await page.waitForLoadState("networkidle", { timeout: 8_000 }).catch(() => {});
  await page.waitForTimeout(1200);
  const hauteur = await page.evaluate(() => Math.min(document.documentElement.scrollHeight - window.innerHeight, 4000));
  // Position = hauteur x courbe douce du temps écoulé.
  const duree = Math.max(2000, (secondes - 2.5) * 1000);
  let debut = Date.now();
  const pauses = [0.3, 0.7];
  for (;;) {
    const x = Math.min(1, (Date.now() - debut) / duree);
    if (pauses.length && x >= pauses[0]) {
      pauses.shift();
      const pause = Date.now();
      const p = await pointDInteret(page);
      if (p) { await page.mouse.move(p.x, p.y, { steps: 15 }); await noter(p.x, p.y); await page.waitForTimeout(1400); }
      debut += Date.now() - pause; // le défilement reprend où il était
    }
    const y = hauteur * (x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2);
    await page.evaluate((v) => window.scrollTo(0, v), y);
    if (x >= 1) break;
    await page.waitForTimeout(30);
  }
  await page.waitForTimeout(1200);
}

// ─── Images de la visite par le service ─────────────────────────────────────
// Un fichier : « MSIMG1 », largeur et hauteur (u16), puis par image : date en secondes depuis le début (f64), longueur
// (u32), JPEG. Petit-boutiste.

export type ImageVisite = { t: number; jpeg: Uint8Array };
const MAGIE = new TextEncoder().encode("MSIMG1");

/** Morceaux du fichier, sans recopier les JPEG (le Worker a 128 Mo de mémoire) : à joindre par un Blob. */
export function partiesPaquet(largeur: number, hauteur: number, images: ImageVisite[]): Uint8Array[] {
  const entete = new Uint8Array(MAGIE.length + 4);
  entete.set(MAGIE, 0);
  new DataView(entete.buffer).setUint16(MAGIE.length, largeur, true);
  new DataView(entete.buffer).setUint16(MAGIE.length + 2, hauteur, true);
  const parties: Uint8Array[] = [entete];
  for (const i of images) {
    const e = new Uint8Array(12);
    const v = new DataView(e.buffer);
    v.setFloat64(0, i.t, true); v.setUint32(8, i.jpeg.byteLength, true);
    parties.push(e, i.jpeg);
  }
  return parties;
}

export function paquetImages(largeur: number, hauteur: number, images: ImageVisite[]): Uint8Array {
  const parties = partiesPaquet(largeur, hauteur, images);
  const sortie = new Uint8Array(parties.reduce((n, p) => n + p.byteLength, 0));
  let o = 0;
  for (const p of parties) { sortie.set(p, o); o += p.byteLength; }
  return sortie;
}

export function lirePaquetImages(octets: Uint8Array): { largeur: number; hauteur: number; images: ImageVisite[] } {
  if (octets.byteLength < MAGIE.length + 4 || MAGIE.some((b, i) => octets[i] !== b)) throw new Error("images de la visite illisibles");
  const v = new DataView(octets.buffer, octets.byteOffset, octets.byteLength);
  let o = MAGIE.length;
  const largeur = v.getUint16(o, true);
  const hauteur = v.getUint16(o + 2, true);
  o += 4;
  const images: ImageVisite[] = [];
  while (o < octets.byteLength) {
    if (o + 12 > octets.byteLength) throw new Error("images de la visite tronquées");
    const t = v.getFloat64(o, true);
    const n = v.getUint32(o + 8, true);
    o += 12;
    if (o + n > octets.byteLength || !Number.isFinite(t)) throw new Error("images de la visite tronquées");
    images.push({ t, jpeg: octets.subarray(o, o + n) });
    o += n;
  }
  return { largeur, hauteur, images };
}

/** Pour chaque image de la vidéo à `ips` images par seconde, l'indice de la dernière image de la visite déjà arrivée. */
export function imagesConstantes(dates: number[], duree: number, ips = 30): number[] {
  const n = Math.max(1, Math.round(duree * ips));
  const choix: number[] = [];
  let k = 0;
  for (let i = 0; i < n; i++) {
    const t = i / ips;
    while (k + 1 < dates.length && dates[k + 1] <= t + 1e-6) k++;
    choix.push(k);
  }
  return choix;
}
