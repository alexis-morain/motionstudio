// Voix off d'un projet sur l'interface de stockage (lot W6) : le pendant de voixDuFilm (src/voix/voix.ts) pour le
// studio web. Une interface de synthèse commune, plusieurs réalisations : ElevenLabs ou MeloTTS par le service
// (`syntheseService`), Piper dans la page (src/web/piper.ts). Mêmes règles que sur le Mac : un fichier par texte dit,
// nommé par l'empreinte de « moteur|voix|texte dit » (lexique appliqué), durée reportée, scènes allongées, mots des
// sous-titres en cache à côté de la voix. Pur : navigateur et Bun (conversion audio et durée injectées).
import { preparerFilm, sansCodes } from "../film/preparation";
import type { Film } from "../film/schema";
import { storyboardMarkdown } from "../storyboard/markdown";
import { lireJson, type Stockage } from "../stockage/stockage";
import { motsDeVoixProjet, type Ecouteur } from "./ecoute";
import { appliquerLexique, avecPrononciations, lireLexique, type Lexique } from "./prononciation-pure";
import type { Mot } from "./recaler";
import { dureeWav } from "../son/wav";
import { coutVoixUsd, creditsVoix, MODELE_ELEVENLABS } from "./elevenlabs";
import { noterCoutProjet } from "../stockage/couts";
import { messageService } from "../i18n/erreurs-service";

export type MoteurVoix = NonNullable<Film["voixOff"]>["moteur"];
export type VoixSynthetisee = { audio: Blob; mots?: Mot[] };
export interface Synthese {
  readonly moteur: MoteurVoix;
  /** `idempotence` : la même pour le même texte, pour qu'un nouvel essai ne repaie pas une synthèse déjà faite. */
  synthetiser(texte: string, voix: string, o: { langue: string; idempotence: string; signal?: AbortSignal }): Promise<VoixSynthetisee>;
}

export class ErreurSynthese extends Error {
  constructor(message: string, readonly statut?: number) { super(message); }
}

/** ElevenLabs (crédits) ou MeloTTS (gratuit) par le service : POST /v1/voix, session exigée. */
export function syntheseService(service: string, session: string, moteur: "elevenlabs" | "melotts", f: typeof fetch = (...a) => fetch(...a)): Synthese {
  return {
    moteur: moteur === "elevenlabs" ? "elevenlabs" : "gratuite",
    async synthetiser(texte, voix, o) {
      const r = await f(`${service.replace(/\/$/, "")}/v1/voix`, {
        method: "POST", signal: o.signal,
        headers: { authorization: `Bearer ${session}`, "content-type": "application/json" },
        body: JSON.stringify({ texte, voix, moteur, langue: o.langue, idempotence: o.idempotence }),
      });
      const j = await r.json().catch(() => ({})) as { audio?: string; format?: string; mots?: Mot[]; erreur?: { message?: string } };
      if (!r.ok || !j.audio) throw new ErreurSynthese(r.ok ? `synthèse refusée (${r.status})` : messageService(j, r.status, `synthèse refusée (${r.status})`), r.status);
      const octets = Uint8Array.from(atob(j.audio), (c) => c.charCodeAt(0));
      return { audio: new Blob([octets], { type: j.format === "wav" ? "audio/wav" : "audio/mpeg" }), mots: j.mots?.length ? j.mots : undefined };
    },
  };
}

async function sha1(texte: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-1", new TextEncoder().encode(texte)));
  return [...h].map((x) => x.toString(16).padStart(2, "0")).join("");
}

// Fichier d'une voix : empreinte de « moteur|voix|texte dit » (lexique appliqué), comme sur le Mac (voix.ts).
export async function fichierVoix(moteur: string, voix: string, dit: string): Promise<string> {
  return `voix/${(await sha1(`${moteur}|${voix}|${dit}`)).slice(0, 12)}.wav`;
}

async function langueEtLexique(s: Stockage, projet: string, texteLexique?: string): Promise<{ langue: string; lexique: Lexique }> {
  const p = await lireJson<{ langue?: string }>(s, projet, "projet.json");
  const e = await lireJson<{ langue?: string }>(s, projet, "etude.json");
  const langue = String(p?.langue ?? e?.langue ?? "fr").slice(0, 2);
  return { langue, lexique: langue === "fr" && texteLexique ? avecPrononciations(lireLexique(texteLexique)) : [] };
}

/**
 * Ce que voixDuProjet fera vraiment : voix à synthétiser (fichier attendu d'après moteur|voix|texte dit absent, même si
 * la scène porte un ancien voix.fichier), leur coût en crédits (ElevenLabs seulement), et s'il manque des mots de
 * sous-titres. Sert à annoncer le coût avant un rendu (retour du checker W6).
 */
