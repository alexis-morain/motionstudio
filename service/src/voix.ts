// Voix et transcription par le service (lot W6). Session obligatoire sur chaque route.
//   GET  /v1/voix                   {voix: [{id, nom, langue?}]} : voix ElevenLabs du compte du service
//   POST /v1/voix                   {texte, voix, moteur?, langue?, idempotence}
//        moteur « elevenlabs » (défaut) : crédits (1 par tranche de 30 s), grand livre comme Claude (réservation,
//        débit confirmé, remboursement sur échec, rejeu par clé) → {audio (base64), format: "mp3", mots, credits}
//        Plafond du mois propre aux voix (PLAFOND_ELEVENLABS_USD), plafond du jour du compte. Un appel échoué (crédits
//        rendus) se relance sous la même clé : l'idempotence protège d'un double débit, pas d'un nouvel essai.
//        moteur « melotts » : Workers AI (@cf/myshell-ai/melotts), sans crédit → {audio, format: "mp3", mots: []}
//   POST /v1/transcrire?langue=fr   corps = audio (content-length exigé) → {mots} : whisper de Workers AI, repli de
//        whisper dans le navigateur. Workers AI : sans crédit (grille à fixer), mais comptés au grand livre (coût au
//        plafond du jour du compte) et limités par compte et par heure (LIMITE_HEURE_*, provisoires).
// La clé ElevenLabs reste dans le Worker (secret ELEVENLABS_API_KEY) ; le client ne la voit jamais.
import { coutVoixUsd, creditsVoix, MODELE_ELEVENLABS, motsDepuisAlignement, TEXTE_VOIX_MAX, type Alignement } from "../../src/voix/elevenlabs";
import { motsWorkersAi } from "../../src/voix/ecoute";
import { echec, json } from "./claude";
import { LIMITE_HEURE_MELOTTS, LIMITE_HEURE_TRANSCRIPTION, plafondElevenLabs, plafondJour, type Env } from "./config";
import { compteParId, expirer, libererCleEchouee, lireAppel, rembourser, reserver, terminer, type Appel, type Compte } from "./grand-livre";

export const ROUTE_VOIX = "voix";
const CLE = /^[A-Za-z0-9_-]{8,100}$/;
const ID_VOIX = /^[A-Za-z0-9_-]{4,64}$/;
export const AUDIO_TRANSCRIPTION_MAX_MO = 8; // environ 4 min en WAV 16 kHz mono
export const MODELE_TRANSCRIPTION = "@cf/openai/whisper-large-v3-turbo";
export const MODELE_MELOTTS = "@cf/myshell-ai/melotts";
// Prix Workers AI (https://developers.cloudflare.com/workers-ai/platform/pricing/, relevé le 8/12/2026) : whisper
// large v3 turbo 0,00051 $ la minute d'audio, MeloTTS 0,000205 $ la minute ; minutes estimées (WAV 16 kHz mono, 15 car./s).
const coutTranscription = (octets: number) => Math.round((octets / (32000 * 60)) * 0.00051 * 1e6) / 1e6;
const coutMeloTts = (texte: string) => Math.round((texte.length / (15 * 60)) * 0.000205 * 1e6) / 1e6;

const urlElevenLabs = (env: Env) => (env.ELEVENLABS_URL ?? "https://api.elevenlabs.io").replace(/\/$/, "");
const cleElevenLabs = (env: Env) => env.ELEVENLABS_API_KEY ?? (env.ENV === "local" ? "local-sans-cle" : "");

function base64(octets: ArrayBuffer): string {
  const u = new Uint8Array(octets);
  let s = "";
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}

export async function routeListeVoix(env: Env, f: typeof fetch): Promise<Response> {
  const cle = cleElevenLabs(env);
  if (!cle) return echec(503, "pas-ouvert", "Les voix ElevenLabs ne sont pas configurées sur ce service (clé ElevenLabs absente) : la voix gratuite reste disponible.");
  const r = await f(`${urlElevenLabs(env)}/v1/voices`, { headers: { "xi-api-key": cle } }).catch(() => null);
  if (!r?.ok) return echec(502, "elevenlabs", `ElevenLabs ne répond pas (${r?.status ?? "réseau"}).`);
  const j = await r.json() as { voices?: { voice_id: string; name: string; labels?: { language?: string } }[] };
  return json({ voix: (j.voices ?? []).map((v) => ({ id: v.voice_id, nom: v.name, ...(v.labels?.language ? { langue: v.labels.language } : {}) })) });
}

function reponseRejouee(a: Appel, solde: number): Response {
  const r = JSON.parse(a.reponse ?? "{}");
  return json({ ...r, rejoue: true, credits: { debites: a.credits, solde } });
}

