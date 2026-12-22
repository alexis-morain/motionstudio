// Fournisseur de médias générés (lot 5.4) : une image ou un plan vidéo court depuis un prompt. Même mécanique que la
// musique (appel treg, plafond d'appel en en-tête X-Treg-Route-Max-Cost), le fournisseur reste derrière une interface.
// Choix faits le 7/12 dans le catalogue treg (treg catalog get …) :
//  - image : reapi.image-gen.gemini-3-pro-image (Gemini 3 Pro Image), 0,03 $ l'image, 100 % de réussite sur 251 000
//    appels, tous les formats (1:1, 4:5, 16:9, 9:16), asynchrone (--await), réponse output.image_urls (JPEG 1K).
//    Moins cher : flux-schnell à 0,003 $, écarté (qualité d'image trop faible pour une scène de film).
//  - plan : replicate.video-gen.seedance-1-lite en 480p, 0,018 $ la seconde (5 s = 0,09 $). Le 720p coûte le double :
//    3 candidats de 5 s à 0,18 $ feraient 0,54 $, au-delà du plafond de 0,50 €. Veo 3.1 Lite (0,03 $/s) et Seedance 2.5
//    (0,10 $/s au mieux) sont plus chers.
// Version publique (lot 0.5) : le service MotionStudio, qui appelle Gemini Nano Banana 3 (0,0336 $ l'image 1K, prix
// direct relevé le 9/12) et Seedance 1 lite sur Replicate avec ses clés et débite des crédits (fournisseurMediaParDefaut).
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { basename, dirname } from "node:path";
import { modePublic } from "../forfait/cle";
import { cleDuJour, type ClientMediasService } from "../fournisseurs/client-service";
import { coutImagesUsd as coutImagesDirectUsd, coutPlanUsd as coutPlanDirectUsd, IMAGES_PAR_APPEL_MAX } from "../fournisseurs/medias-commun";
import { clientServiceDuMoteur } from "../musique/fournisseur";

export type { FormatMedia } from "../fournisseurs/medias-commun";
import type { FormatMedia } from "../fournisseurs/medias-commun";

export type DemandeImage = {
  prompt: string;
  format: FormatMedia;
  n: number;
  /** Préfixe de chemin sans extension : le fournisseur écrit `${racine}-${k}.${ext}` (k à partir de `depuis`). */
  racine: string;
  depuis?: number;
};
export type DemandePlan = { prompt: string; format: FormatMedia; duree: number; n: number; racine: string; depuis?: number };

export type MediasGeneres = {
  fichiers: string[];
  /** Coût réel ou prix catalogue, en euros. */
  cout: number;
  fournisseur: string;
};

export interface FournisseurMedia {
  nom: string;
  /** Prix prévu en euros, pour vérifier le plafond AVANT l'appel. */
  prixImage(n: number): number;
  prixPlan(duree: number, n: number): number;
  genererImage(demande: DemandeImage): Promise<MediasGeneres>;
  genererPlan(demande: DemandePlan): Promise<MediasGeneres>;
}

/**
 * Taux du 7/12/2026, volontairement un peu haut (l'euro vaut environ 1,17 $, soit 0,86 €/$) : le plafond reste
 * prudent. Les prix catalogue sont en dollars, couts.json du poste « images » en euros.
 */
export const TAUX_USD_EUR = 0.92;

export const OUTIL_IMAGE = { id: "reapi.image-gen.gemini-3-pro-image", modele: "gemini-3-pro-image-preview", coutUsd: 0.034 /* plafond catalogue */ };
export const OUTIL_PLAN = { id: "replicate.video-gen.seedance-1-lite", resolution: "480p", coutUsdParSeconde: 0.018 };

export { DUREE_PLAN_MAX, DUREE_PLAN_MIN, dureePlanValide, RATIO_PLAN } from "../fournisseurs/medias-commun";
import { dureePlanValide, RATIO_PLAN } from "../fournisseurs/medias-commun";

export const usdVersEur = (usd: number): number => usd * TAUX_USD_EUR;

export function coutImageUsd(n: number): number {
  return OUTIL_IMAGE.coutUsd * n;
}
export function coutPlanUsd(duree: number, n: number): number {
  return OUTIL_PLAN.coutUsdParSeconde * dureePlanValide(duree) * n;
}


