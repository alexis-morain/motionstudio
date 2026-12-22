// Sites qui empêchent l'étude (lot W5) : adresse refusée, nom inconnu, site muet ou trop lent, page de protection
// anti-robot, erreur HTTP. Une erreur de l'étude devient un code et un message clair pour le client. Pur : sert au
// Worker (Browser Run), à l'étude locale et au studio.

export type CodeEtude = "adresse" | "introuvable" | "injoignable" | "lent" | "bloque" | "http" | "sature" | "trop-gros" | "etude";

export class ErreurEtude extends Error {
  constructor(readonly code: CodeEtude, message: string, readonly detail = "") {
    super(message);
    this.name = "ErreurEtude";
  }
}

// Plages IPv4 qui ne sont pas l'Internet public : réseau local, boucle, lien local, CGNAT et Tailscale, réservées
// (192.0.0.0/24, tests 198.18.0.0/15, documentation), multidiffusion 224.0.0.0/4 et 240.0.0.0/4.
function ipv4NonPublique(ip: string, bouclePermise: boolean): boolean {
  const o = ip.split(".").map(Number);
  if (o.length !== 4 || o.some((x) => !Number.isInteger(x) || x < 0 || x > 255)) return false;
  const [a, b, c] = o;
  if (a === 127) return !bouclePermise;
  return a === 0 || a === 10 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 168) || (a === 192 && b === 0 && c === 0) || (a === 192 && b === 0 && c === 2) || (a === 198 && (b === 18 || b === 19))
    || (a === 198 && b === 51 && c === 100) || (a === 203 && b === 0 && c === 113) || a >= 224;
}
// Adresses IPv4 écrites dans un nom (nip.io, sslip.io et pareils : 10.0.0.1.nip.io, 10-0-0-1.sslip.io, 0a000001.nip.io).
function ipsDansLeNom(hote: string): string[] {
  const ips = [...hote.matchAll(/(?:^|[.-])(\d{1,3})[.-](\d{1,3})[.-](\d{1,3})[.-](\d{1,3})(?=$|[.-])/g)].map((m) => m.slice(1, 5).join("."));
  for (const l of hote.split(".")) if (/^[0-9a-f]{8}$/.test(l)) ips.push([0, 2, 4, 6].map((i) => parseInt(l.slice(i, i + 2), 16)).join("."));
  return ips;
}
const PORTS = new Set(["", "80", "443", "8080", "8443"]);
const refus = () => new ErreurEtude("adresse", "Adresse refusée : seule l'adresse d'un site public s'étudie (pas un réseau local ni une adresse interne).");

/**
 * Adresse qu'on peut étudier : http ou https, nom public (pas localhost, pas d'adresse IP privée ou réservée, pas de
 * nom interne ni de nom qui encode une IP privée), ports 80, 443, 8080 ou 8443. L'hôte est normalisé avant tout test
 * (minuscules, point final retiré : « localhost. » est localhost). Les adresses IPv6 écrites en clair sont refusées
 * (un site public a un nom). `bouclePermise` : la boucle locale est admise, sur tout port (service local, tests).
 * Sert à l'adresse donnée, à l'adresse finale après redirection, à chaque requête de la page et à chaque saut d'un fetch.
 */
export function adresseEtudiable(brute: string, bouclePermise = false): URL {
  let u: URL;
  try { u = new URL(brute.trim()); } catch { throw new ErreurEtude("adresse", "Adresse illisible : colle l'adresse complète du site, par exemple https://exemple.fr."); }
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new ErreurEtude("adresse", "Adresse refusée : seules les adresses http ou https d'un site public s'étudient.");
  if (u.username || u.password) throw new ErreurEtude("adresse", "Adresse refusée : pas d'identifiant ni de mot de passe dans l'adresse.");
  const hote = u.hostname.toLowerCase().replace(/\.+$/, "");
  const boucle = hote === "localhost" || hote.endsWith(".localhost") || /^127\.\d+\.\d+\.\d+$/.test(hote);
  if (boucle && bouclePermise) return u;
  if (u.hostname.startsWith("[")) throw refus();
  if (boucle || !hote.includes(".") || /\.(local|internal|lan|home|corp|localdomain|intranet|private|arpa)$/.test(hote)) throw refus();
  if (ipv4NonPublique(hote, false) || ipsDansLeNom(hote).some((ip) => ipv4NonPublique(ip, false))) throw refus();
  if (!PORTS.has(u.port)) throw new ErreurEtude("adresse", "Adresse refusée : port non permis (80, 443, 8080 ou 8443 seulement).");
  return u;
}

/** Adresse finale (redirection) ou requête de la page hors de la garde : l'étude s'arrête, message clair. */
export function redirectionRefusee(hote: string, vers: string): ErreurEtude {
  let cible = vers;
  try { cible = new URL(vers).host; } catch { /* adresse brute */ }
  return new ErreurEtude("adresse", `Le site ${hote} renvoie vers une adresse refusée (${cible.slice(0, 80)}) : seule l'adresse d'un site public s'étudie.`);
}

