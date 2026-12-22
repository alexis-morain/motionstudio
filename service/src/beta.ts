// Demandes d'invitation à la bêta (POST /v1/beta), venues du formulaire de la page publique.
// Sans compte ni session. Une adresse = une ligne (une nouvelle demande la met à jour). Limite : 5 adresses
// nouvelles par IP et par heure, comptées dans la même instruction que l'insertion. Champ piège « site_web » :
// rempli (robot), la demande est acceptée en apparence et rien n'est écrit.
import { echec, json } from "./claude";
import type { Env } from "./config";
import { EMAIL, envoyerMail, IP_INCONNUE } from "./connexion";
import { ipDuClient } from "./ip-client";

export const BETA_PAR_IP = { nombre: 5, minutes: 60 };
export const USAGE_MAX = 1000;
export const TAILLE_MAX_BETA = 8 * 1024;
const SYSTEMES = new Set(["mac", "windows"]);
const LANGUES = new Set(["fr", "en"]);
export const ORIGINES_PAR_DEFAUT = ["https://motionstudio.morain.fr"];

/** Origines permises pour l'appel depuis le navigateur (CORS) : BETA_ORIGINES, séparées par des virgules. */
export function originesPermises(env: Env): string[] {
  const v = env.BETA_ORIGINES?.split(",").map((o) => o.trim()).filter(Boolean);
  return v?.length ? v : ORIGINES_PAR_DEFAUT;
}

export function enTetesCors(env: Env, req: Request): Record<string, string> {
  const origine = req.headers.get("origin") ?? "";
  if (!originesPermises(env).includes(origine)) return {};
  return {
    "access-control-allow-origin": origine,
    "access-control-allow-methods": "POST, OPTIONS",
    "access-control-allow-headers": "content-type",
    "access-control-max-age": "86400",
    vary: "origin",
  };
}

export function avecCors(r: Response, cors: Record<string, string>): Response {
  const h = new Headers(r.headers);
  for (const [k, v] of Object.entries(cors)) h.set(k, v);
  return new Response(r.body, { status: r.status, headers: h });
}

export type DemandeBeta = { email: string; systeme: string; usage: string; langue: string };

/** Contrôle du corps reçu ; rend la demande nettoyée ou le message d'erreur (code, message). */
export function lireDemande(corps: unknown): { demande: DemandeBeta; piege: boolean } | { code: string; message: string } {
  const c = (corps ?? {}) as Record<string, unknown>;
  if (typeof c.email !== "string") return { code: "email", message: "adresse mail invalide" };
  const email = c.email.trim().toLowerCase();
  if (!EMAIL.test(email)) return { code: "email", message: "adresse mail invalide" };
  const systeme = String(c.systeme ?? "mac");
  if (!SYSTEMES.has(systeme)) return { code: "systeme", message: "système attendu : mac ou windows" };
  const langue = String(c.langue ?? "fr");
  if (!LANGUES.has(langue)) return { code: "langue", message: "langue attendue : fr ou en" };
  const usage = String(c.usage ?? "").trim();
  if (usage.length > USAGE_MAX) return { code: "usage", message: `${USAGE_MAX} caractères au plus` };
  return { demande: { email, systeme, usage, langue }, piege: String(c.site_web ?? "").trim() !== "" };
}

/**
 * Enregistre la demande. Rend faux quand l'IP a déjà posé trop d'adresses nouvelles dans l'heure ; une adresse déjà
 * connue est toujours mise à jour (pas de doublon, compteur de demandes).
 */
export async function enregistrerDemande(env: Env, d: DemandeBeta, ip = ""): Promise<boolean> {
  const origine = ip.trim() || IP_INCONNUE;
  const maintenant = new Date().toISOString();
  const depuis = new Date(Date.now() - BETA_PAR_IP.minutes * 60_000).toISOString();
  const r = await env.DB.prepare(`INSERT INTO beta (email, systeme, usage, langue, ip, cree, mis_a_jour)
    SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?6
    WHERE EXISTS (SELECT 1 FROM beta WHERE email = ?1)
       OR (SELECT COUNT(*) FROM beta WHERE ip = ?5 AND cree >= ?7) < ?8
    ON CONFLICT (email) DO UPDATE SET systeme = excluded.systeme, usage = excluded.usage, langue = excluded.langue,
      mis_a_jour = excluded.mis_a_jour, demandes = demandes + 1`)
    .bind(d.email, d.systeme, d.usage, d.langue, origine, maintenant, depuis, BETA_PAR_IP.nombre).run();
  return r.meta.changes === 1;
}

/** Qui prévenir d'une nouvelle demande. */
export const ADRESSE_AVIS_BETA = "alexis@morain.fr";

/**
 * Prévient Alexis d'une NOUVELLE adresse (une ligne dont le compteur de demandes vaut 1) : au plus un mail par adresse,
 * texte seul. Un échec d'envoi n'empêche pas la demande : elle est déjà enregistrée (`admin.ts invites --distant`).
 */
async function prevenir(env: Env, d: DemandeBeta): Promise<void> {
  try {
    const ligne = await env.DB.prepare("SELECT demandes FROM beta WHERE email = ?1").bind(d.email).first<{ demandes: number }>();
    if (ligne?.demandes !== 1) return;
    const texte = ["Nouvelle demande d'invitation à la bêta de MotionStudio.", "",
      `Adresse : ${d.email}`, `Système : ${d.systeme}`, `Langue : ${d.langue}`, `Ce qu'elle veut filmer : ${d.usage || "(rien écrit)"}`, "",
      "Pour l'inviter :", `  bun service/scripts/admin.ts inviter ${d.email} --distant`].join("\n");
    await envoyerMail(env, ADRESSE_AVIS_BETA, "Demande d'invitation à la bêta MotionStudio", texte);
  } catch (e) {
    console.error(`avis de demande d'invitation non envoyé : ${(e as Error).message}`);
  }
}

/** Route complète : préliminaire CORS (OPTIONS) et POST. */
export async function routeBeta(env: Env, req: Request, corps: unknown): Promise<Response> {
  const cors = enTetesCors(env, req);
  if (req.method === "OPTIONS") return new Response(null, { status: cors["access-control-allow-origin"] ? 204 : 403, headers: cors });
  const lu = lireDemande(corps);
  if ("code" in lu) return avecCors(echec(400, lu.code, lu.message), cors);
  if (lu.piege) return avecCors(json({ ok: true }), cors);
  if (!(await enregistrerDemande(env, lu.demande, ipDuClient(env, req)))) {
    return avecCors(echec(429, "trop-de-demandes", "Trop de demandes depuis cette adresse : réessayez dans une heure."), cors);
  }
  await prevenir(env, lu.demande);
  return avecCors(json({ ok: true }), cors);
}
