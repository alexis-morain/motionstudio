// Étude d'un site par Cloudflare Browser Run (lot W5, décision W-4). Session obligatoire.
//   POST /v1/etude                   {url, idempotence} → {id, etude, fichiers: [{chemin, taille}], secondes, credits}
//        Le parcours est celui de l'étude locale (src/etude/etude-commune.ts) : captures, sections, textes, palette,
//        charte, police, logo, images. Les fichiers vont en R2 (ETUDES, etudes/<compte>/<id>/…, 24 h), le studio web
//        les copie ensuite dans le projet (OPFS). Police de repli : pas de fichier, le studio pose sa Figtree.
//        Crédits au grand livre comme les voix (réservation, débit confirmé, remboursement sur échec, rejeu par clé),
//        limite par compte et par heure, plafond du jour du compte. Coût noté : temps de navigateur au prix public.
//   POST /v1/etude/visite            {url, secondes, idempotence} → {id, fichiers, images, secondes, credits} : visite
//        filmée par le screencast du protocole Chrome (les vidéos de Playwright ne marchent pas dans Browser Run) ;
//        images JPEG datées (videos/visite.images) et clics (videos/visite.clics.json), assemblées en MP4 par le studio.
//   GET  /v1/etude/<id>/<chemin>     un fichier de l'étude (même compte), pour la copie en OPFS
// Sites qui empêchent l'étude : message clair et code (src/etude/blocage.ts), crédits rendus.
// Le navigateur vient de `ouvrir` : Browser Run (@cloudflare/playwright, binding BROWSER) en production et sous
// `wrangler dev` (Chrome local) ; Chromium de Playwright dans les tests, avec la même interface.
import { adresseEtudiable, ErreurEtude, expliquerErreur, redirectionRefusee } from "../../src/etude/blocage";
import { versHex } from "../../src/etude/couleurs";
import { etudierAvec, type NavigateurEtude, type OutilsEtude } from "../../src/etude/etude-commune";
import { apercuPage, UA } from "../../src/etude/releve";
import { verifierPageChargee } from "../../src/etude/blocage";
import { partiesPaquet, parcourirPage, type ImageVisite } from "../../src/etude/visite-commune";
import { echec, json } from "./claude";
import { GRILLE_CREDITS, LIMITE_HEURE_ETUDE, plafondJour, type Env } from "./config";
import { compteParId, expirer, libererCleEchouee, lireAppel, rembourser, reserver, terminer, type Appel, type Compte } from "./grand-livre";

export const ROUTE_ETUDE = "etude";
export const ROUTE_VISITE = "visite";
export const MODELE_ETUDE = "browser-run";
export type NavigateurService = NavigateurEtude & { close(): Promise<void> };
export type OuvrirNavigateur = (env: Env) => Promise<NavigateurService>;

const CLE = /^[A-Za-z0-9_-]{8,100}$/;
// Fichiers qu'une étude peut écrire (et qu'on peut relire) : rien d'autre ne passe.
export const CHEMIN_ETUDE = /^(captures\/(desktop|mobile|section-\d{1,2})\.png|polices\/[a-z0-9-]{1,80}\.(woff2?|ttf|otf)|images\/site-\d{1,2}\.(jpe?g|png|webp)|logo\.(png|svg|jpe?g|webp)|videos\/visite\.(images|clics\.json))$/;
export const DUREE_ETUDE_MAX_S = 120;
export const REDIRECTIONS_MAX = 5;
export const FICHIER_MAX_MO = 15;
export const ETUDE_MAX_MO = 80;
export const GARDE_ETUDES_H = 24;
// Browser Run (https://developers.cloudflare.com/browser-run/pricing/, lu le 9/12/2026) : 10 h par mois comprises
// dans Workers Paid, puis 0,09 $ l'heure de navigateur ; concurrence (10 navigateurs en moyenne, puis 2 $) non comptée ici.
export const PRIX_HEURE_NAVIGATEUR = 0.09;
export const coutNavigateur = (secondes: number) => Math.round((secondes / 3600) * PRIX_HEURE_NAVIGATEUR * 1e7) / 1e7;

