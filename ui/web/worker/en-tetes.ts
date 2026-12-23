// En-têtes de sécurité du studio web en production (lot W9) : pur, partagé par le Worker et ses tests. Le studio est
// servi sur deux origines (le cadre de rendu des scènes libres a la sienne, protocole-rendu.ts › origineDuCadre) :
//   studio.motionstudio.morain.fr         la page, le service worker, le cadre d'aperçu des scènes libres (/bac-a-sable/)
//   rendu.studio.motionstudio.morain.fr   le cadre de rendu isolé (/rendu/), seul endroit où une scène s'exécute 'unsafe-eval'
// La page du studio n'a JAMAIS 'unsafe-eval' ni script d'un autre site : onnxruntime (voix Piper, whisper) et son WASM
// viennent de la page ('wasm-unsafe-eval' pour les compiler), les modèles de voix du service (même origine, /v1).
import { CATALOGUE } from "../../../src/claude/fournisseurs";
import { CHEMIN_CADRE, PAGE_CADRE, politiqueCadre } from "../../../src/libre/protocole-cadre";
import { CHEMIN_RENDU_ISOLE, politiqueRenduIsole } from "../../../src/web/protocole-rendu";

export const HOTE_STUDIO = "studio.motionstudio.morain.fr";
export const HOTE_RENDU = `rendu.${HOTE_STUDIO}`;
/** Fichiers de modèles de whisper (poids, pas du code) : hébergés par Remotion, lus par @remotion/whisper-webgpu. */
export const HOTE_MODELES_WHISPER = "https://remotion.media";
export const API_ANTHROPIC = "https://api.anthropic.com";
// Fournisseurs appelables depuis la page (lot F3) : les origines du catalogue marquées `navigateur` (CORS vérifié), dont
// Anthropic, et les deux serveurs locaux d'usage courant (Ollama, LM Studio) sur leurs ports habituels. Pas de « serveur
// compatible » : adresse libre, donc dans l'app de bureau seulement. Le reste de la politique ne change pas.
export const ORIGINES_LOCALES = ["http://localhost:11434", "http://127.0.0.1:11434", "http://localhost:1234", "http://127.0.0.1:1234"];
export const ORIGINES_FOURNISSEURS: string[] = [...new Set(CATALOGUE.filter((f) => f.navigateur && !f.local && f.urlBase).map((f) => new URL(f.urlBase!).origin))];

export function politiqueStudio(hoteRendu = HOTE_RENDU): string {
  return [
    "default-src 'self'",
    "script-src 'self' 'wasm-unsafe-eval'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "media-src 'self' blob: data:",
    "font-src 'self' data:",
    // Le service (/v1, même origine par le relais), les fournisseurs du catalogue pour la clé du client (chaque clé liée à
    // son origine par le coffre), les modèles locaux, les poids de whisper.
    `connect-src 'self' ${[...new Set([API_ANTHROPIC, ...ORIGINES_FOURNISSEURS])].join(" ")} ${ORIGINES_LOCALES.join(" ")} ${HOTE_MODELES_WHISPER} blob: data:`,
    "worker-src 'self' blob:",
    // Cadre de rendu (autre origine), cadre d'aperçu des scènes libres (/bac-a-sable/), et « Montrer la page » : une page
    // https d'un autre site, dans une iframe sandbox sans accès au studio (src/web/enregistreur.ts).
    `frame-src 'self' https://${hoteRendu} https:`,
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "upgrade-insecure-requests",
  ].join("; ");
}

const COMMUNS: Record<string, string> = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "same-origin",
  "permissions-policy": "geolocation=(), payment=(), usb=(), serial=(), bluetooth=()",
  "strict-transport-security": "max-age=31536000",
};

const type = (chemin: string, reponse: Response) => reponse.headers.get("content-type") ?? (chemin.endsWith(".html") ? "text/html" : "");

/** Ajoute à une réponse de fichier statique les en-têtes qui conviennent à son chemin. */
export function avecEntetes(chemin: string, hote: string, reponse: Response): Response {
  const h = new Headers(reponse.headers);
  for (const [k, v] of Object.entries(COMMUNS)) h.set(k, v);
  const origine = `https://${hote}`;
  if (hote === HOTE_RENDU) {
    if (chemin === CHEMIN_RENDU_ISOLE || chemin === `${CHEMIN_RENDU_ISOLE}index.html`) {
      h.set("content-security-policy", politiqueRenduIsole(origine));
      h.set("referrer-policy", "no-referrer");
      h.set("cache-control", "no-cache");
    }
  } else if (/text\/html/.test(type(chemin, reponse))) {
    h.set("content-security-policy", politiqueStudio());
    h.set("cache-control", "no-cache");
  }
  if (chemin === "/sw.js") { h.set("cache-control", "no-cache"); h.set("service-worker-allowed", "/"); }
  else if (chemin.startsWith("/assets/")) h.set("cache-control", "public, max-age=31536000, immutable");
  return new Response(reponse.body, { status: reponse.status, statusText: reponse.statusText, headers: h });
}

/** Page du cadre d'aperçu des scènes libres : fabriquée ici (pas un fichier), avec sa CSP sans aucune connexion. */
export function pageCadre(hote: string): Response {
  const h = new Headers({
    "content-type": "text/html; charset=utf-8",
    "content-security-policy": politiqueCadre(`https://${hote}`),
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    "cache-control": "no-cache",
  });
  return new Response(PAGE_CADRE, { headers: h });
}
export { CHEMIN_CADRE, CHEMIN_RENDU_ISOLE };
