// Branche « Worker » (mode crédits), sans disque ni process.env : partagée par le moteur (worker.ts, images lues sur le
// disque) et par le studio web (lot W7, images lues dans OPFS). Le client envoie au service la route et ses données
// structurées, jamais un prompt, et jamais de clé Anthropic : une requête qui en porterait une (en-tête x-api-key,
// clé dans le corps, par exemple collée dans un brief) est refusée avant de partir (plan 11.5, garde-cle.ts).
import type { DonneesRoutes, Route } from "../prompts";
import type { ImageJointe } from "./messages";
import { niveauPourService } from "./niveaux";
import { modeleDeLaRoute } from "./routes";
import { ErreurClaude, type Claude, type ReponseClaude } from "./types";
import { verifierSansCle } from "./garde-cle";
import { messageService } from "../i18n/erreurs-service";

// Garde commune (garde-cle.ts) : refus en erreur Claude définitive, la boucle d'essais s'arrête.
export { ErreurCleVersService, verifierSansCle } from "./garde-cle";
function garder(entetes: Record<string, string>, corps: string) {
  try { verifierSansCle(entetes, corps); } catch (e) { throw new ErreurClaude((e as Error).message, { definitive: true, code: "cle-vers-service" }); }
}

// Les chemins du disque ou d'OPFS (relecture, fiche) ne partent pas : les images sont jointes, dans l'ordre.
export function sansChemins<R extends Route>(route: R, donnees: DonneesRoutes[R]): DonneesRoutes[R] {
  if (route === "relecture") {
    const d = donnees as DonneesRoutes["relecture"];
    return { ...d, images: d.images.map((i, k) => ({ ...i, chemin: `image-${k + 1}` })) } as DonneesRoutes[R];
  }
  if (route === "fiche") {
    const d = donnees as DonneesRoutes["fiche"];
    return { ...d, plans: d.plans.map((p, k) => ({ ...p, image: `image-${k + 1}` })) } as DonneesRoutes[R];
  }
  return donnees;
}

// Codes du service qui arrêtent tout de suite (rien ne passera en réessayant).
const DEFINITIFS: Record<number, string> = { 400: "requete", 401: "session", 402: "credits", 403: "session", 413: "trop-gros", 429: "plafond-jour", 503: "plafond-organisation" };

export type ImagesDeRoute = <R extends Route>(route: R, donnees: DonneesRoutes[R]) => ImageJointe[] | Promise<ImageJointe[]>;

export function creerClaudeWorker(o: { url: string; jeton: string | (() => string); fetch?: typeof fetch; images?: ImagesDeRoute; uuid?: () => string }): Claude {
  const f = o.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  return {
    branche: "worker",
    async appeler(route, donnees, opt = {}) {
      const url = o.url.replace(/\/$/, "");
      const jeton = typeof o.jeton === "function" ? o.jeton() : o.jeton;
      if (!jeton) throw new ErreurClaude("pas connecté à un service : le régler dans Réglages › Service", { definitive: true, code: "session" });
      const corps = JSON.stringify({
        donnees: sansChemins(route, donnees), modele: niveauPourService(modeleDeLaRoute(route, opt.modele)), // le service garde « sonnet » et « opus »
        images: o.images ? await o.images(route, donnees) : [], idempotence: opt.idempotence ?? (o.uuid ?? (() => crypto.randomUUID()))(),
      });
      const entetes = { "content-type": "application/json", authorization: `Bearer ${jeton}` };
      garder(entetes, corps);
      let r: Response | null = null;
      // Panne réseau : un second envoi, avec la même clé d'idempotence, ne débite pas deux fois.
      for (let essai = 1; essai <= 2 && !r; essai++) {
        try {
          r = await f(`${url}/v1/claude/${route}`, { method: "POST", headers: entetes, body: corps });
        } catch (e) {
          if (essai === 2) throw new ErreurClaude(`service injoignable (${url}) : ${String((e as Error).message ?? e)}`, { code: "reseau" });
        }
      }
      const json = await r!.json().catch(() => null) as (ReponseClaude & { erreur?: { code?: string; message?: string } }) | null;
      if (!r!.ok) {
        const code = json?.erreur?.code ?? DEFINITIFS[r!.status] ?? "service";
        // Texte écrit par le studio d'après le code (sans dollars, traduisible), sinon celui du service.
        const message = messageService(json, r!.status, `service : erreur ${r!.status}`);
        throw new ErreurClaude(message, { definitive: r!.status in DEFINITIFS, code });
      }
      if (!json || typeof json.texte !== "string") throw new ErreurClaude("réponse du service illisible", { code: "service" });
      return { texte: json.texte, modele: json.modele, jetons: json.jetons, cout: json.cout, credits: json.credits, fournisseur: "Worker Motion-Studio (crédits)" };
    },
  };
}
