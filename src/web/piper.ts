// Voix gratuite Piper dans la page (lots W6 puis 0.6, décision W-2), derrière l'interface de synthèse commune.
// Moteur à nous, en remplacement de @mintplex-labs/piper-tts-web 1.0.5 : cette bibliothèque pointait des CDN publics
// (cdnjs, jsDelivr, Hugging Face), gardait le premier modèle chargé pour toute la page (changer de voix ou de langue
// demandait de recharger) et appliquait la table de phonèmes du phonétiseur au lieu de celle du modèle. Ici :
// - phonétiseur : piper_phonemize en WASM (@diffusionstudio/piper-wasm, MIT ; embarque espeak-ng, GPL-3.0 : voir
//   docs/sessions/lot-0-6-piper.md), fichiers .wasm et .data livrés avec la page ;
// - inférence : onnxruntime-web (WASM CPU), une session par voix gardée en mémoire : changer de langue ne recharge rien ;
// - modèles : servis par nous (base `baseModelesVoix()`), SHA-256 et taille vérifiés avant tout usage, gardés dans le
//   cache du navigateur (Cache Storage) une fois vérifiés.
import * as ort from "onnxruntime-web/wasm";
import createPiperPhonemize from "@diffusionstudio/piper-wasm/build/piper_phonemize.js";
import phonemeWasm from "@diffusionstudio/piper-wasm/build/piper_phonemize.wasm?url";
import phonemeData from "@diffusionstudio/piper-wasm/build/piper_phonemize.data?url";
import ortWasm from "../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm?url";
import { encoderWav } from "../son/wav";
import { ErreurVoix } from "../voix/gratuite";
import { idsDepuisPhonemes, type TablePhonemes } from "../voix/piper-ids";
import { decouperTexte, modelePiper, urlFichierModele, verifierFichier, type FichierModele } from "../voix/piper-modeles";
import type { Synthese } from "../voix/voix-projet";

export type ProgresPiper = { etape: "telechargement" | "chargement" | "synthese"; progression: number };

/**
 * Base des modèles : celle de la construction (VITE_MS_VOIX_MODELES, ex. la route publique du service en production :
 * https://…/v1/voix-modeles), sinon « /voix/ » (nos fichiers, même origine : studio web de dev, app de bureau).
 */