export const ouvrirBrowserRun: OuvrirNavigateur = async (env) => {
  if (!env.BROWSER) throw new ErreurEtude("sature", "L'étude des sites n'est pas branchée sur ce service (Browser Run absent).");
  const { launch } = await import("@cloudflare/playwright");
  return (await launch(env.BROWSER)) as unknown as NavigateurService;
};

const cleObjet = (compte: string, id: string, chemin: string) => `etudes/${compte}/${id}/${chemin}`;
export const VISITE_SECONDES = { min: 6, max: 30, defaut: 12 };
export const VISITE_MAX_MO = 40; // images gardées au plus (mémoire du Worker : 128 Mo)
const STATUT: Record<string, number> = { adresse: 400, introuvable: 422, injoignable: 422, lent: 422, bloque: 422, http: 422, sature: 503, "trop-gros": 413, etude: 502 };

function base64(u: Uint8Array): string {
  let s = "";
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}

// Lecture bornée d'une adresse de la page (police, logo, image) : même règle d'adresse que la page étudiée.
export async function lireBorne(url: string, boucle: boolean, f: typeof fetch): Promise<Uint8Array> {
  // Logo ou image en ligne (data:) : décodé ici, sans réseau.
  const d = /^data:([^,;]*)(;base64)?,(.*)$/s.exec(url);
  if (d) {
    const brut = d[2] ? atob(d[3]) : decodeURIComponent(d[3]);
    if (brut.length > FICHIER_MAX_MO * 1024 * 1024) throw new Error("fichier trop gros");
    return d[2] ? Uint8Array.from(brut, (c) => c.charCodeAt(0)) : new TextEncoder().encode(brut);
  }
  // Redirections suivies à la main : chaque saut repasse par la garde des adresses (5 au plus).
  let adresse = url;
  let r: Response | null = null;
  for (let saut = 0; saut <= REDIRECTIONS_MAX; saut++) {
    adresseEtudiable(adresse, boucle);
    r = await f(adresse, { headers: { "user-agent": UA }, redirect: "manual", signal: AbortSignal.timeout(15_000) });
    const vers = r.status >= 300 && r.status < 400 ? r.headers.get("location") : null;
    if (!vers) break;
    await r.body?.cancel().catch(() => {});
    adresse = new URL(vers, adresse).href;
    r = null;
  }
  if (!r) throw new Error(`trop de redirections depuis ${url}`);
  if (!r.ok || !r.body) throw new Error(`${r.status} sur ${url}`);
  const max = FICHIER_MAX_MO * 1024 * 1024;
  if (Number(r.headers.get("content-length") ?? 0) > max) throw new Error("fichier trop gros");
  const lecteur = r.body.getReader();
  const morceaux: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await lecteur.read();
    if (done) break;
    n += value.byteLength;
    if (n > max) { await lecteur.cancel(); throw new Error("fichier trop gros"); }
    morceaux.push(value);
  }
  const tout = new Uint8Array(n);
  let o = 0;
  for (const m of morceaux) { tout.set(m, o); o += m.byteLength; }
  return tout;
}

/**
 * Chaîne de redirections HTTP d'une adresse, résolue avant la navigation (redirect: "manual", chaque saut gardé, 5 au
 * plus) : le navigateur part ensuite de l'adresse finale. Rend l'adresse finale ; lève une ErreurEtude si un saut est refusé.
 */
export async function resoudreRedirections(url: string, boucle: boolean, f: typeof fetch): Promise<string> {
  let adresse = url;
  for (let saut = 0; saut <= REDIRECTIONS_MAX; saut++) {
    let r: Response;
    try { r = await f(adresse, { headers: { "user-agent": UA }, redirect: "manual", signal: AbortSignal.timeout(15_000) }); } catch { return adresse; }
    await r.body?.cancel().catch(() => {});
    const vers = r.status >= 300 && r.status < 400 ? r.headers.get("location") : null;
    if (!vers) return adresse;
    const suivante = new URL(vers, adresse).href;
    try { adresseEtudiable(suivante, boucle); } catch { throw redirectionRefusee(new URL(url).hostname, suivante); }
    adresse = suivante;
  }
  return adresse;
}

