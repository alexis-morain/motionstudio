// Écoute d'une voix pour les sous-titres (lot W6) : une interface, plusieurs oreilles. whisper-cli sur le Mac
// (src/voix/mots.ts), whisper en WebGPU dans le navigateur (src/web/whisper.ts), Workers AI par le service en repli
// (service/src/transcrire.ts). Le résultat est toujours RECALÉ sur le texte connu (recaler.ts). Pur : navigateur et Bun.
import { recaler, normaliser, type Mot } from "./recaler";
import { lireJson, type Stockage } from "../stockage/stockage";
import { messageService } from "../i18n/erreurs-service";

export type OptionsEcoute = { langue: string; amorce?: string; signal?: AbortSignal };
export interface Ecouteur {
  readonly nom: string;
  /** Mots entendus, temps en secondes depuis le début de l'audio (non recalés). */
  ecouter(audio: Blob, o: OptionsEcoute): Promise<Mot[]>;
}

/** Erreur d'une oreille. `indisponible` : elle ne peut pas marcher ici (WebGPU absent) ; une autre peut prendre le relais. */
export class ErreurEcoute extends Error {
  constructor(message: string, readonly indisponible = false) { super(message); }
}

/** La première oreille disponible écoute ; si elle se dit indisponible, la suivante essaie. Les autres erreurs remontent. */
export function ecouteurAvecRepli(...oreilles: Ecouteur[]): Ecouteur {
  return {
    nom: oreilles.map((o) => o.nom).join(" puis "),
    async ecouter(audio, o) {
      const raisons: string[] = [];
      for (const oreille of oreilles) {
        try { return await oreille.ecouter(audio, o); } catch (e) {
          if (!(e instanceof ErreurEcoute) || !e.indisponible) throw e;
          raisons.push(`${oreille.nom} : ${e.message}`);
        }
      }
      throw new ErreurEcoute(`aucune transcription possible (${raisons.join(" ; ")})`, true);
    },
  };
}

// Empreinte d'une voix et de son texte : la même que src/voix/mots.ts (SHA-1 du texte, d'un octet nul et du fichier,
// 16 caractères), calculée par WebCrypto. Un cache .mots.json écrit sur le Mac reste valable dans le navigateur.
export async function empreinteMotsWeb(texte: string, audio: Blob): Promise<string> {
  const t = new TextEncoder().encode(texte);
  const a = new Uint8Array(await audio.arrayBuffer());
  const tout = new Uint8Array(t.length + 1 + a.length);
  tout.set(t, 0);
  tout.set(a, t.length + 1);
  const h = new Uint8Array(await crypto.subtle.digest("SHA-1", tout));
  return [...h].map((x) => x.toString(16).padStart(2, "0")).join("").slice(0, 16);
}

type CacheMots = { empreinte: string; mots: Mot[] };

/**
 * Mots d'une voix d'un projet, recalés sur son texte, rangés dans `sortie` (même format que le Mac). Un texte et un
 * fichier inchangés ne sont pas réécoutés. `motsConnus` : temps déjà donnés par la synthèse (ElevenLabs), recalés sans
 * écoute.
 */
export async function motsDeVoixProjet(s: Stockage, projet: string, o: {
  texte: string; fichier: string; sortie: string; duree?: number; langue?: string; ecouteur?: Ecouteur; motsConnus?: Mot[]; amorce?: string;
}): Promise<Mot[]> {
  const audio = await s.lire(projet, o.fichier);
  if (!audio) throw new Error(`voix introuvable : « ${o.fichier} »`);
  const empreinte = await empreinteMotsWeb(o.texte, audio);
  const cache = await lireJson<CacheMots>(s, projet, o.sortie);
  if (cache?.empreinte === empreinte && Array.isArray(cache.mots)) return cache.mots;
  let entendus = o.motsConnus;
  if (!entendus) {
    if (!o.ecouteur) throw new ErreurEcoute("aucune transcription disponible pour les sous-titres", true);
    entendus = await o.ecouteur.ecouter(audio, { langue: o.langue ?? "fr", amorce: o.amorce });
  }
  const mots = recaler(entendus, o.texte, o.duree);
  await s.ecrire(projet, o.sortie, JSON.stringify({ empreinte, mots } satisfies CacheMots, null, 2));
  return mots;
}

// Langue du projet (« fr ») vers le nom attendu par whisper-webgpu (« french »).
const LANGUES: Record<string, string> = { fr: "french", en: "english", es: "spanish", de: "german", it: "italian", pt: "portuguese", nl: "dutch" };
export const langueWhisper = (langue: string) => LANGUES[langue.slice(0, 2).toLowerCase()] ?? "french";

// Sortie de whisper-webgpu (`words`) vers nos mots ; les marqueurs et la ponctuation seule sont écartés.
export function motsWhisperWeb(words: { text: string; startInSeconds: number; endInSeconds: number }[]): Mot[] {
  return words.map((w) => ({ texte: w.text.trim(), debut: w.startInSeconds, fin: w.endInSeconds }))
    .filter((m) => m.texte && !/^\[.*\]$/.test(m.texte) && normaliser(m.texte) && Number.isFinite(m.debut) && Number.isFinite(m.fin));
}

// Temps avancés de `secondes` (whisper du navigateur, en retard mesuré), sans passer sous zéro.
export function avancerMots(mots: Mot[], secondes: number): Mot[] {
  const r = (x: number) => Math.round(x * 1000) / 1000;
  return mots.map((m) => ({ ...m, debut: r(Math.max(0, m.debut - secondes)), fin: r(Math.max(0, m.fin - secondes)) }));
}

// Sortie de Workers AI : `@cf/openai/whisper` (words en tête) ou `@cf/openai/whisper-large-v3-turbo` (segments[].words).
type MotWorkersAi = { word?: string; start?: number; end?: number };
export function motsWorkersAi(sortie: { words?: MotWorkersAi[]; segments?: { words?: MotWorkersAi[] }[] }): Mot[] {
  const brut = sortie.words?.length ? sortie.words : (sortie.segments ?? []).flatMap((s) => s.words ?? []);
  return brut
    .map((w) => ({ texte: String(w.word ?? "").trim(), debut: Number(w.start), fin: Number(w.end) }))
    .filter((m) => m.texte && normaliser(m.texte) && Number.isFinite(m.debut) && Number.isFinite(m.fin));
}

/** Oreille de repli : Workers AI par le service (POST /v1/transcrire, session exigée). Audio envoyé tel quel ; le
 *  navigateur pose lui-même content-length (exigé par le service), Bun prend celui donné ici. */
export function ecouteurService(service: string, session: string, f: typeof fetch = (...a) => fetch(...a)): Ecouteur {
  return {
    nom: "Workers AI (service)",
    async ecouter(audio, o) {
      const url = `${service.replace(/\/$/, "")}/v1/transcrire?langue=${encodeURIComponent(o.langue.slice(0, 2))}${o.amorce ? `&amorce=${encodeURIComponent(o.amorce.slice(0, 200))}` : ""}`;
      const r = await f(url, { method: "POST", body: audio, headers: { authorization: `Bearer ${session}`, "content-type": audio.type || "application/octet-stream", "content-length": String(audio.size) }, signal: o.signal });
      const corps = await r.json().catch(() => ({})) as { mots?: Mot[]; erreur?: { message?: string } };
      if (!r.ok) throw new ErreurEcoute(messageService(corps, r.status, `transcription refusée (${r.status})`), r.status === 503);
      return corps.mots ?? [];
    },
  };
}
