// Client des médias générés par le service (lot 0.5), sans disque ni process.env : partagé par le moteur (version
// publique : app de bureau, moteur lancé avec MS_APP_PUBLIQUE=1) et le studio web. Le client envoie une demande bornée
// (prompt, format, durée) et une clé d'idempotence ; jamais de clé de fournisseur ni de clé Anthropic (garde-cle.ts).
// Une panne réseau est relancée une fois avec la même clé : le service rejoue sans débiter deux fois.
import { verifierSansCle } from "../claude/garde-cle";
import type { FormatMedia, ModeleMusique } from "./medias-commun";
import { messageService } from "../i18n/erreurs-service";

export class ErreurService extends Error {
  constructor(message: string, readonly statut?: number, readonly code?: string) { super(message); }
}

export type Credits = { debites: number; solde: number };
export type MusiqueService = { octets: Uint8Array; mime: string; texte: string; modele: ModeleMusique; cout: number; credits?: Credits; rejoue?: boolean };
export type ImagesService = { images: { octets: Uint8Array; mime: string }[]; modele: string; cout: number; credits?: Credits; rejoue?: boolean };
export type PlanService = { octets: Uint8Array; mime: string; modele: string; cout: number; duree: number; credits?: Credits; rejoue?: boolean };

export type OptionsClient = {
  url: string;
  jeton: string | (() => string);
  fetch?: typeof fetch;
  /** Attente entre deux suivis d'un plan (ms) ; injectée par les tests. */
  pause?: (ms: number) => Promise<void>;
  /** Suivi d'un plan abandonné au-delà (ms) ; le service l'expire et le rembourse de lui-même après 10 min. */
  delaiPlanMs?: number;
  signal?: AbortSignal;
};

/**
 * Clé d'idempotence d'une demande de média : son empreinte et le jour (UTC). Une relance après une panne, le même jour,
 * est rejouée sans nouveau débit ; la même demande refaite un autre jour (résultat supprimé du film entre-temps, et plus
 * gardé par le service au-delà de 24 h) repart comme une nouvelle génération.
 */
export const cleDuJour = (prefixe: string, quand = new Date()) => `${prefixe}-${quand.toISOString().slice(0, 10).replace(/-/g, "")}`.slice(0, 100);

const octets = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const attendre = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function clientMediasService(o: OptionsClient) {
  const f = o.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const base = o.url.replace(/\/$/, "");
  const jeton = () => {
    const j = typeof o.jeton === "function" ? o.jeton() : o.jeton;
    if (!j) throw new ErreurService("pas connecté à un service : le régler dans Réglages › Service", 401, "session");
    return j;
  };

  async function envoyer(methode: "GET" | "POST", chemin: string, corps?: unknown): Promise<{ statut: number; j: Record<string, unknown> }> {
    const entetes: Record<string, string> = { authorization: `Bearer ${jeton()}`, ...(corps ? { "content-type": "application/json" } : {}) };
    const texte = corps ? JSON.stringify(corps) : undefined;
    verifierSansCle(entetes, texte ?? "");
    let r: Response | null = null;
    for (let essai = 1; essai <= 2 && !r; essai++) {
      try {
        r = await f(`${base}${chemin}`, { method: methode, headers: entetes, body: texte, signal: o.signal });
      } catch (e) {
        if (o.signal?.aborted || essai === 2) throw new ErreurService(`service injoignable (${base}) : ${String((e as Error).message ?? e)}`, undefined, "reseau");
      }
    }
    const j = await r!.json().catch(() => ({})) as Record<string, unknown> & { erreur?: { code?: string; message?: string } };
    if (!r!.ok) throw new ErreurService(messageService(j, r!.status, `service : erreur ${r!.status}`), r!.status, j.erreur?.code);
    return { statut: r!.status, j };
  }

  const credits = (j: Record<string, unknown>) => (j.credits as Credits | undefined);

  return {
    async musique(d: { prompt: string; duree: number; idempotence: string }): Promise<MusiqueService> {
      const { j } = await envoyer("POST", "/v1/musique", d);
      if (typeof j.audio !== "string") throw new ErreurService("réponse du service illisible (musique)");
      return { octets: octets(j.audio), mime: String(j.mime ?? "audio/mpeg"), texte: String(j.texte ?? ""), modele: j.modele as ModeleMusique, cout: Number(j.cout), credits: credits(j), rejoue: j.rejoue === true };
    },

    async images(d: { prompt: string; format: FormatMedia; n: number; idempotence: string }): Promise<ImagesService> {
      const { j } = await envoyer("POST", "/v1/images", d);
      const imgs = j.images as { data: string; mime: string }[] | undefined;
      if (!Array.isArray(imgs) || !imgs.length) throw new ErreurService("réponse du service illisible (images)");
      return { images: imgs.map((i) => ({ octets: octets(i.data), mime: i.mime })), modele: String(j.modele), cout: Number(j.cout), credits: credits(j), rejoue: j.rejoue === true };
    },

    /** Un plan : lancé, puis suivi jusqu'à la vidéo (le service garde la prédiction et rembourse un échec). */
    async plan(d: { prompt: string; format: FormatMedia; duree: number; idempotence: string }): Promise<PlanService> {
      const pause = o.pause ?? attendre;
      const fin = Date.now() + (o.delaiPlanMs ?? 11 * 60_000);
      let { j } = await envoyer("POST", "/v1/plans", d);
      const lancement = credits(j);
      while (j.etat !== "fait") {
        if (Date.now() > fin) throw new ErreurService("le plan n'est pas arrivé à temps : le service le rembourse s'il n'aboutit pas", 504, "delai");
        await pause(3000);
        ({ j } = await envoyer("GET", `/v1/plans/${encodeURIComponent(d.idempotence)}`));
      }
      if (typeof j.video !== "string") throw new ErreurService("réponse du service illisible (plan)");
      return { octets: octets(j.video), mime: String(j.mime ?? "video/mp4"), modele: String(j.modele), cout: Number(j.cout), duree: Number(j.duree ?? d.duree), credits: credits(j) ?? lancement, rejoue: j.rejoue === true };
    },
  };
}
export type ClientMediasService = ReturnType<typeof clientMediasService>;