/** Outils de l'étude dans le Worker : R2 pour les fichiers, captures et mesures par le navigateur de Browser Run. */
function outilsWorker(env: Env, compte: string, id: string, navigateur: NavigateurService, f: typeof fetch, journal: (l: string) => void) {
  const fichiers: { chemin: string; taille: number }[] = [];
  let total = 0;
  let pageMesure: Awaited<ReturnType<NavigateurService["newPage"]>> | null = null;
  const boucle = env.ENV === "local";
  const o: OutilsEtude = {
    lire: (url) => lireBorne(url, boucle, f),
    async ecrire(chemin, octets) {
      if (!CHEMIN_ETUDE.test(chemin)) throw new Error(`fichier d'étude inattendu : ${chemin}`);
      if (total + octets.byteLength > ETUDE_MAX_MO * 1024 * 1024) throw new ErreurEtude("trop-gros", `étude de plus de ${ETUDE_MAX_MO} Mo`);
      await env.ETUDES!.put(cleObjet(compte, id, chemin), octets);
      total += octets.byteLength;
      const deja = fichiers.findIndex((x) => x.chemin === chemin);
      if (deja >= 0) fichiers.splice(deja, 1);
      fichiers.push({ chemin, taille: octets.byteLength });
    },
    garde(u) { try { adresseEtudiable(u, boucle); } catch { throw redirectionRefusee(new URL(u).hostname, u); } },
    async decouper(_capture, zone, page) {
      return new Uint8Array(await page.screenshot({ clip: { x: 0, y: zone.y, width: 1440, height: zone.h }, fullPage: true }));
    },
    async mesurer(octets) {
      pageMesure ??= await navigateur.newPage({ viewport: { width: 200, height: 200 }, userAgent: UA, locale: "fr-FR" });
      const m = await pageMesure.evaluate(async (b64: string) => {
        try {
          const bin = atob(b64);
          const u = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
          const image = await createImageBitmap(new Blob([u]));
          const toile = new OffscreenCanvas(24, 24);
          const c = toile.getContext("2d")!;
          c.drawImage(image, 0, 0, 24, 24);
          const px = c.getImageData(0, 0, 24, 24).data;
          let [r, g, b, n] = [0, 0, 0, 0];
          for (let i = 0; i + 3 < px.length; i += 4) if (px[i + 3] > 128) { r += px[i]; g += px[i + 1]; b += px[i + 2]; n++; }
          return { cote: Math.max(image.width, image.height), rgb: n ? `rgb(${Math.round(r / n)}, ${Math.round(g / n)}, ${Math.round(b / n)})` : null };
        } catch { return { cote: 0, rgb: null }; }
      }, base64(octets));
      return { cote: m.cote, couleur: m.rgb ? versHex(m.rgb) : null };
    },
    // Pas de disque : la police de repli est posée par le studio (sa Figtree), pas copiée en R2.
    policeRepli: async () => new Uint8Array(0),
    journal,
  };
  // Écriture de la police de repli ignorée (fichier vide).
  const ecrire = o.ecrire;
  o.ecrire = (chemin, octets) => (chemin === "polices/figtree-variable.woff2" && octets.byteLength === 0 ? Promise.resolve() : ecrire(chemin, octets));
  return { o, fichiers };
}

/**
 * Navigateur gardé : chaque nouvelle requête de chaque page (navigations, sous-ressources, cadres) passe par la garde
 * des adresses et est abandonnée si elle est refusée ; une navigation refusée du cadre principal, ou un saut de
 * redirection de la page principale vers une adresse refusée, est retenu pour le message. data:, blob:, about: permis.
 */
export function navigateurGarde(n: NavigateurService, boucle: boolean): { navigateur: NavigateurService; refus: () => string | null } {
  let refus: string | null = null;
  const navigateur: NavigateurService = {
    close: () => n.close(),
    async newPage(o) {
      const page = await n.newPage(o);
      await page.context().route("**/*", async (route) => {
        const req = route.request();
        const u = req.url();
        if (/^(data|blob|about):/i.test(u)) return route.continue();
        let principal = false;
        try { principal = req.isNavigationRequest() && req.frame().parentFrame() === null; } catch { /* requête sans cadre */ }
        try { adresseEtudiable(u, boucle); } catch {
          if (principal) refus ??= u;
          return route.abort("blockedbyclient").catch(() => {});
        }
        return route.continue();
      });
      // Le navigateur suit les redirections HTTP sans repasser par `route` (et le `route.fetch` de @cloudflare/playwright
      // rend des réponses sans en-têtes, vu le 9/12 : pas de Location) : les sauts de la page principale sont relevés ici,
      // la redirection est résolue avant la navigation (resoudreRedirections) et l'adresse finale contrôlée après.
      page.on("request", (req) => {
        try {
          if (!req.isNavigationRequest() || req.frame().parentFrame() !== null) return;
          adresseEtudiable(req.url(), boucle);
        } catch { refus ??= req.url(); }
      });
      return page;
    },
  };
  return { navigateur, refus: () => refus };
}

