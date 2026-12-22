// Plage de couleur d'un MP4 H.264 sorti du rendu dans la page (lot W1). Safari 27.2 encode en plage « TV » (blanc à
// 235) sans le dire dans le flux (pas de VUI), mais Mediabunny écrit dans la boîte `colr` du conteneur « plage
// complète » : le blanc se lit #EAEAEA et le film paraît voilé (essai du 8/12). On accorde la boîte au flux : le VUI
// du SPS fait foi, et sans VUI la norme H.264 dit plage TV. Un seul octet change, sur place. Code pur.

class Bits {
  private i = 0;
  constructor(private o: Uint8Array) {}
  u(n: number): number { let v = 0; for (let k = 0; k < n; k++) { const b = (this.o[this.i >> 3] >> (7 - (this.i & 7))) & 1; v = v * 2 + b; this.i++; } return v; }
  ue(): number { let z = 0; while (this.u(1) === 0) { z++; if (z > 31) throw new Error("SPS illisible"); } return 2 ** z - 1 + this.u(z); }
  se(): number { const k = this.ue(); return k % 2 ? (k + 1) / 2 : -k / 2; }
}

// Retire les octets d'émulation (00 00 03) d'une unité NAL.
function rbsp(nal: Uint8Array): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < nal.length; i++) {
    if (i >= 2 && nal[i] === 3 && nal[i - 1] === 0 && nal[i - 2] === 0) continue;
    out.push(nal[i]);
  }
  return Uint8Array.from(out);
}

const PROFILS_ETENDUS = new Set([100, 110, 122, 244, 44, 83, 86, 118, 128, 138, 139, 134, 135]);

// Lit un SPS (unité NAL complète, en-tête compris) jusqu'au drapeau de plage du VUI.
export function lireSps(nal: Uint8Array): { profil: number; vui: boolean; plageComplete: boolean } {
  const b = new Bits(rbsp(nal.subarray(1)));
  const profil = b.u(8);
  b.u(16); // contraintes, niveau
  b.ue(); // identifiant
  if (PROFILS_ETENDUS.has(profil)) {
    if (b.ue() === 3) b.u(1);
    b.ue(); b.ue(); b.u(1);
    if (b.u(1)) {
      for (let i = 0; i < 8; i++) {
        if (!b.u(1)) continue;
        const taille = i < 6 ? 16 : 64;
        let dernier = 8, suivant = 8;
        for (let j = 0; j < taille; j++) {
          if (suivant !== 0) suivant = (dernier + b.se() + 256) % 256;
          dernier = suivant === 0 ? dernier : suivant;
        }
      }
    }
  }
  b.ue(); // log2_max_frame_num
  const poc = b.ue();
  if (poc === 0) b.ue();
  else if (poc === 1) { b.u(1); b.se(); b.se(); const n = b.ue(); for (let i = 0; i < n; i++) b.se(); }
  b.ue(); b.u(1); b.ue(); b.ue();
  if (!b.u(1)) b.u(1);
  b.u(1);
  if (b.u(1)) { b.ue(); b.ue(); b.ue(); b.ue(); }
  if (!b.u(1)) return { profil, vui: false, plageComplete: false };
  if (b.u(1)) { if (b.u(8) === 255) { b.u(16); b.u(16); } }
  if (b.u(1)) b.u(1);
  if (!b.u(1)) return { profil, vui: true, plageComplete: false };
  b.u(3);
  return { profil, vui: true, plageComplete: b.u(1) === 1 };
}

const type = (o: Uint8Array, i: number) => String.fromCharCode(o[i], o[i + 1], o[i + 2], o[i + 3]);
const taille32 = (o: Uint8Array, i: number) => ((o[i] << 24) >>> 0) + (o[i + 1] << 16) + (o[i + 2] << 8) + o[i + 3];

// Bornes de la boîte moov parmi les boîtes de premier niveau (tailles 32 ou 64 bits).
function moov(o: Uint8Array): [number, number] | null {
  let i = 0;
  while (i + 8 <= o.length) {
    let t = taille32(o, i), entete = 8;
    if (t === 1) { if (i + 16 > o.length) return null; t = Number(new DataView(o.buffer, o.byteOffset + i + 8, 8).getBigUint64(0)); entete = 16; }
    else if (t === 0) t = o.length - i;
    if (t < entete) return null;
    if (type(o, i + 4) === "moov") return [i + entete, Math.min(o.length, i + t)];
    i += t;
  }
  return null;
}

function chercher(o: Uint8Array, debut: number, fin: number, motif: string): number {
  outer: for (let i = debut; i + motif.length <= fin; i++) {
    for (let k = 0; k < motif.length; k++) if (o[i + k] !== motif.charCodeAt(k)) continue outer;
    return i;
  }
  return -1;
}

export type Correction = { modifie: boolean; avant?: "tv" | "complete"; apres?: "tv" | "complete"; raison?: string };

// Corrige sur place la boîte colr (nclx) d'un MP4 H.264 pour qu'elle dise la plage du flux.
export function corrigerPlageCouleur(mp4: Uint8Array): Correction {
  const m = moov(mp4);
  if (!m) return { modifie: false, raison: "pas de boîte moov" };
  const colr = chercher(mp4, m[0], m[1], "colrnclx");
  if (colr < 0) return { modifie: false, raison: "pas de boîte colr nclx" };
  const avcC = chercher(mp4, m[0], m[1], "avcC");
  if (avcC < 0) return { modifie: false, raison: "pas de H.264 (avcC)" };
  const base = avcC + 4; // contenu de la boîte avcC
  const nbSps = mp4[base + 5] & 0x1f;
  if (!nbSps) return { modifie: false, raison: "avcC sans SPS" };
  const longueur = (mp4[base + 6] << 8) + mp4[base + 7];
  const sps = lireSps(mp4.subarray(base + 8, base + 8 + longueur));
  const octet = colr + 14; // 'colr' 'nclx' primaires(2) transfert(2) matrice(2) puis le drapeau de plage
  const avant = mp4[octet] & 0x80 ? "complete" : "tv";
  const apres = sps.plageComplete ? "complete" : "tv";
  if (avant === apres) return { modifie: false, avant, apres };
  mp4[octet] = sps.plageComplete ? mp4[octet] | 0x80 : mp4[octet] & 0x7f;
  return { modifie: true, avant, apres };
}