/** Ce que la page montre, lu dans la page : titre, début du texte, signes d'une protection anti-robot. */
export type ApercuPage = { titre: string; texte: string; longueur: number; marques: string[] };

// Pages de protection connues : titre ou texte, et cadres de captcha.
const PROTECTIONS: { nom: string; titre?: RegExp; texte?: RegExp; marque?: RegExp }[] = [
  { nom: "Cloudflare", titre: /^(just a moment|un instant|attention required|checking your browser)/i, marque: /challenges\.cloudflare\.com|cf-chl|turnstile/i },
  { nom: "DataDome", marque: /captcha-delivery\.com|datadome/i },
  { nom: "Akamai", titre: /^access denied$/i, texte: /you don't have permission to access .* on this server/i },
  { nom: "Imperva", texte: /incapsula incident id|request unsuccessful\. incapsula/i },
  { nom: "PerimeterX", marque: /px-captcha|perimeterx/i },
  { nom: "captcha", texte: /(verify you are (a )?human|êtes-vous un robot|vérifiez que vous êtes humain|confirm you('| a)re not a robot|prove you('| a)re human)/i, marque: /hcaptcha\.com|recaptcha|geetest/i },
];

/** Protection anti-robot reconnue dans la page (nom), ou null. Une page riche (plus de 1 500 caractères) n'en est pas une. */
export function protectionDe(a: ApercuPage): string | null {
  for (const p of PROTECTIONS) {
    const parTitre = p.titre?.test(a.titre.trim());
    const parTexte = p.texte?.test(a.texte);
    const parMarque = p.marque && a.marques.some((m) => p.marque!.test(m));
    if ((parTitre || parTexte || parMarque) && a.longueur < 1500) return p.nom;
  }
  return null;
}

/** Après le chargement : page de protection ou erreur HTTP sans contenu → ErreurEtude ; sinon rien. */
export function verifierPageChargee(statut: number | null, a: ApercuPage, hote: string): void {
  const protection = protectionDe(a);
  if (protection) {
    throw new ErreurEtude("bloque", `Le site ${hote} bloque les robots (protection ${protection === "captcha" ? "par captcha" : protection}) : l'étude ne peut pas le lire. Pars d'un brief, puis ajoute tes captures et ton logo à la main.`);
  }
  if (statut !== null && statut >= 400 && a.longueur < 400) {
    if (statut === 401 || statut === 403 || statut === 429) {
      throw new ErreurEtude("bloque", `Le site ${hote} refuse l'étude (erreur ${statut}) : il bloque sans doute les robots. Pars d'un brief, puis ajoute tes captures et ton logo à la main.`);
    }
    throw new ErreurEtude("http", `Le site ${hote} a répondu par une erreur ${statut}${statut === 404 ? " (page introuvable)" : statut >= 500 ? " (panne du site)" : ""} : vérifie l'adresse ou réessaie plus tard.`);
  }
}

/** Une erreur quelconque de l'étude (Playwright, Browser Run, réseau) traduite en ErreurEtude au message clair. */
export function expliquerErreur(e: unknown, hote: string): ErreurEtude {
  if (e instanceof ErreurEtude) return e;
  const m = String((e as Error)?.message ?? e);
  if (/ERR_NAME_NOT_RESOLVED|ENOTFOUND|getaddrinfo/i.test(m)) return new ErreurEtude("introuvable", `Le site ${hote} est introuvable (nom de domaine inconnu) : vérifie l'adresse.`, m);
  if (/Timeout \d+ms exceeded|TimeoutError|délai/i.test(m)) return new ErreurEtude("lent", `Le site ${hote} a mis trop longtemps à s'afficher : réessaie, ou pars d'un brief.`, m);
  if (/ERR_CERT|SSL|ERR_SSL/i.test(m)) return new ErreurEtude("injoignable", `Le site ${hote} présente un certificat de sécurité invalide : l'étude ne peut pas l'ouvrir.`, m);
  if (/ERR_CONNECTION|ECONNREFUSED|ECONNRESET|ERR_ADDRESS_UNREACHABLE|ERR_EMPTY_RESPONSE|ERR_TIMED_OUT|ERR_INTERNET_DISCONNECTED/i.test(m)) {
    return new ErreurEtude("injoignable", `Le site ${hote} ne répond pas : vérifie l'adresse ou réessaie plus tard.`, m);
  }
  if (/ERR_BLOCKED|ERR_ACCESS_DENIED|net::ERR_ABORTED/i.test(m)) return new ErreurEtude("bloque", `Le site ${hote} a refusé l'ouverture de sa page : il bloque sans doute les robots. Pars d'un brief.`, m);
  if (/\b429\b|Rate limit|Too many|time limit exceeded|Unable to create new browser/i.test(m)) {
    return new ErreurEtude("sature", "Le service d'étude des sites est saturé pour l'instant : réessaie dans une minute.", m);
  }
  return new ErreurEtude("etude", `L'étude de ${hote} a échoué (${m.split("\n")[0].slice(0, 160)}). Réessaie, ou pars d'un brief.`, m);
}