function reponseRejouee(a: Appel, solde: number): Response {
  return json({ ...JSON.parse(a.reponse ?? "{}"), rejoue: true, credits: { debites: a.credits, solde } });
}

export async function routeEtude(env: Env, compte: Compte, corps: unknown, ouvrir: OuvrirNavigateur, f: typeof fetch): Promise<Response> {
  return avecNavigateur(env, compte, corps, ROUTE_ETUDE, GRILLE_CREDITS.etudeSite, ouvrir, async (navigateur, url, cle) => {
    const { o, fichiers } = outilsWorker(env, compte.id, cle, navigateur, f, () => {});
    // Redirections résolues et gardées avant la navigation ; etude.url reste l'adresse donnée, comme l'étude locale.
    const donnee = String((corps as { url?: unknown }).url).trim();
    const finale = await resoudreRedirections(url.href, env.ENV === "local", f);
    const etude = await etudierAvec(navigateur, finale === url.href ? donnee : finale, o);
    if (finale !== url.href) etude.url = donnee;
    return { etude, fichiers };
  });
}

/**
 * Visite filmée (lot W5) : la page défile comme dans la visite locale ; ses images viennent du screencast du protocole
 * Chrome (JPEG à chaque rendu de la page, datés par le navigateur), les clics sont datés par l'horloge de la page.
 */
export async function routeVisite(env: Env, compte: Compte, corps: unknown, ouvrir: OuvrirNavigateur, f: typeof fetch = (...a) => fetch(...a)): Promise<Response> {
  const brut = Number((corps as { secondes?: unknown } | null)?.secondes ?? VISITE_SECONDES.defaut);
  const secondes = Math.round(Math.min(VISITE_SECONDES.max, Math.max(VISITE_SECONDES.min, Number.isFinite(brut) ? brut : VISITE_SECONDES.defaut)));
  return avecNavigateur(env, compte, corps, ROUTE_VISITE, GRILLE_CREDITS.visiteSite, ouvrir, async (navigateur, url, cle) => {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 }, userAgent: UA, locale: "fr-FR" });
    const reponse = await page.goto(await resoudreRedirections(url.href, env.ENV === "local", f), { waitUntil: "load", timeout: 45_000 });
    try { adresseEtudiable(page.url(), env.ENV === "local"); } catch { throw redirectionRefusee(url.hostname, page.url()); }
    verifierPageChargee(reponse?.status() ?? null, await apercuPage(page), url.hostname);
    const cdp = await page.context().newCDPSession(page);
    const images: ImageVisite[] = [];
    let taille = 0;
    cdp.on("Page.screencastFrame", (e) => {
      cdp.send("Page.screencastFrameAck", { sessionId: e.sessionId }).catch(() => {});
      const jpeg = Uint8Array.from(atob(e.data), (x) => x.charCodeAt(0));
      taille += jpeg.byteLength;
      if (taille < VISITE_MAX_MO * 1024 * 1024) images.push({ t: e.metadata.timestamp ?? 0, jpeg });
    });
    const heurePage = () => page.evaluate(() => Date.now() / 1000);
    const clics: { t: number; x: number; y: number }[] = [];
    await cdp.send("Page.startScreencast", { format: "jpeg", quality: 80, maxWidth: 1440, maxHeight: 900, everyNthFrame: 1 });
    await parcourirPage(page, secondes, async (x, y) => { clics.push({ t: await heurePage(), x: Math.round(x), y: Math.round(y) }); });
    await cdp.send("Page.stopScreencast").catch(() => {});
    if (images.length < 2) throw new ErreurEtude("etude", `La visite de ${url.hostname} n'a donné aucune image : réessayez.`);
    const debut = images[0].t;
    const liste: ImageVisite[] = images.map((i) => ({ t: Math.max(0, Math.round((i.t - debut) * 1000) / 1000), jpeg: i.jpeg }));
    const fichiers: { chemin: string; taille: number }[] = [];
    const ecrire = async (chemin: string, octets: Uint8Array | Blob) => {
      await env.ETUDES!.put(cleObjet(compte.id, cle, chemin), octets instanceof Blob ? await octets.arrayBuffer() : octets);
      fichiers.push({ chemin, taille: octets instanceof Blob ? octets.size : octets.byteLength });
    };
    await ecrire("videos/visite.images", new Blob(partiesPaquet(1440, 900, liste) as BlobPart[]));
    const journal = { largeur: 1440, hauteur: 900, clics: clics.map((c) => ({ ...c, t: Math.max(0, Math.round((c.t - debut) * 1000) / 1000) })) };
    await ecrire("videos/visite.clics.json", new TextEncoder().encode(JSON.stringify(journal)));
    return { fichiers, images: liste.length, duree: liste.at(-1)!.t };
  });
}

