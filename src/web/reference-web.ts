// Film de référence dans le studio web (lot W8, décision W-6). Deux entrées, un même enchaînement :
//   par lien      le service télécharge la vidéo par yt-dlp dans un conteneur (POST /v1/reference, service/src/reference.ts),
//                 la garde 24 h en R2 ; ici elle est copiée dans le projet (OPFS, reference/reference.mp4)
//   par fichier   le client importe sa vidéo (repli, aussi proposé quand le lien échoue)
// puis, comme `ms reference` au Mac (src/reference/integrer.ts) : plans détectés (page, src/web/plans-web.ts), images clés
// rangées dans reference/images/, fiche de style par Claude (ficheProjet) écrite dans reference/. Pur : stockage, fetch,
// détection et conversion passés en paramètre, donc testable sous Bun.
import { verifierSansCle } from "../claude/garde-cle";
import { messageService } from "../i18n/erreurs-service";
import { TAILLE_REFERENCE_MAX_MO } from "../reference/echecs";
import type { Fiche } from "../reference/fiche";
import type { PlanImage } from "../reference/plans";
import type { Stockage } from "../stockage/stockage";
import { ficheProjet, type ContexteClaude } from "./claude-projet";
import { ErreurVideoReference, type DetectionPlans } from "./plans-web";
import type { Journal } from "./projet-web";

export const VIDEO_REFERENCE = "reference/reference.mp4";
export const SANS_SERVICE_REFERENCE = "Le film de référence par lien demande un service hébergé par toi (Réglages › Service) : importe plutôt le fichier de la vidéo.";

export class ErreurReferenceWeb extends Error {
  constructor(readonly code: string, message: string) { super(message); this.name = "ErreurReferenceWeb"; }
}

export type ContexteTelechargement = { s: Stockage; nom: string; service: string; session: string; journal: Journal; fetch?: typeof fetch };
type ReponseReference = { id: string; fichier: string; taille: number; duree: number; secondes: number; credits?: { debites: number; solde: number }; rejoue?: boolean };

const idReference = (nom: string) => `ref-${nom.slice(0, 40).replace(/[^A-Za-z0-9_-]/g, "-")}-${crypto.randomUUID().slice(0, 8)}`;

/** Le service télécharge le lien ; la vidéo est copiée dans le projet (reference/reference.mp4) et rendue. */
export async function telechargerReference(c: ContexteTelechargement, lien: string): Promise<Blob> {
  const f = c.fetch ?? fetch;
  const base = c.service.replace(/\/$/, "");
  const entetes = { authorization: `Bearer ${c.session}`, "content-type": "application/json" };
  const corps = JSON.stringify({ url: lien, idempotence: idReference(c.nom) });
  verifierSansCle(entetes, corps);
  c.journal(`téléchargement de ${lien} par le service (yt-dlp)…`);
  let r: Response;
  try {
    r = await f(`${base}/v1/reference`, { method: "POST", headers: entetes, body: corps });
  } catch (e) {
    throw new ErreurReferenceWeb("reseau", `Le service Motion Studio ne répond pas (${String((e as Error).message).slice(0, 120)}) : vérifie la connexion, puis relance.`);
  }
  const j = await r.json().catch(() => ({})) as ReponseReference & { erreur?: { code?: string; message?: string } };
  if (!r.ok) throw new ErreurReferenceWeb(j.erreur?.code ?? "service", messageService(j, r.status, `téléchargement refusé par le service (erreur ${r.status})`));
  if (typeof j.id !== "string" || j.fichier !== "reference.mp4") throw new ErreurReferenceWeb("service", "réponse du service illisible (référence)");
  c.journal(`  vidéo téléchargée en ${j.secondes} s (${Math.round(j.taille / 1048576 * 10) / 10} Mo, ${Math.round(j.duree)} s de film) ; copie dans le projet…`);
  const g = await f(`${base}/v1/reference/${encodeURIComponent(j.id)}/reference.mp4`, { headers: { authorization: `Bearer ${c.session}` } });
  if (!g.ok) throw new ErreurReferenceWeb("fichier", "vidéo de référence introuvable : relance le téléchargement");
  const video = await g.blob();
  await c.s.ecrire(c.nom, VIDEO_REFERENCE, video);
  return video;
}

export type OutilsReference = {
  detecter: (video: Blob) => Promise<DetectionPlans>;
  /** Conversion d'un fichier que la page ne sait pas lire en MP4 H.264 (WebCodecs, src/web/convertir-video.ts). */
  convertir?: (fichier: Blob) => Promise<Blob>;
};

/** Fichier importé (repli, ou lien refusé) : posé dans le projet tel quel ; plus de 150 Mo : refusé. */
export async function poserFichierReference(c: { s: Stockage; nom: string; journal: Journal }, fichier: Blob): Promise<Blob> {
  if (fichier.size > TAILLE_REFERENCE_MAX_MO * 1048576) throw new ErreurReferenceWeb("trop-long", `La vidéo de référence dépasse ${TAILLE_REFERENCE_MAX_MO} Mo : coupe-la, ou importe un extrait.`);
  c.journal("vidéo importée : copie dans le projet…");
  await c.s.ecrire(c.nom, VIDEO_REFERENCE, fichier);
  return fichier;
}

/** Plans, images clés rangées dans le projet, fiche de style par Claude. */
export async function fichePourReference(c: ContexteClaude, detection: DetectionPlans): Promise<Fiche> {
  const plans: PlanImage[] = [];
  for (const [i, p] of detection.plans.entries()) {
    const image = `reference/images/plan-${i + 1}.jpg`;
    await c.s.ecrire(c.nom, image, detection.images[i]);
    plans.push({ ...p, image });
  }
  c.journal?.(`référence : ${plans.length} plan(s) détecté(s) sur ${Math.round(detection.duree)} s`);
  return ficheProjet(c, plans);
}

/** Vidéo déjà dans le projet (téléchargée par le service) → détection → fiche. */
export async function analyserReferenceWeb(c: ContexteClaude, video: Blob, o: OutilsReference): Promise<Fiche> {
  c.journal?.("analyse de la vidéo : coupes et images clés…");
  let detection: DetectionPlans;
  try {
    detection = await o.detecter(video);
  } catch (e) {
    // Un format que la page ne lit pas (téléchargé tel quel par yt-dlp) : converti, puis la vidéo du projet est remplacée.
    if (!(e instanceof ErreurVideoReference) || e.code !== "illisible" || !o.convertir) throw e;
    c.journal?.("  la page ne lit pas ce format : conversion en MP4…");
    const mp4 = await o.convertir(video);
    await c.s.ecrire(c.nom, VIDEO_REFERENCE, mp4);
    detection = await o.detecter(mp4);
  }
  return fichePourReference(c, detection);
}

