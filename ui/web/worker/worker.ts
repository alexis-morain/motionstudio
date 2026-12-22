// Worker du studio web (lot W9, compte « MORAIN Account ») : fichiers statiques de ui/web/dist, en-têtes de sécurité,
// et relais de /v1/* et /p/* vers le service (compte « Alex Projects ») : le studio parle à sa propre origine, sans CORS,
// et sa CSP n'a pas besoin de connaître l'adresse du service. Le relais passe l'adresse IP du visiteur au service
// (x-ms-ip-client, crue seulement avec le secret RELAIS_JETON : service/src/ip-client.ts) pour que ses limites de débit
// restent par visiteur et non par relais.
import { avecEntetes, CHEMIN_CADRE, CHEMIN_RENDU_ISOLE, HOTE_RENDU, pageCadre } from "./en-tetes";

export type Env = { ASSETS: { fetch(r: Request): Promise<Response> }; SERVICE_URL: string; RELAIS_JETON?: string };

const ENTETES_RETIRES = /^(cf-|x-ms-|x-forwarded-|x-real-ip$|host$|connection$|keep-alive$|transfer-encoding$|upgrade$)/i;

/** Retour du checker (finitions W9) : une clé API ne part jamais vers le service (même contrôle que service/src/cle-api.ts). */
const porteUneCleApi = (h: Headers): boolean => h.has("x-api-key") || [...h].some(([, v]) => /sk-ant-/i.test(v));

export async function relayer(req: Request, env: Env, url: URL): Promise<Response> {
  if (url.pathname.startsWith("/v1/") && porteUneCleApi(req.headers)) {
    return new Response(JSON.stringify({ erreur: { code: "cle-api", message: "Une clé API ne doit jamais être envoyée au service MotionStudio : elle reste dans le navigateur ou dans l'app." } }), { status: 400, headers: { "content-type": "application/json" } });
  }
  if (!env.RELAIS_JETON) return new Response(JSON.stringify({ erreur: { code: "configuration", message: "Relais mal configuré (secret absent)." } }), { status: 503, headers: { "content-type": "application/json" } });
  const h = new Headers();
  for (const [k, v] of req.headers) if (!ENTETES_RETIRES.test(k)) h.set(k, v);
  h.set("x-ms-relais", env.RELAIS_JETON);
  const ip = req.headers.get("cf-connecting-ip");
  if (ip) h.set("x-ms-ip-client", ip);
  const corps = req.method === "GET" || req.method === "HEAD" ? undefined : req.body;
  let r: Response;
  try {
    r = await fetch(new URL(url.pathname + url.search, env.SERVICE_URL), { method: req.method, headers: h, body: corps, redirect: "manual" });
  } catch {
    return new Response(JSON.stringify({ erreur: { code: "service", message: "Le service ne répond pas pour l'instant : réessayez dans un instant." } }), { status: 502, headers: { "content-type": "application/json" } });
  }
  const sortie = new Headers(r.headers);
  sortie.set("x-content-type-options", "nosniff");
  return new Response(r.body, { status: r.status, statusText: r.statusText, headers: sortie });
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const hote = url.hostname;
    const rendu = hote === HOTE_RENDU;
    // Hôte du cadre de rendu : rien d'autre que ses fichiers.
    if (rendu && !url.pathname.startsWith(CHEMIN_RENDU_ISOLE)) return new Response("introuvable", { status: 404 });
    if (!rendu && url.pathname.startsWith(CHEMIN_RENDU_ISOLE)) return new Response("introuvable", { status: 404 }); // jamais sur l'origine du studio
    if (!rendu && (url.pathname.startsWith("/v1/") || url.pathname.startsWith("/p/"))) return relayer(req, env, url);
    if (req.method !== "GET" && req.method !== "HEAD") return new Response("méthode refusée", { status: 405, headers: { allow: "GET, HEAD" } });
    if (!rendu && (url.pathname === CHEMIN_CADRE || url.pathname === `${CHEMIN_CADRE}index.html`)) return pageCadre(hote);
    const r = await env.ASSETS.fetch(req);
    return avecEntetes(url.pathname, hote, r);
  },
};