export function commandeImage(prompt: string, format: FormatMedia, plafondAppel: number): string[] {
  return [
    "treg", "--json", "call", OUTIL_IMAGE.id,
    "--method", "POST",
    "-H", `X-Treg-Route-Max-Cost: ${plafondAppel}`,
    "--data", JSON.stringify({ model: OUTIL_IMAGE.modele, prompt, size: format, resolution: "1K" }),
    "--await", "--timeout", "300",
  ];
}

export function commandePlan(prompt: string, format: FormatMedia, duree: number, plafondAppel: number): string[] {
  return [
    "treg", "--json", "call", OUTIL_PLAN.id,
    "--method", "POST",
    "-H", `X-Treg-Route-Max-Cost: ${plafondAppel}`,
    "--data", JSON.stringify({ input: { prompt, duration: dureePlanValide(duree), resolution: OUTIL_PLAN.resolution, aspect_ratio: RATIO_PLAN[format] } }),
    "--await", "--timeout", "600",
  ];
}

/** Réponse reapi : `output.image_urls`, une URL par image (une seule par requête). */
export function extraireUrlImage(rep: unknown): string {
  const r = rep as { status?: string; output?: { image_urls?: unknown } };
  const u = Array.isArray(r?.output?.image_urls) ? r.output!.image_urls.find((x) => typeof x === "string") : undefined;
  if (!u) throw new Error(`le fournisseur d'images n'a renvoyé aucune image (statut ${r?.status ?? "inconnu"})`);
  return u as string;
}

/** Réponse Replicate : `output` est une URL ou une liste d'URL. */
export function extraireUrlPlan(rep: unknown): string {
  const o = (rep as { output?: unknown })?.output;
  const u = typeof o === "string" ? o : Array.isArray(o) ? o.find((x) => typeof x === "string") : undefined;
  if (!u) throw new Error("le fournisseur de plans n'a renvoyé aucune vidéo");
  return u as string;
}

export function extensionDe(url: string, defaut: string): string {
  const m = /\.([a-z0-9]{3,4})(?:\?|#|$)/i.exec(new URL(url).pathname + "");
  return m ? m[1].toLowerCase() : defaut;
}

export type Dependances = {
  /** Lance une commande, renvoie la sortie standard (JSON de treg). */
  lancer?: (cmd: string[]) => Promise<string>;
  /** Télécharge une URL vers un fichier. */
  telecharger?: (url: string, fichier: string) => Promise<void>;
};

async function lancerTreg(cmd: string[]): Promise<string> {
  const p = Bun.spawn(cmd, { stdout: "pipe", stderr: "pipe" });
  const [sortie, erreur, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  if (code !== 0) throw new Error(`treg a échoué (code ${code}) : ${(erreur || sortie).slice(0, 300)}`);
  return sortie;
}

async function telechargerHttp(url: string, fichier: string): Promise<void> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`téléchargement impossible (${r.status}) : ${url}`);
  mkdirSync(dirname(fichier), { recursive: true });
  writeFileSync(fichier, Buffer.from(await r.arrayBuffer()));
}

export function fournisseurMediaTreg(deps: Dependances = {}): FournisseurMedia {
  const lancer = deps.lancer ?? lancerTreg;
  const telecharger = deps.telecharger ?? telechargerHttp;
  return {
    nom: "treg:gemini-3-pro-image+seedance-1-lite",
    prixImage: (n) => usdVersEur(coutImageUsd(n)),
    prixPlan: (duree, n) => usdVersEur(coutPlanUsd(duree, n)),
    async genererImage(d) {
      const fichiers: string[] = [];
      for (let k = 0; k < d.n; k++) {
        const rep = JSON.parse(await lancer(commandeImage(d.prompt, d.format, OUTIL_IMAGE.coutUsd)));
        const url = extraireUrlImage(rep);
        const f = `${d.racine}-${(d.depuis ?? 1) + k}.${extensionDe(url, "jpg")}`;
        await telecharger(url, f);
        if (!existsSync(f)) throw new Error(`image non écrite : ${f}`);
        fichiers.push(f);
      }
      // Prix catalogue par image réussie (treg ne renvoie pas le montant dans la réponse de ce fournisseur).
      return { fichiers, cout: usdVersEur(0.03 * fichiers.length), fournisseur: "gemini-3-pro-image" };
    },
    async genererPlan(d) {
      const fichiers: string[] = [];
      for (let k = 0; k < d.n; k++) {
        const rep = JSON.parse(await lancer(commandePlan(d.prompt, d.format, d.duree, coutPlanUsd(d.duree, 1))));
        const url = extraireUrlPlan(rep);
        const f = `${d.racine}-${(d.depuis ?? 1) + k}.brut.${extensionDe(url, "mp4")}`;
        await telecharger(url, f);
        fichiers.push(f);
      }
      return { fichiers, cout: usdVersEur(coutPlanUsd(d.duree, fichiers.length)), fournisseur: "seedance-1-lite" };
    },
  };
}