// Parcours commun d'un appel qui ouvre un navigateur : adresse, clé, réservation, navigateur borné et toujours fermé,
// fin au grand livre (coût du temps de navigateur), remboursement et message clair sur échec.
async function avecNavigateur(env: Env, compte: Compte, corps: unknown, route: string, credits: number, ouvrir: OuvrirNavigateur,
  faire: (navigateur: NavigateurService, url: URL, cle: string) => Promise<Record<string, unknown>>): Promise<Response> {
  const c = (corps ?? {}) as { url?: unknown; idempotence?: unknown };
  if (!env.ETUDES) return echec(503, "configuration", "L'étude des sites n'est pas branchée sur ce service (stockage absent).");
  let url: URL;
  try { url = adresseEtudiable(String(c.url ?? ""), env.ENV === "local"); } catch (e) { return echec(400, "adresse", (e as Error).message); }
  if (!CLE.test(String(c.idempotence ?? ""))) return echec(400, "requete", "clé d'idempotence manquante ou invalide");
  const cle = String(c.idempotence);

  await expirer(env.DB, compte.id);
  const deja = await lireAppel(env.DB, compte.id, cle);
  if (deja?.etat === "en_cours") return echec(409, "en-cours", "cette étude est déjà en cours");
  if (deja?.etat === "fait") return reponseRejouee(deja, (await compteParId(env.DB, compte.id))?.solde ?? compte.solde);
  if (deja?.etat === "echec") await libererCleEchouee(env.DB, compte.id, cle);

  const res = await reserver(env.DB, compte.id, cle, route, credits, {
    // Une seule limite pour l'étude et la visite : ouvertures du navigateur par compte et par heure.
    coutReserve: coutNavigateur(DUREE_ETUDE_MAX_S), plafondJour: plafondJour(env), limiteHeure: LIMITE_HEURE_ETUDE, routesLimite: [ROUTE_ETUDE, ROUTE_VISITE],
  });
  if (res.etat === "rejoue") {
    if (res.appel.etat === "fait") return reponseRejouee(res.appel, (await compteParId(env.DB, compte.id))?.solde ?? compte.solde);
    return echec(409, "en-cours", "cette étude vient d'échouer dans un autre envoi : relancez-la");
  }
  if (res.etat === "en_cours") return echec(409, "en-cours", "cette étude est déjà en cours");
  if (res.etat === "limite-heure") return echec(429, "trop-de-demandes", `Trop d'études et de visites (${LIMITE_HEURE_ETUDE} par heure en tout) : réessayez dans une heure.`);
  if (res.etat === "plafond-jour") return echec(429, "plafond-jour", `Plafond de dépense du jour atteint pour ce compte (${plafondJour(env)} $). Aucun crédit n'a été débité. Réessayez demain.`);
  if (res.etat === "insuffisant") return echec(402, "credits", `Crédits insuffisants : ${res.credits} nécessaire, ${res.solde} restants.`, { credits: res.credits, solde: res.solde });
  if (res.etat !== "reserve") return echec(503, "indisponible", "étude refusée pour l'instant, réessayez");

  const debut = Date.now();
  const secondes = () => Math.round((Date.now() - debut) / 100) / 10;
  let navigateur: NavigateurService | null = null;
  let refusNavigation: () => string | null = () => null;
  try {
    const brut = await ouvrir(env);
    navigateur = brut;
    const garde = navigateurGarde(brut, env.ENV === "local");
    refusNavigation = garde.refus;
    const n = garde.navigateur;
    let minuteur: ReturnType<typeof setTimeout> | undefined;
    const limite = new Promise<never>((_, non) => { minuteur = setTimeout(() => non(new ErreurEtude("lent", `L'étude de ${url.hostname} a dépassé ${DUREE_ETUDE_MAX_S} s : le site est trop lent. Réessayez, ou partez d'un brief.`)), DUREE_ETUDE_MAX_S * 1000); });
    const resultat = await Promise.race([faire(n, url, cle), limite]).finally(() => clearTimeout(minuteur));
    await n.close().catch(() => {});
    navigateur = null;
    const duree = secondes();
    const reponse = { id: cle, ...resultat, secondes: duree };
    if (!(await terminer(env.DB, compte.id, cle, { modele: MODELE_ETUDE, jetons: { entree: 0, sortie: 0 }, cout: coutNavigateur(duree), reponse: JSON.stringify(reponse) }))) {
      return echec(504, "expire", "L'étude est arrivée après l'expiration de l'appel. Aucun crédit n'a été débité ; relancez-la.");
    }
    return json({ ...reponse, credits: { debites: credits, solde: res.solde } });
  } catch (e) {
    if (navigateur) await navigateur.close().catch(() => {});
    // Navigation du cadre principal refusée par la garde (redirection vers une adresse interne) : c'est la vraie cause.
    const refuse = refusNavigation();
    const err = refuse && !(e instanceof ErreurEtude && e.code === "adresse") ? redirectionRefusee(url.hostname, refuse) : expliquerErreur(e, url.hostname);
    const { solde } = await rembourser(env.DB, compte.id, cle, `${err.code} : ${(err.detail || err.message).slice(0, 300)}`, coutNavigateur(secondes()));
    return echec(STATUT[err.code] ?? 502, err.code === "etude" ? "etude" : err.code, `${err.message} Aucun crédit débité (solde : ${solde}).`);
  }
}

