// Voix gratuite dans le studio local (app de bureau, lot 0.6) : Piper tourne dans la fenêtre, comme dans le studio web,
// mais les fichiers vivent sur le disque du moteur. Étapes : demander au moteur ce qu'il y a à dire (clé et texte dit,
// lexique appliqué), synthétiser ce qui manque, déposer chaque WAV 48 kHz mono sous voix/<clé>.wav, puis lancer le
// travail « voix » du moteur, qui relit les durées, date les mots des sous-titres (whisper-cli) et réécrit le storyboard.
import type { Film } from "../../src/film/schema";
import { reglageVoixGratuite, voixPiper, ErreurVoix } from "../../src/voix/gratuite";
import { versWav } from "../../src/web/audio";
import { avecJeton } from "./api";

const signaler = (p: { etape: string; progression: number } | null) => dispatchEvent(new CustomEvent("ms-voix", { detail: p }));

async function lire<T>(chemin: string, init?: RequestInit): Promise<T> {
  const r = await fetch(chemin, avecJeton(init));
  const corps = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(corps.erreur ?? `erreur ${r.status}`);
  return corps as T;
}

export async function voixGratuiteLocale(nom: string, voixOff: Film["voixOff"]) {
  const reglage = reglageVoixGratuite();
  if (reglage.moteur !== "piper") throw new ErreurVoix("La voix gratuite de cette version passe par le service : utilise le studio web.");
  const voix = voixOff ?? { moteur: "gratuite" as const, voix: "defaut" };
  signaler({ etape: "voix", progression: 0 });
  try {
    const plan = await lire<{ langue: string; voix: { cle: string; dit: string; present: boolean }[] }>(`/api/films/${nom}/voix-a-dire?voix=${encodeURIComponent(`${voix.moteur}:${voix.voix}`)}`);
    const { synthesePiper } = await import("../../src/web/piper");
    const progres = (p: { etape: string; progression: number }) => { if (p.etape !== "synthese") signaler({ etape: p.etape === "telechargement" ? "téléchargement de la voix" : "chargement de la voix", progression: p.progression }); };
    const piper = synthesePiper(voixPiper(reglage, plan.langue), { progres });
    const aFaire = plan.voix.filter((v) => !v.present);
    let fait = 0;
    for (const v of aFaire) {
      const { audio } = await piper.synthetiser(v.dit, voix.voix, { langue: plan.langue, idempotence: v.cle });
      const { wav } = await versWav(audio, 48000);
      await lire(`/api/films/${nom}/voix/${v.cle}.wav`, { method: "PUT", headers: { "content-type": "audio/wav" }, body: wav });
      signaler({ etape: "voix", progression: ++fait / aFaire.length });
    }
  } finally {
    signaler(null);
  }
  return lire(`/api/films/${nom}/voix`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ voixOff: voix }) });
}