export async function voixAFaireProjet(s: Stockage, projet: string, f: Pick<Film, "voixOff" | "scenes" | "sousTitres">, texteLexique?: string) {
  const r = f.voixOff;
  if (!r) return { aSynthetiser: 0, credits: 0, motsManquants: false };
  const { lexique } = await langueEtLexique(s, projet, texteLexique);
  const presents = new Set((await s.lister(projet)).map((x) => x.chemin));
  let aSynthetiser = 0;
  let credits = 0;
  let motsManquants = false;
  for (const sc of f.scenes) {
    if (!sc.voix?.texte) continue;
    const dit = appliquerLexique(sc.voix.texte, lexique);
    const fichier = await fichierVoix(r.moteur, r.voix, dit);
    if (!presents.has(fichier)) {
      aSynthetiser++;
      if (r.moteur === "elevenlabs") credits += creditsVoix(dit);
    }
    if (f.sousTitres && (sc.voix.fichier !== fichier || !sc.voix.mots?.length)) motsManquants = true;
  }
  return { aSynthetiser, credits, motsManquants };
}

export type OptionsVoixProjet = {
  synthese: (moteur: MoteurVoix) => Synthese;
  /** Audio rendu par la synthèse → WAV 48 kHz mono et sa durée (secondes). Navigateur : décodage Web Audio. */
  versWav: (audio: Blob) => Promise<{ wav: Blob; duree: number }>;
  ecouteur?: Ecouteur;
  lexique?: string; // contenu de prononciation.txt (appliqué au texte dit en français)
  reglage?: Film["voixOff"];
  progres?: (fait: number, total: number) => void;
  signal?: AbortSignal;
};

/** Synthétise les voix manquantes du storyboard, ajoute les mots des sous-titres, réécrit le storyboard. */
export async function voixDuProjet(s: Stockage, projet: string, o: OptionsVoixProjet): Promise<{ film: Film; synthetisees: number; sansMots: number }> {
  const brut = await lireJson<Record<string, unknown>>(s, projet, "storyboard.json");
  if (!brut) throw new ErreurSynthese("pas de storyboard dans ce projet");
  if (o.reglage) brut.voixOff = o.reglage;
  const { film: f } = preparerFilm(brut);
  const r = f.voixOff;
  if (!r) throw new ErreurSynthese("voix off désactivée : choisis une voix d'abord");
  const { langue, lexique } = await langueEtLexique(s, projet, o.lexique);
  const synthese = o.synthese(r.moteur);
  const presents = new Set((await s.lister(projet)).map((x) => x.chemin));
  const aDire = f.scenes.filter((sc) => sc.voix?.texte).length;
  let synthetisees = 0;
  let sansMots = 0;
  let fait = 0;
  const scenes = [];
  for (const sc of f.scenes) {
    if (!sc.voix?.texte) { scenes.push(sc); continue; }
    const dit = appliquerLexique(sc.voix.texte, lexique);
    const relatif = await fichierVoix(r.moteur, r.voix, dit);
    const cle = relatif.slice(5, -4);
    let motsConnus: Mot[] | undefined;
    let duree: number;
    if (!presents.has(relatif)) {
      const v = await synthese.synthetiser(dit, r.voix, { langue, idempotence: `voix-${cle}-${r.moteur}`, signal: o.signal });
      const w = await o.versWav(v.audio);
      await s.ecrire(projet, relatif, w.wav);
      // Voix payée par le service (lot 0.5) : coût au prix du caractère, le même que celui que note le service.
      if (r.moteur === "elevenlabs") await noterCoutProjet(s, projet, { quoi: `voix ${dit.length} caractères`, poste: "voix", fournisseur: `service:${MODELE_ELEVENLABS}`, cout: coutVoixUsd(dit), devise: "USD" });
      duree = w.duree;
      motsConnus = v.mots;
      synthetisees++;
    } else {
      const existant = (await s.lire(projet, relatif))!;
      duree = dureeWav(new Uint8Array(await existant.arrayBuffer())) ?? (await o.versWav(existant)).duree;
    }
    let mots: Mot[] | undefined;
    if (f.sousTitres) {
      try {
        mots = await motsDeVoixProjet(s, projet, { texte: sc.voix.texte, fichier: relatif, sortie: `voix/${cle}.mots.json`, duree, langue, ecouteur: o.ecouteur, motsConnus });
      } catch (err) {
        // Sans oreille ni temps donnés : la voix est gardée, les sous-titres de cette scène attendent.
        if (!(err instanceof Error) || !/aucune transcription/.test(err.message)) throw err;
        sansMots++;
      }
    }
    scenes.push({ ...sc, voix: { texte: sc.voix.texte, fichier: relatif, duree, ...(mots ? { mots } : {}) } });
    o.progres?.(++fait, aDire);
  }
  const { film: final, ajustements } = preparerFilm({ ...f, voixOff: r, scenes });
  const propre = sansCodes(final);
  await s.ecrire(projet, "storyboard.json", JSON.stringify(propre, null, 2));
  await s.ecrire(projet, "STORYBOARD.md", storyboardMarkdown(propre, ajustements));
  return { film: propre, synthetisees, sansMots };
}
