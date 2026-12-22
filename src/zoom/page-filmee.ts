// Page filmée dans le studio web (lot W6, retour du checker) : montrée dans un iframe `sandbox="allow-scripts
// allow-forms"`, jamais de même origine que le studio. Le studio ne voit donc pas ses événements : une page qui veut ses
// clics notés (zoom au rendu) les envoie elle-même par postMessage, avec SCRIPT_CLICS. Sans lui, pas de zoom. Pur.

export type RefusAdresse = "relative" | "illisible" | "identifiants" | "studio";
export type Adresse = { ok: true; url: string } | { ok: false; code: RefusAdresse; raison: string };

/** Adresse absolue http(s), d'une autre origine que le studio (le studio ne se filme pas dans son propre iframe). */
export function adresseFilmable(adresse: string, origineStudio: string): Adresse {
  const brute = adresse.trim();
  if (!/^https?:\/\//i.test(brute)) return { ok: false, code: "relative", raison: "adresse complète attendue (https://…)" };
  let u: URL;
  try { u = new URL(brute); } catch { return { ok: false, code: "illisible", raison: "adresse illisible" }; }
  if (u.username || u.password) return { ok: false, code: "identifiants", raison: "adresse avec identifiants refusée" };
  let studio = "";
  try { studio = new URL(origineStudio).origin; } catch { /* origine inconnue */ }
  if (u.origin === studio) return { ok: false, code: "studio", raison: "une page du studio lui-même ne se filme pas ici" };
  return { ok: true, url: u.href };
}

export type ClicRecu = { x: number; y: number };

/** Message de clic envoyé par la page filmée : { ms: "clic-page", x, y } en px CSS de la page. */
export function lireClicPage(donnees: unknown): ClicRecu | null {
  const d = donnees as { ms?: unknown; x?: unknown; y?: unknown } | null;
  if (!d || typeof d !== "object" || d.ms !== "clic-page") return null;
  const { x, y } = d;
  if (typeof x !== "number" || typeof y !== "number" || !Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x > 20000 || y > 20000) return null;
  return { x, y };
}

/** À mettre dans la page filmée (balise <script>) pour que ses clics soient notés. */
export const SCRIPT_CLICS = `addEventListener("pointerdown",function(e){if(e.isPrimary&&e.button===0&&parent!==window)parent.postMessage({ms:"clic-page",x:e.clientX,y:e.clientY},"*")},true);`;