export async function routeVoix(env: Env, compte: Compte, corps: unknown, f: typeof fetch): Promise<Response> {
  const c = (corps ?? {}) as { texte?: unknown; voix?: unknown; moteur?: unknown; langue?: unknown; idempotence?: unknown };
  const texte = typeof c.texte === "string" ? c.texte.trim() : "";
  if (!texte) return echec(400, "requete", "texte de la voix manquant");
  if (texte.length > TEXTE_VOIX_MAX) return echec(413, "trop-gros", `voix de ${texte.length} caractères : ${TEXTE_VOIX_MAX} au plus par scène.`);
  const moteur = c.moteur ?? "elevenlabs";
  if (moteur === "melotts") return voixMeloTts(env, compte, texte, String(c.langue ?? "fr").slice(0, 2));
  if (moteur !== "elevenlabs") return echec(400, "requete", `moteur de voix inconnu : ${String(moteur).slice(0, 40)}`);
  const voix = String(c.voix ?? "");
  if (!ID_VOIX.test(voix)) return echec(400, "requete", "identifiant de voix ElevenLabs invalide");
  if (!CLE.test(String(c.idempotence ?? ""))) return echec(400, "requete", "clé d'idempotence manquante ou invalide");
  const cle = String(c.idempotence);
  const cleApi = cleElevenLabs(env);
  if (!cleApi) return echec(503, "pas-ouvert", "Les voix ElevenLabs ne sont pas configurées sur ce service (clé ElevenLabs absente) : la voix gratuite reste disponible.");

  await expirer(env.DB, compte.id);
  const deja = await lireAppel(env.DB, compte.id, cle);
  if (deja?.etat === "en_cours") return echec(409, "en-cours", "cette synthèse est déjà en cours");
  // Déjà faite : rejouée sans refacturer. Déjà échouée (crédits rendus) : la clé est libérée, nouvel essai.
  if (deja?.etat === "fait") return reponseRejouee(deja, (await compteParId(env.DB, compte.id))?.solde ?? compte.solde);
  if (deja?.etat === "echec") await libererCleEchouee(env.DB, compte.id, cle);

  const credits = creditsVoix(texte);
  const cout = coutVoixUsd(texte);
  // Plafond du mois propre aux voix (pas celui d'Anthropic) ; plafond du jour du compte.
  const res = await reserver(env.DB, compte.id, cle, ROUTE_VOIX, credits, { coutReserve: cout, plafondJour: plafondJour(env), plafondMois: plafondElevenLabs(env), routesMois: [ROUTE_VOIX] });
  if (res.etat === "rejoue") {
    if (res.appel.etat === "fait") return reponseRejouee(res.appel, (await compteParId(env.DB, compte.id))?.solde ?? compte.solde);
    return echec(409, "en-cours", "cette synthèse vient d'échouer dans un autre envoi : relancez-la");
  }
  if (res.etat === "en_cours") return echec(409, "en-cours", "cette synthèse est déjà en cours");
  if (res.etat === "plafond-organisation") {
    return echec(503, "plafond-voix", `Le service a atteint son plafond mensuel de voix ElevenLabs (${plafondElevenLabs(env)} $). Aucun crédit n'a été débité. Réessayez le mois prochain.`);
  }
  if (res.etat === "plafond-jour") {
    return echec(429, "plafond-jour", `Plafond de dépense du jour atteint pour ce compte (${plafondJour(env)} $). Aucun crédit n'a été débité. Réessayez demain.`);
  }
  if (res.etat === "insuffisant") return echec(402, "credits", `Crédits insuffisants : ${res.credits} nécessaires, ${res.solde} restants.`, { credits: res.credits, solde: res.solde });

  try {
    const r = await f(`${urlElevenLabs(env)}/v1/text-to-speech/${encodeURIComponent(voix)}/with-timestamps?output_format=mp3_44100_128`, {
      method: "POST",
      headers: { "xi-api-key": cleApi, "content-type": "application/json" },
      body: JSON.stringify({ text: texte, model_id: MODELE_ELEVENLABS }),
    });
    if (!r.ok) throw new Error(`ElevenLabs ${r.status} : ${(await r.text()).slice(0, 200)}`);
    const j = await r.json() as { audio_base64?: string; alignment?: Alignement; normalized_alignment?: Alignement };
    if (!j.audio_base64) throw new Error("ElevenLabs n'a pas rendu d'audio");
    const reponse = { audio: j.audio_base64, format: "mp3", mots: motsDepuisAlignement(j.alignment ?? j.normalized_alignment) };
    if (!(await terminer(env.DB, compte.id, cle, { modele: MODELE_ELEVENLABS, jetons: { entree: texte.length, sortie: 0 }, cout, reponse: JSON.stringify(reponse) }))) {
      return echec(504, "expire", "La synthèse est arrivée après l'expiration de l'appel. Aucun crédit n'a été débité ; relancez-la.");
    }
    return json({ ...reponse, credits: { debites: credits, solde: res.solde } });
  } catch (e) {
    const message = String((e as Error).message ?? e);
    const { solde } = await rembourser(env.DB, compte.id, cle, message);
    return echec(502, "elevenlabs", `ElevenLabs n'a pas répondu (${message.slice(0, 200)}). Crédits rendus (solde : ${solde}).`, { solde, raison: message.slice(0, 200) });
  }
}