export function baseModelesVoix(): string {
  return (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_MS_VOIX_MODELES || "/voix/";
}

type Config = {
  audio: { sample_rate: number };
  espeak: { voice: string };
  inference: { noise_scale: number; length_scale: number; noise_w: number };
  num_speakers: number;
  phoneme_id_map: TablePhonemes;
};
type Voix = { config: Config; session: ort.InferenceSession };

const CACHE = "ms-voix-piper-v1";
const voixChargees = new Map<string, Promise<Voix>>();

async function telecharger(url: string, f: FichierModele, progres?: (fait: number, total: number) => void): Promise<Uint8Array> {
  const cache = typeof caches !== "undefined" ? await caches.open(CACHE).catch(() => null) : null;
  const garde = await cache?.match(url);
  if (garde) {
    const octets = new Uint8Array(await garde.arrayBuffer());
    try { await verifierFichier(octets, f); return octets; } catch { await cache?.delete(url); } // copie abîmée : retéléchargée
  }
  const r = await fetch(url).catch((e) => { throw new ErreurVoix(`voix gratuite : modèle injoignable (${String((e as Error)?.message ?? e).slice(0, 120)})`); });
  if (!r.ok) throw new ErreurVoix(`voix gratuite : modèle indisponible (${r.status} sur ${f.nom})`);
  const morceaux: Uint8Array[] = [];
  let recu = 0;
  const lecteur = r.body?.getReader();
  if (!lecteur) { morceaux.push(new Uint8Array(await r.arrayBuffer())); recu = morceaux[0].length; } else {
    for (;;) {
      const { done, value } = await lecteur.read();
      if (done) break;
      morceaux.push(value);
      recu += value.length;
      progres?.(recu, f.octets);
    }
  }
  const octets = new Uint8Array(recu);
  let p = 0;
  for (const m of morceaux) { octets.set(m, p); p += m.length; }
  await verifierFichier(octets, f); // avant de le garder comme avant de l'utiliser
  await cache?.put(url, new Response(octets, { headers: { "content-type": "application/octet-stream" } })).catch(() => {});
  return octets;
}

async function chargerVoix(id: string, base: string, progres?: (p: ProgresPiper) => void): Promise<Voix> {
  const m = modelePiper(id);
  const fichier = (suffixe: string) => m.fichiers.find((f) => f.nom.endsWith(suffixe))!;
  const onnx = fichier(".onnx");
  const json = fichier(".onnx.json");
  progres?.({ etape: "telechargement", progression: 0 });
  const configOctets = await telecharger(urlFichierModele(base, json.nom), json);
  const config = JSON.parse(new TextDecoder().decode(configOctets)) as Config;
  const modele = await telecharger(urlFichierModele(base, onnx.nom), onnx, (fait, total) => progres?.({ etape: "telechargement", progression: fait / total }));
  progres?.({ etape: "chargement", progression: 0 });
  // WASM d'onnxruntime livré avec la page (jamais un CDN) ; un seul fil : la page n'est pas toujours isolée.
  ort.env.wasm.wasmPaths = { wasm: ortWasm } as unknown as typeof ort.env.wasm.wasmPaths;
  ort.env.wasm.proxy = false;
  const session = await ort.InferenceSession.create(modele, { executionProviders: ["wasm"] });
  return { config, session };
}

/** Phonèmes d'un texte : une instance du phonétiseur par appel (il se ferme à la fin de `main`). */
async function phonemiser(texte: string, voixEspeak: string): Promise<string[]> {
  return new Promise<string[]>((resolve, reject) => {
    let repondu = false;
    (async () => {
      try {
        const module = await createPiperPhonemize({
          print: (ligne: string) => { repondu = true; resolve((JSON.parse(ligne) as { phonemes: string[] }).phonemes); },
          printErr: () => {},
          locateFile: (nom: string) => (nom.endsWith(".wasm") ? phonemeWasm : nom.endsWith(".data") ? phonemeData : nom),
        });
        module.callMain(["-l", voixEspeak, "--input", JSON.stringify([{ text: texte }]), "--espeak_data", "/espeak-ng-data"]);
        // main s'arrête sans rien écrire (texte sans phonème) : pas d'attente infinie.
        if (!repondu) reject(new ErreurVoix("voix gratuite : ce texte ne donne aucun son"));
      } catch (e) { if (!repondu) reject(e); }
    })();
  });
}

const SILENCE_ENTRE_PHRASES = 0.2; // secondes, comme Piper

async function dire(v: Voix, texte: string, progres?: (p: ProgresPiper) => void): Promise<Float32Array> {
  const morceaux = decouperTexte(texte);
  if (!morceaux.length) throw new ErreurVoix("voix gratuite : rien à dire");
  const { config } = v;
  const audios: Float32Array[] = [];
  for (let i = 0; i < morceaux.length; i++) {
    const ids = idsDepuisPhonemes(await phonemiser(morceaux[i], config.espeak.voice), config.phoneme_id_map);
    const n = BigInt(ids.length);
    const entrees: Record<string, ort.Tensor> = {
      input: new ort.Tensor("int64", BigInt64Array.from(ids.map(BigInt)), [1, ids.length]),
      input_lengths: new ort.Tensor("int64", BigInt64Array.from([n]), [1]),
      scales: new ort.Tensor("float32", Float32Array.from([config.inference.noise_scale, config.inference.length_scale, config.inference.noise_w]), [3]),
    };
    if (config.num_speakers > 1) entrees.sid = new ort.Tensor("int64", BigInt64Array.from([0n]), [1]);
    const sortie = await v.session.run(entrees);
    audios.push(Float32Array.from(sortie.output.data as Float32Array));
    progres?.({ etape: "synthese", progression: (i + 1) / morceaux.length });
  }
  const silence = Math.round(SILENCE_ENTRE_PHRASES * config.audio.sample_rate);
  const total = audios.reduce((s, a) => s + a.length, 0) + silence * (audios.length - 1);
  const pcm = new Float32Array(total);
  let p = 0;
  audios.forEach((a, i) => { pcm.set(a, p); p += a.length + (i < audios.length - 1 ? silence : 0); });
  // Pas d'écrêtage franc : si la crête dépasse 1, tout est ramené dessous (la mise au niveau finale est à -15 LUFS).
  let crete = 0;
  for (const x of pcm) crete = Math.max(crete, Math.abs(x));
  if (crete > 1) for (let i = 0; i < pcm.length; i++) pcm[i] /= crete;
  return pcm;
}

/** Synthèse Piper pour une voix du manifeste (« fr_FR-siwis-medium »). Les voix déjà chargées restent en mémoire. */
export function synthesePiper(voixId: string, o: { base?: string; progres?: (p: ProgresPiper) => void } = {}): Synthese {
  return {
    moteur: "gratuite",
    async synthetiser(texte) {
      let voix = voixChargees.get(voixId);
      if (!voix) {
        voix = chargerVoix(voixId, o.base ?? baseModelesVoix(), o.progres);
        voixChargees.set(voixId, voix);
        voix.catch(() => voixChargees.delete(voixId)); // un échec ne reste pas en mémoire : le prochain essai recommence
      }
      const v = await voix;
      const pcm = await dire(v, texte, o.progres);
      const wav = encoderWav(pcm, v.config.audio.sample_rate);
      return { audio: new Blob([wav as BlobPart], { type: "audio/wav" }) };
    },
  };
}
