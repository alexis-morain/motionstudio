// Pont entre le moteur et le processus principal (lot 0.3) : `ms rendre`, lancé par le studio, sert la page de rendu
// sur la boucle locale et demande à l'app de l'ouvrir dans une fenêtre cachée (POST /rendu, jeton tiré à chaque
// lancement de l'app, connu du seul moteur). La page rend le film dans le Chromium de l'app, puis renvoie le fichier
// et son bilan au moteur, qui écrit film.mp4, rendu.json, planche et vignette comme pour tout rendu.
import { timingSafeEqual } from "node:crypto";
import { join } from "node:path";

export function pageDeRenduAutorisee(page: string): boolean {
  try {
    const u = new URL(page);
    // Seule la page qui rend (`auto=1`).
    return u.protocol === "http:" && u.hostname === "127.0.0.1" && !!u.port && u.pathname === "/" && u.searchParams.get("auto") === "1";
  } catch {
    return false;
  }
}

const jetonJuste = (recu: string | null, attendu: string) =>
  !!recu && Buffer.byteLength(recu) === Buffer.byteLength(attendu) && timingSafeEqual(Buffer.from(recu), Buffer.from(attendu));

// `temoin` (lot 1.3) : témoin HttpOnly du serveur de rendu local, posé par l'app dans la session de la fenêtre.
export const TEMOIN_RENDU = /^[0-9a-f]{48}$/;
export async function requeteDuRendu(req: Request, jeton: string): Promise<{ page: string; temoin?: string } | { erreur: number }> {
  if (!jetonJuste(req.headers.get("x-ms-bureau"), jeton)) return { erreur: 401 };
  if (req.method !== "POST" || new URL(req.url).pathname !== "/rendu") return { erreur: 404 };
  const corps = await req.json().catch(() => null) as { page?: unknown; temoin?: unknown } | null;
  const page = String(corps?.page ?? "");
  if (corps?.temoin !== undefined && !TEMOIN_RENDU.test(String(corps.temoin))) return { erreur: 400 };
  return pageDeRenduAutorisee(page) ? { page, ...(corps?.temoin ? { temoin: String(corps.temoin) } : {}) } : { erreur: 400 };
}

// Navigation dans la fenêtre cachée de rendu : la page principale ne quitte pas la page de rendu demandée ; un cadre
// (créé par une scène libre) reste sur about:blank ou sur l'origine de la page. Tout le reste est refusé et noté.
export function navigationRenduAutorisee(url: string, page: string, principal: boolean): boolean {
  if (principal) return url === page;
  if (url === "about:blank" || url === "about:srcdoc") return true;
  try { return new URL(url).origin === new URL(page).origin; } catch { return false; }
}

// Enregistrement de l'écran sous Windows (lot 0.6) : `ms ecran` demande à l'app, par le même pont, de filmer l'écran
// (desktopCapturer et MediaRecorder dans une fenêtre cachée) et de journaliser les clics (uiohook-napi). La demande
// nomme le film et le fichier de sortie ; l'app vérifie qu'ils restent dans le dossier des films et décide des chemins
// elle-même : le moteur ne lui fait écrire nulle part ailleurs.
export const SECONDES_ECRAN_MAX = 120;
export type DemandeEcran = { secondes: number; video: string; clics: string };
export async function requeteEcran(req: Request, jeton: string, dossierFilms: string): Promise<DemandeEcran | { erreur: number }> {
  if (!jetonJuste(req.headers.get("x-ms-bureau"), jeton)) return { erreur: 401 };
  if (req.method !== "POST" || new URL(req.url).pathname !== "/ecran") return { erreur: 404 };
  const c = await req.json().catch(() => null) as { film?: unknown; nom?: unknown; secondes?: unknown } | null;
  const film = String(c?.film ?? "");
  const nom = String(c?.nom ?? "");
  const secondes = Number(c?.secondes);
  if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(film) || !/^[a-z0-9][a-z0-9-]{0,59}$/.test(nom)) return { erreur: 400 };
  if (!Number.isInteger(secondes) || secondes < 1 || secondes > SECONDES_ECRAN_MAX) return { erreur: 400 };
  const videos = join(dossierFilms, film, "videos");
  return { secondes, video: join(videos, `.${nom}.webm`), clics: join(videos, `.${nom}.clics.jsonl`) };
}

// Jeton d'accès ChatGPT (lot F7) : le moteur le demande au processus principal, qui garde les jetons chiffrés et les
// renouvelle. `?rejete=1` : l'API a refusé le dernier jeton, renouvellement forcé. Jamais le refresh token.
export function requeteChatgpt(req: Request, jeton: string): { rejete: boolean } | { erreur: number } {
  if (!jetonJuste(req.headers.get("x-ms-bureau"), jeton)) return { erreur: 401 };
  const u = new URL(req.url);
  if (req.method !== "GET" || u.pathname !== "/chatgpt/jeton") return { erreur: 404 };
  return { rejete: u.searchParams.get("rejete") === "1" };
}
