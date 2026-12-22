// Export et import d'un projet en zip (lot W3), sans dépendance : écriture en « stored » (les médias sont déjà
// compressés), lecture de « stored » et « deflate » (DecompressionStream, navigateur et Bun). Pas de zip64 : un
// projet pèse 15 à 40 Mo, refusé au-delà de 4 Go.
import { verifierChemin } from "./stockage";

const TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
export function crc32(d: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < d.length; i++) c = TABLE[(c ^ d[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export type EntreeZip = { chemin: string; donnees: Uint8Array };

export function ecrireZip(entrees: EntreeZip[]): Blob {
  const morceaux: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let decalage = 0;
  const enc = new TextEncoder();
  for (const e of entrees) {
    const nom = enc.encode(verifierChemin(e.chemin));
    const crc = crc32(e.donnees), n = e.donnees.length;
    if (decalage + n > 0xfffffff0) throw new Error("projet trop lourd pour un zip simple (4 Go)");
    const local = new Uint8Array(30 + nom.length);
    const v = new DataView(local.buffer);
    v.setUint32(0, 0x04034b50, true); v.setUint16(4, 20, true); v.setUint16(6, 0x0800, true); // UTF-8
    v.setUint32(14, crc, true); v.setUint32(18, n, true); v.setUint32(22, n, true); v.setUint16(26, nom.length, true);
    local.set(nom, 30);
    const c = new Uint8Array(46 + nom.length);
    const w = new DataView(c.buffer);
    w.setUint32(0, 0x02014b50, true); w.setUint16(4, 20, true); w.setUint16(6, 20, true); w.setUint16(8, 0x0800, true);
    w.setUint32(16, crc, true); w.setUint32(20, n, true); w.setUint32(24, n, true); w.setUint16(28, nom.length, true); w.setUint32(42, decalage, true);
    c.set(nom, 46);
    morceaux.push(local, e.donnees);
    central.push(c);
    decalage += local.length + n;
  }
  const tailleCentral = central.reduce((t, c) => t + c.length, 0);
  const fin = new Uint8Array(22);
  const f = new DataView(fin.buffer);
  f.setUint32(0, 0x06054b50, true); f.setUint16(8, entrees.length, true); f.setUint16(10, entrees.length, true);
  f.setUint32(12, tailleCentral, true); f.setUint32(16, decalage, true);
  return new Blob([...morceaux, ...central, fin] as BlobPart[], { type: "application/zip" });
}

// Décompression comptée (retour du checker) : la taille annoncée par le zip peut mentir ; on lit le flux morceau par
// morceau et on s'arrête dès que `max` octets sont dépassés (une bombe de 400 Ko montait à 927 Mo).
async function inflerBrut(d: Uint8Array, max: number): Promise<Uint8Array> {
  const lecteur = new Blob([d as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  const morceaux: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await lecteur.read();
    if (done) break;
    n += value.length;
    if (n > max) { await lecteur.cancel(); throw new ErreurTaille(); }
    morceaux.push(value);
  }
  const sortie = new Uint8Array(n);
  let p = 0;
  for (const m of morceaux) { sortie.set(m, p); p += m.length; }
  return sortie;
}
class ErreurTaille extends Error {}

export async function lireZip(zip: Blob, o: { maxOctets?: number } = {}): Promise<EntreeZip[]> {
  const d = new Uint8Array(await zip.arrayBuffer());
  const v = new DataView(d.buffer, d.byteOffset, d.byteLength);
  let fin = -1;
  for (let i = d.length - 22; i >= Math.max(0, d.length - 65557); i--) if (v.getUint32(i, true) === 0x06054b50) { fin = i; break; }
  if (fin < 0) throw new Error("zip illisible (fin de répertoire absente)");
  const n = v.getUint16(fin + 10, true);
  let p = v.getUint32(fin + 16, true);
  const dec = new TextDecoder();
  const sortie: EntreeZip[] = [];
  let total = 0;
  for (let k = 0; k < n; k++) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new Error("zip illisible (répertoire central)");
    const methode = v.getUint16(p + 10, true), crc = v.getUint32(p + 16, true), comp = v.getUint32(p + 20, true), taille = v.getUint32(p + 24, true);
    const ln = v.getUint16(p + 28, true), lx = v.getUint16(p + 30, true), lc = v.getUint16(p + 32, true), local = v.getUint32(p + 42, true);
    const chemin = dec.decode(d.subarray(p + 46, p + 46 + ln));
    p += 46 + ln + lx + lc;
    if (chemin.endsWith("/")) continue; // dossier
    // Dossier racine ajouté par certains outils (« film-a/storyboard.json ») : retiré plus loin par l'appelant si besoin.
    verifierChemin(chemin);
    total += taille;
    if (o.maxOctets && total > o.maxOctets) throw new Error(`zip trop lourd (plus de ${Math.round(o.maxOctets / 1e6)} Mo une fois ouvert)`);
    const debut = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    const brut = d.subarray(debut, debut + comp);
    // Plafond de ce fichier : la place restante sous `maxOctets`, et jamais plus que sa taille annoncée (au-delà, il ment).
    const reste = (o.maxOctets ?? Infinity) - (total - taille);
    let donnees: Uint8Array;
    try {
      donnees = methode === 0 ? brut.slice() : methode === 8 ? await inflerBrut(brut, Math.min(reste, taille + 1)) : (() => { throw new Error(`zip : compression ${methode} non prise en charge`); })();
    } catch (e) {
      if (!(e instanceof ErreurTaille)) throw e;
      throw new Error(reste <= taille ? `zip trop lourd (plus de ${Math.round(o.maxOctets! / 1e6)} Mo une fois ouvert)` : `zip abîmé : « ${chemin} » (plus long que sa taille annoncée)`);
    }
    if (donnees.length !== taille || crc32(donnees) !== crc) throw new Error(`zip abîmé : « ${chemin} »`);
    sortie.push({ chemin, donnees });
  }
  return sortie;
}

// Zip d'un projet exporté par un autre outil : tous les chemins sous un même dossier racine, retiré.
export function sansDossierRacine(e: EntreeZip[]): EntreeZip[] {
  const premiers = new Set(e.map((x) => x.chemin.split("/")[0]));
  if (premiers.size !== 1 || e.some((x) => !x.chemin.includes("/")) || e.some((x) => x.chemin === "storyboard.json")) return e;
  const r = [...premiers][0].length + 1;
  return e.map((x) => ({ ...x, chemin: x.chemin.slice(r) }));
}
