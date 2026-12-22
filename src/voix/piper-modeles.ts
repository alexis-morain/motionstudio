// Voix gratuites Piper (lot 0.6, décision W-2) : parties pures, sans navigateur ni disque. Le manifeste
// (`modeles-piper.json`) dit, pour chaque voix, ses fichiers, leur taille et leur SHA-256 : le navigateur les vérifie
// avant usage, le script de dépôt R2 avant l'envoi. Les modèles eux-mêmes ne sont pas dans git (63 Mo chacun,
// `modeles-voix/`) ; ils sont servis par nos fichiers (dev) ou par le service (R2, route `/v1/voix-modeles/`).
import manifeste from "./modeles-piper.json";
import { ErreurVoix } from "./gratuite";

export type FichierModele = { nom: string; octets: number; sha256: string };
export type ModelePiper = { langue: string; frequence: number; licence: string; credit: string | null; fichiers: FichierModele[] };

export const MODELES_PIPER: Record<string, ModelePiper> = manifeste.voix;

export function modelePiper(id: string): ModelePiper {
  const m = Object.hasOwn(MODELES_PIPER, id) ? MODELES_PIPER[id] : undefined;
  if (!m) throw new ErreurVoix(`voix gratuite inconnue : « ${id} »`);
  return m;
}

/** Adresse d'un fichier de modèle sous une base (« /voix/ », ou l'adresse du service). */
export function urlFichierModele(base: string, nom: string): string {
  return `${base.replace(/\/+$/, "")}/${encodeURIComponent(nom)}`;
}

export async function empreinteSha256(octets: ArrayBuffer | Uint8Array): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", octets as BufferSource));
  return [...h].map((x) => x.toString(16).padStart(2, "0")).join("");
}

/** Taille, puis SHA-256 : un modèle tronqué ou altéré (réseau, cache, serveur) n'est jamais chargé. */
export async function verifierFichier(octets: ArrayBuffer | Uint8Array, attendu: FichierModele): Promise<void> {
  const taille = octets.byteLength;
  if (taille !== attendu.octets) throw new ErreurVoix(`modèle de voix incomplet (${attendu.nom} : ${taille} octets reçus sur ${attendu.octets}) : réessaie`);
  if ((await empreinteSha256(octets)) !== attendu.sha256) throw new ErreurVoix(`modèle de voix refusé (${attendu.nom}) : l'empreinte ne correspond pas à celle attendue`);
}

/** Crédit à citer avec un film dont la voix off est la voix gratuite de cette langue (null : licence sans crédit). */
export function creditVoixGratuite(langue: string): string | null {
  const m = Object.values(MODELES_PIPER).find((x) => x.langue === langue.slice(0, 2));
  return m?.credit ?? null;
}

const MAX_MORCEAU = 400;

/** Texte découpé aux phrases en morceaux d'au plus `max` caractères (une phrase trop longue, entre deux mots). */
export function decouperTexte(texte: string, max = MAX_MORCEAU): string[] {
  const t = texte.trim();
  if (!t) return [];
  if (t.length <= max) return [t];
  const phrases = t.match(/[^.!?…\n]+[.!?…]*\s*/g) ?? [t];
  const morceaux: string[] = [];
  let courant = "";
  const pousser = () => { const c = courant.trim(); if (c) morceaux.push(c); courant = ""; };
  for (const phrase of phrases) {
    if ((courant + phrase).trim().length > max) pousser();
    if (phrase.trim().length > max) {
      let bout = "";
      for (const mot of phrase.trim().split(/\s+/)) {
        if (bout && `${bout} ${mot}`.length > max) { morceaux.push(bout); bout = mot; } else bout = bout ? `${bout} ${mot}` : mot;
      }
      courant = bout;
    } else courant += phrase;
  }
  pousser();
  return morceaux;
}