/** Un fichier d'une étude du compte, pour la copie dans le projet (OPFS). */
export async function routeFichierEtude(env: Env, compte: Compte, id: string, chemin: string): Promise<Response> {
  if (!env.ETUDES) return echec(503, "configuration", "L'étude des sites n'est pas branchée sur ce service (stockage absent).");
  if (!CLE.test(id) || !CHEMIN_ETUDE.test(chemin)) return echec(400, "requete", "fichier d'étude invalide");
  const o = await env.ETUDES.get(cleObjet(compte.id, id, chemin));
  if (!o) return echec(404, "introuvable", `fichier d'étude introuvable (gardé ${GARDE_ETUDES_H} h) : relancez l'étude`);
  const ext = chemin.split(".").pop()!;
  const type = ({ png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", svg: "image/svg+xml", woff2: "font/woff2", woff: "font/woff", ttf: "font/ttf", otf: "font/otf" } as Record<string, string>)[ext] ?? "application/octet-stream";
  return new Response(await o.arrayBuffer(), { headers: { "content-type": type, "cache-control": "private, no-store", "x-content-type-options": "nosniff" } });
}

/** Tâche planifiée : fichiers d'étude (etudes/) et vidéos de référence (reference/) de plus de 24 h supprimés de R2 (une règle de cycle de vie fait de même au déploiement). */
export async function purgerEtudes(env: Env, maintenant = new Date()): Promise<number> {
  const b = env.ETUDES;
  if (!b) return 0;
  const limite = maintenant.getTime() - GARDE_ETUDES_H * 3600_000;
  let n = 0;
  for (const prefix of ["etudes/", "reference/"]) {
    let curseur: string | undefined;
    for (let page = 0; page < 20; page++) {
      const l = await b.list({ prefix, cursor: curseur, limit: 1000 });
      const vieux = l.objects.filter((x) => x.uploaded.getTime() < limite).map((x) => x.key);
      if (vieux.length) { await b.delete(vieux); n += vieux.length; }
      if (!l.truncated) break;
      curseur = l.cursor;
    }
  }
  return n;
}
