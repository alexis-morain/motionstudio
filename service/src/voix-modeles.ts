// Modèles des voix gratuites Piper (lot 0.6, décision W-2) : GET /v1/voix-modeles/<fichier>, PUBLIC (sans connexion :
// la voix gratuite marche avant toute inscription), servi par plages depuis R2 (liaison MODELES_VOIX, clés
// `voix/<fichier>`, posées par service/scripts/poser-modeles-voix.ts). Seuls les fichiers du manifeste
// (src/voix/modeles-piper.json) sont servis ; le navigateur en vérifie de toute façon la taille et le SHA-256.
import manifeste from "../../src/voix/modeles-piper.json";
import type { Env } from "./config";

export const PREFIXE_VOIX_MODELES = "/v1/voix-modeles/";
const FICHIERS = new Set(Object.values(manifeste.voix).flatMap((v) => v.fichiers.map((f) => f.nom)));
export const cleVoixModele = (nom: string) => `voix/${nom}`;

const ENTETES = {
  "access-control-allow-origin": "*", // fichiers publics, sans cookie ni session : lisibles de toute origine du studio
  "access-control-expose-headers": "content-length, content-range, etag",
  "cross-origin-resource-policy": "cross-origin",
  "x-content-type-options": "nosniff",
};

export async function routeVoixModeles(env: Env, req: Request, chemin: string): Promise<Response | null> {
  if (!chemin.startsWith(PREFIXE_VOIX_MODELES)) return null;
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...ENTETES, "access-control-allow-methods": "GET, HEAD, OPTIONS", "access-control-allow-headers": "range", "access-control-max-age": "86400" } });
  if (req.method !== "GET" && req.method !== "HEAD") return new Response("méthode refusée", { status: 405, headers: ENTETES });
  let nom: string;
  try { nom = decodeURIComponent(chemin.slice(PREFIXE_VOIX_MODELES.length)); } catch { return new Response("introuvable", { status: 404, headers: ENTETES }); }
  if (!FICHIERS.has(nom)) return new Response("introuvable", { status: 404, headers: ENTETES });
  const b = env.MODELES_VOIX;
  if (!b) return new Response("voix gratuite indisponible", { status: 503, headers: ENTETES });
  const plage = req.headers.get("range");
  const o = await b.get(cleVoixModele(nom), plage ? { range: req.headers } : undefined);
  if (!o || !("body" in o)) return new Response("introuvable", { status: 404, headers: ENTETES });
  const h = new Headers({
    ...ENTETES, "content-type": nom.endsWith(".json") ? "application/json" : "application/octet-stream", "accept-ranges": "bytes",
    etag: o.httpEtag ?? `"${o.size}"`, "cache-control": "public, max-age=86400",
  });
  const r = o.range as { offset?: number; length?: number; suffix?: number } | undefined;
  if (plage && r) {
    const debut = r.suffix !== undefined ? o.size - r.suffix : r.offset ?? 0;
    const longueur = r.suffix !== undefined ? r.suffix : r.length ?? o.size - debut;
    h.set("content-range", `bytes ${debut}-${debut + longueur - 1}/${o.size}`);
    h.set("content-length", String(longueur));
    return new Response(req.method === "HEAD" ? null : o.body, { status: 206, headers: h });
  }
  h.set("content-length", String(o.size));
  return new Response(req.method === "HEAD" ? null : o.body, { headers: h });
}
