// Voix et sous-titres du studio web (lot W6), faits dans la page : synthèse par le service (ElevenLabs, si un service est branché) ou
// voix gratuite (réglage de src/voix/gratuite.ts, vide tant qu'Alexis n'a pas choisi), mots des sous-titres par whisper
// en WebGPU, Workers AI en repli, puis film.srt et film.vtt. Le service est celui de la connexion (même réglage que la
// sauvegarde : adresse et session).
import { preferences } from "../../src/preferences-commun";
import lexique from "../../src/voix/prononciation.txt?raw";
import type { Film } from "../../src/film/schema";
import { fichiersSousTitres } from "../../src/film/sous-titres-film";
import { stockageOpfs } from "../../src/stockage/opfs";
import type { Stockage } from "../../src/stockage/stockage";
import { ecouteurAvecRepli, ecouteurService, type Ecouteur } from "../../src/voix/ecoute";
import { ErreurVoix, reglageVoixGratuite, voixPiper, VOIX_GRATUITE } from "../../src/voix/gratuite";
import { syntheseService, voixAFaireProjet, voixDuProjet, type MoteurVoix, type Synthese } from "../../src/voix/voix-projet";
import { versWav } from "../../src/web/audio";
import { ecouteurWhisperWebGpu } from "../../src/web/whisper";
import { lireReglageSauvegarde, programmerSauvegarde } from "./web";
import { tx } from "./i18n";
import { preparerFilm } from "../../src/film/preparation";
import { lireTexte } from "../../src/stockage/stockage";

const SANS_SERVICE = "Les voix ElevenLabs demandent un service hébergé par toi : règle-le dans Réglages › Service.";

export type ProgresVoix = { etape: string; progression: number };
const signaler = (p: ProgresVoix | null) => dispatchEvent(new CustomEvent("ms-voix", { detail: p }));

/** L'oreille du studio web : whisper dans la page, puis le service en repli (audio envoyé en WAV 16 kHz). */
export function oreilleWeb(): Ecouteur {
  const whisper = ecouteurWhisperWebGpu({ progres: (p) => signaler({ etape: p.etape === "telechargement" ? "téléchargement de whisper" : "transcription", progression: p.progression }) });
  const c = lireReglageSauvegarde();
  if (!c) return whisper;
  const service = ecouteurService(c.service, c.session);
  const repli: Ecouteur = { nom: service.nom, ecouter: async (audio, o) => service.ecouter((await versWav(audio, 16000)).wav, o) };
  return ecouteurAvecRepli(whisper, repli);
}

function synthese(moteur: MoteurVoix): Synthese {
  const c = lireReglageSauvegarde();
  if (moteur === "mac") throw new ErreurVoix("Les voix du Mac sont dans l'app de bureau seulement : choisis une voix ElevenLabs ou la voix gratuite.");
  if (moteur === "elevenlabs") {
    if (!c) throw new ErreurVoix(SANS_SERVICE);
    return syntheseService(c.service, c.session, "elevenlabs");
  }
  const r = reglageVoixGratuite();
  if (r.moteur === "melotts") {
    if (!c) throw new ErreurVoix("Cette voix gratuite demande un service hébergé par toi : règle-le dans Réglages › Service.");
    return syntheseService(c.service, c.session, "melotts");
  }
  return {
    moteur: "gratuite",
    async synthetiser(texte, _voix, o) {
      const { synthesePiper } = await import("../../src/web/piper");
      // Téléchargement et chargement du modèle seulement : la progression des scènes (« voix ») reste celle de voixDuProjet.
      const progres = (p: { etape: string; progression: number }) => { if (p.etape !== "synthese") signaler({ etape: p.etape === "telechargement" ? "téléchargement de la voix" : "chargement de la voix", progression: p.progression }); };
      return synthesePiper(voixPiper(r, o.langue), { progres }).synthetiser(texte, _voix, o);
    },
  };
}

/** Écrit film.srt et film.vtt quand le film est sous-titré et a des mots datés. */
export async function ecrireSousTitresWeb(s: Stockage, nom: string, film: Film) {
  if (!film.sousTitres) return;
  const st = fichiersSousTitres(film);
  if (!st) return;
  await s.ecrire(nom, "film.srt", st.srt);
  await s.ecrire(nom, "film.vtt", st.vtt);
}

export async function genererVoixWeb(nom: string, voixOff?: Film["voixOff"], o: { confirme?: boolean } = {}) {
  const s = stockageOpfs();
  // Voix ElevenLabs payantes : crédits annoncés et acceptés avant la synthèse (finitions web), comme au rendu.
  if (!o.confirme) {
    const brut = await lireTexte(s, nom, "storyboard.json");
    const film = brut ? preparerFilm(JSON.parse(brut)).film : null;
    const { credits } = film ? await voixAFaireProjet(s, nom, { ...film, voixOff: voixOff ?? film.voixOff }, lexique) : { credits: 0 };
    if (credits && !confirm(tx().couts.voix(credits))) throw new Error("Synthèse annulée.");
  }
  signaler({ etape: "voix", progression: 0 });
  try {
    const r = await voixDuProjet(s, nom, {
      synthese, versWav: (a) => versWav(a, 48000), ecouteur: oreilleWeb(), lexique, reglage: voixOff ?? undefined,
      progres: (fait, total) => signaler({ etape: "voix", progression: fait / Math.max(1, total) }),
    });
    await ecrireSousTitresWeb(s, nom, r.film);
    programmerSauvegarde(nom, 0);
    return r;
  } finally {
    signaler(null);
  }
}

export async function listeVoixWeb() {
  const c = lireReglageSauvegarde();
  let elevenlabs: { id: string; nom: string }[] = [];
  if (c) {
    const r = await fetch(`${c.service.replace(/\/$/, "")}/v1/voix`, { headers: { authorization: `Bearer ${c.session}` } }).catch(() => null);
    if (r?.ok) elevenlabs = ((await r.json()) as { voix: { id: string; nom: string }[] }).voix;
  }
  return { mac: [], elevenlabs, gratuite: VOIX_GRATUITE !== null, service: !!c, ...(preferences().voix ? { defaut: preferences().voix } : {}) };
}