// Appel Workers AI suivi au grand livre, sans crédit : limite par heure, plafond du jour du compte, coût noté.
async function workersAi<T>(env: Env, compte: Compte, route: "transcription" | "melotts", limite: number, cout: number, faire: () => Promise<T>): Promise<{ ok: true; valeur: T } | { ok: false; reponse: Response }> {
  // Limite horaire comptée dans la même requête que l'insertion (atomique sous envois simultanés).
  const cle = `${route}-${crypto.randomUUID()}`;
  const res = await reserver(env.DB, compte.id, cle, route, 0, { coutReserve: cout, plafondJour: plafondJour(env), limiteHeure: limite });
  if (res.etat === "limite-heure") return { ok: false, reponse: echec(429, "trop-de-demandes", `Trop de demandes (${limite} par heure) : réessayez dans une heure.`) };
  if (res.etat === "plafond-jour") return { ok: false, reponse: echec(429, "plafond-jour", `Plafond de dépense du jour atteint pour ce compte (${plafondJour(env)} $). Réessayez demain.`) };
  if (res.etat !== "reserve") return { ok: false, reponse: echec(409, "en-cours", "appel refusé, réessayez") };
  try {
    const valeur = await faire();
    await terminer(env.DB, compte.id, cle, { modele: route === "melotts" ? MODELE_MELOTTS : MODELE_TRANSCRIPTION, jetons: { entree: 0, sortie: 0 }, cout, reponse: "" });
    return { ok: true, valeur };
  } catch (e) {
    await rembourser(env.DB, compte.id, cle, String((e as Error).message ?? e), cout);
    throw e;
  }
}

async function voixMeloTts(env: Env, compte: Compte, texte: string, langue: string): Promise<Response> {
  if (!env.AI) return echec(503, "indisponible", "Voix MeloTTS indisponible : Workers AI n'est pas branché sur le service.");
  const ai = env.AI;
  try {
    const r = await workersAi(env, compte, "melotts", LIMITE_HEURE_MELOTTS, coutMeloTts(texte), async () => {
      const s = await ai.run(MODELE_MELOTTS, { prompt: texte, lang: langue }) as { audio?: string } | ArrayBuffer;
      const audio = s instanceof ArrayBuffer ? base64(s) : s?.audio;
      if (!audio) throw new Error("pas d'audio");
      return audio;
    });
    return r.ok ? json({ audio: r.valeur, format: "mp3", mots: [] }) : r.reponse;
  } catch (e) {
    return echec(502, "melotts", `MeloTTS n'a pas répondu (${String((e as Error).message).slice(0, 200)}).`);
  }
}

// Corps lu en flux, arrêté dès qu'il dépasse `max` octets (le content-length annoncé peut mentir).
async function lireBorne(req: Request, max: number): Promise<Uint8Array | null> {
  if (!req.body) return new Uint8Array(0);
  const lecteur = req.body.getReader();
  const morceaux: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await lecteur.read();
    if (done) break;
    n += value.byteLength;
    if (n > max) { await lecteur.cancel(); return null; }
    morceaux.push(value);
  }
  const tout = new Uint8Array(n);
  let o = 0;
  for (const m of morceaux) { tout.set(m, o); o += m.byteLength; }
  return tout;
}

export async function routeTranscrire(env: Env, compte: Compte, req: Request): Promise<Response> {
  if (!env.AI) return echec(503, "indisponible", "Transcription de repli indisponible : Workers AI n'est pas branché sur le service.");
  const ai = env.AI;
  const max = AUDIO_TRANSCRIPTION_MAX_MO * 1024 * 1024;
  const trop = () => echec(413, "trop-gros", `audio de plus de ${AUDIO_TRANSCRIPTION_MAX_MO} Mo : envoyez un WAV 16 kHz mono (4 min au plus).`);
  const annonce = req.headers.get("content-length");
  if (annonce === null || !/^\d+$/.test(annonce)) return echec(411, "longueur", "en-tête content-length exigé");
  if (Number(annonce) > max) return trop();
  const audio = await lireBorne(req, max);
  if (!audio) return trop();
  if (!audio.byteLength) return echec(400, "requete", "audio manquant");
  const url = new URL(req.url);
  const langue = (url.searchParams.get("langue") ?? "fr").slice(0, 2);
  const amorce = url.searchParams.get("amorce")?.slice(0, 200);
  try {
    const r = await workersAi(env, compte, "transcription", LIMITE_HEURE_TRANSCRIPTION, coutTranscription(audio.byteLength), async () =>
      motsWorkersAi(((await ai.run(MODELE_TRANSCRIPTION, { audio: base64(audio.buffer as ArrayBuffer), language: langue, ...(amorce ? { initial_prompt: amorce } : {}) })) ?? {}) as Parameters<typeof motsWorkersAi>[0]));
    return r.ok ? json({ mots: r.valeur }) : r.reponse;
  } catch (e) {
    return echec(502, "transcription", `Workers AI n'a pas répondu (${String((e as Error).message).slice(0, 200)}).`);
  }
}
