// Police Google de la charte du sujet dans le studio web (finitions web) : la page télécharge la famille proposée par
// Claude depuis Google Fonts (feuille puis fichier latin, même lecture que l'étude du moteur : policeAvec) et l'écrit dans
// polices/ du projet (OPFS) ; Figtree en repli. Le film porte alors ses fichiers comme au Mac : l'aperçu du studio les
// lit par /media, le cadre de rendu les reçoit en données (il n'a aucun réseau). Seuls les deux hôtes de Google Fonts
// sont lus. Pur : navigateur et Bun.
import { policeAvec } from "../etude/police-commune";
import type { Etude } from "../etude/etudier";
import type { Stockage } from "../stockage/stockage";

export const HOTES_POLICES = ["fonts.googleapis.com", "fonts.gstatic.com"];
export const POLICE_MAX_OCTETS = 2 * 1024 * 1024; // par fichier (feuille ou police)
// Famille proposée par Claude : lettres, chiffres, espaces, 60 caractères au plus (rien qui sorte d'une adresse ou d'un CSS).
export const familleValide = (f: string) => /^[\p{L}\p{N} ]{1,60}$/u.test(f) && f.trim() === f;

// Corps lu par morceaux, arrêté au-delà de `max` octets.
async function lireBorne(r: Response, max: number): Promise<Uint8Array> {
  const annonce = Number(r.headers.get("content-length") ?? 0);
  if (annonce > max) throw new Error(`police de plus de ${max} octets`);
  if (!r.body) { const b = new Uint8Array(await r.arrayBuffer()); if (b.byteLength > max) throw new Error(`police de plus de ${max} octets`); return b; }
  const lecteur = r.body.getReader();
  const morceaux: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await lecteur.read();
    if (done) break;
    n += value.byteLength;
    if (n > max) { await lecteur.cancel().catch(() => {}); throw new Error(`police de plus de ${max} octets`); }
    morceaux.push(value);
  }
  const sortie = new Uint8Array(n);
  let o = 0;
  for (const m of morceaux) { sortie.set(m, o); o += m.byteLength; }
  return sortie;
}
export type PoliceChargee = { police: Etude["police"]; source: Etude["policeSource"] };

export async function policeGoogleWeb(s: Stockage, nom: string, famille: string, o: { fetch?: typeof fetch; repli: () => Promise<Blob> }): Promise<PoliceChargee> {
  const f = o.fetch ?? fetch;
  const lire = async (url: string) => {
    const u = new URL(url);
    if (u.protocol !== "https:" || !HOTES_POLICES.includes(u.host)) throw new Error(`adresse de police refusée : ${u.host}`);
    // Redirection jamais suivie (une adresse finale hors des deux hôtes serait lue sinon).
    const r = await f(url, { credentials: "omit", referrerPolicy: "no-referrer", redirect: "manual" });
    if (r.type === "opaqueredirect" || (r.status >= 300 && r.status < 400)) throw new Error("redirection refusée");
    if (!r.ok) throw new Error(`police introuvable (${r.status})`);
    if (r.url) { const fin = new URL(r.url); if (fin.protocol !== "https:" || !HOTES_POLICES.includes(fin.host)) throw new Error(`adresse de police refusée : ${fin.host}`); }
    return lireBorne(r, POLICE_MAX_OCTETS);
  };
  // Figtree, déjà dans le projet (création sans site) : pas de téléchargement, comme charteDuSujet au Mac. Famille
  // invalide : Figtree aussi, sans aucune requête.
  const r = await policeAvec(famille === "Figtree" || !familleValide(famille) ? "" : famille, [], {
    lire, ecrire: (chemin, octets) => s.ecrire(nom, chemin, octets), policeRepli: async () => new Uint8Array(await (await o.repli()).arrayBuffer()),
  });
  return { police: r.police, source: r.source };
}