const EXTENSIONS: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/**
 * Lot interrompu : ce qui a déjà été livré (et payé) avant l'erreur. L'appelant note son coût dans couts.json avant de
 * relancer l'erreur, pour que couts.json reste égal à ce que le service a débité (retour du checker, lot 0.5).
 */
export class ErreurLotPartiel extends Error {
  constructor(readonly cause: unknown, readonly deja: MediasGeneres) {
    super(String((cause as Error)?.message ?? cause));
  }
}

/**
 * Images et plans par le service MotionStudio (version publique). Clé d'idempotence tirée du nom des fichiers
 * (empreinte et numéro) : un lot relancé après une panne n'est pas payé deux fois, un nouveau lot l'est.
 */
export function fournisseurMediaService(client: ClientMediasService): FournisseurMedia {
  return {
    nom: "service:gemini-nano-banana-3+seedance-1-lite",
    prixImage: (n) => usdVersEur(coutImagesDirectUsd(n)),
    prixPlan: (duree, n) => usdVersEur(coutPlanDirectUsd(duree) * n),
    async genererImage(d) {
      const fichiers: string[] = [];
      let cout = 0;
      let modele = "";
      const depuis = d.depuis ?? 1;
      for (let fait = 0; fait < d.n; ) {
        const n = Math.min(IMAGES_PAR_APPEL_MAX, d.n - fait);
        const r = await client.images({ prompt: d.prompt, format: d.format, n, idempotence: cleDuJour(`images-${basename(d.racine)}-${depuis + fait}-${n}`) })
          .catch((e) => { throw fichiers.length ? new ErreurLotPartiel(e, { fichiers: [...fichiers], cout: usdVersEur(cout), fournisseur: `service:${modele}` }) : e; });
        for (const i of r.images) {
          const f = `${d.racine}-${depuis + fichiers.length}.${EXTENSIONS[i.mime] ?? "jpg"}`;
          mkdirSync(dirname(f), { recursive: true });
          writeFileSync(f, i.octets);
          fichiers.push(f);
        }
        cout += r.cout;
        modele = r.modele;
        fait += n;
      }
      return { fichiers, cout: usdVersEur(cout), fournisseur: `service:${modele}` };
    },
    async genererPlan(d) {
      const fichiers: string[] = [];
      let cout = 0;
      let modele = "";
      for (let k = 0; k < d.n; k++) {
        const numero = (d.depuis ?? 1) + k;
        const r = await client.plan({ prompt: d.prompt, format: d.format, duree: dureePlanValide(d.duree), idempotence: cleDuJour(`plan-${basename(d.racine)}-${numero}`) })
          .catch((e) => { throw fichiers.length ? new ErreurLotPartiel(e, { fichiers: [...fichiers], cout: usdVersEur(cout), fournisseur: `service:${modele}` }) : e; });
        const f = `${d.racine}-${numero}.brut.mp4`;
        mkdirSync(dirname(f), { recursive: true });
        writeFileSync(f, r.octets);
        fichiers.push(f);
        cout += r.cout;
        modele = r.modele;
      }
      return { fichiers, cout: usdVersEur(cout), fournisseur: `service:${modele}` };
    },
  };
}

/** treg en mode local d'Alexis, le service en version publique. */
export function fournisseurMediaParDefaut(env: Record<string, string | undefined> = process.env): FournisseurMedia {
  return modePublic(env) ? fournisseurMediaService(clientServiceDuMoteur(env)) : fournisseurMediaTreg();
}
