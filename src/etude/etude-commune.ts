// Étude d'un site sans disque (lot W5) : le même parcours pour l'étude locale (Playwright, fichiers dans le dossier du
// film) et pour l'étude par Cloudflare Browser Run (Worker, fichiers en R2). Ce qui dépend du lieu passe par `OutilsEtude` :
// lire une adresse, écrire un fichier, découper une capture, mesurer une image, la police de repli.
import type { Page } from "playwright";
import { choisirCharte, choisirPalette, fondDuLogo, versHex } from "./couleurs";
import type { Etude } from "./etudier";
import { expliquerErreur, verifierPageChargee } from "./blocage";
import { apercuPage, masquerBandeaux, pagePrete, relever, UA, type Releve } from "./releve";

/** Ce que l'étude demande au navigateur : une page aux options de Playwright (Browser de Playwright ou de Cloudflare). */
export type NavigateurEtude = {
  newPage(o: { viewport: { width: number; height: number }; deviceScaleFactor?: number; isMobile?: boolean; hasTouch?: boolean; userAgent: string; locale: string }): Promise<Page>;
};

export type OutilsEtude = {
  /** Octets d'une adresse de la page (police, logo, image). Lève une erreur si elle est inaccessible ou refusée. */
  lire(url: string): Promise<Uint8Array>;
  /** Écrit un fichier du film (chemin relatif au dossier du film). */
  ecrire(chemin: string, octets: Uint8Array): Promise<void>;
  /** Découpe une bande de la capture d'ordinateur (1440 px de large) ; null si impossible. */
  decouper(capture: { chemin: string; octets: Uint8Array }, zone: { y: number; h: number }, page: Page): Promise<Uint8Array | null>;
  /** Plus grand côté et couleur moyenne des pixels opaques d'une image matricielle (null si illisible). */
  mesurer(octets: Uint8Array, nom: string): Promise<{ cote: number; couleur: string | null }>;
  /** Figtree variable, la police de repli. */
  policeRepli(): Promise<Uint8Array>;
  journal(ligne: string): void;
  /** Contrôle de l'adresse finale d'une page après redirection (Worker : la garde des adresses) ; lève une erreur. */
  garde?(url: string): void;
};

export const LOGO_MIN = 80;
// Police (site, Google Fonts, Figtree) : module léger, partagé avec le studio web (charte du sujet).
import { extension, policeAvec } from "./police-commune";
export { extension, policeAvec } from "./police-commune";

export function lireSombre(s: { fond: string; texte: string; accent: string } | null): Etude["sombre"] {
  if (!s) return null;
  const r: NonNullable<Etude["sombre"]> = {};
  for (const k of ["fond", "texte", "accent"] as const) { const h = versHex(s[k]); if (h) r[k] = h; }
  return Object.keys(r).length ? r : null;
}

/** Logo écrit à la racine du film (logo.svg, logo.png…), avec sa couleur moyenne ; une favicon trop petite est écartée. */
export async function logoAvec(logo: Releve["logo"], o: OutilsEtude): Promise<{ nom: string | null; couleur: string | null }> {
  if (!logo) return { nom: null, couleur: null };
  try {
    if (logo.type === "svg") {
      const xml = logo.xml.includes("xmlns=") ? logo.xml : logo.xml.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
      await o.ecrire("logo.svg", new TextEncoder().encode(xml));
      return { nom: "logo.svg", couleur: null };
    }
    const ext = (extension(logo.src) || ".png").toLowerCase();
    const nom = `logo${[".png", ".svg", ".jpg", ".jpeg", ".webp"].includes(ext) ? ext : ".png"}`;
    const octets = await o.lire(logo.src);
    if (nom === "logo.svg") { await o.ecrire(nom, octets); return { nom, couleur: null }; }
    const m = await o.mesurer(octets, nom);
    if (m.cote < LOGO_MIN) return { nom: null, couleur: null }; // une favicon de 16 ou 32 px n'est pas un logo affichable en grand
    await o.ecrire(nom, octets);
    return { nom, couleur: m.couleur };
  } catch {
    return { nom: null, couleur: null };
  }
}

export async function imagesAvec(images: { src: string; alt: string }[], o: OutilsEtude): Promise<Etude["images"]> {
  const sortie: Etude["images"] = [];
  for (const [i, im] of images.entries()) {
    try {
      const ext = (extension(im.src) || ".jpg").toLowerCase();
      const nom = `images/site-${i + 1}${[".jpg", ".jpeg", ".png", ".webp"].includes(ext) ? ext : ".jpg"}`;
      await o.ecrire(nom, await o.lire(im.src));
      sortie.push({ image: nom, alt: im.alt });
    } catch { /* image inaccessible */ }
  }
  return sortie;
}

/**
 * Étude complète d'une adresse : captures, sections, textes, palette, charte, police, logo, images. Rend etude.json (non
 * écrit). Une page de protection anti-robot ou une erreur HTTP sans contenu arrête l'étude ; toute erreur sort en
 * ErreurEtude au message clair (src/etude/blocage.ts).
 */
export async function etudierAvec(navigateur: NavigateurEtude, url: string, o: OutilsEtude): Promise<Etude> {
  const hote = (() => { try { return new URL(url).hostname || url; } catch { return url; } })();
  try {
    return await parcourir(navigateur, url, o, hote);
  } catch (e) {
    throw expliquerErreur(e, hote);
  }
}

async function parcourir(navigateur: NavigateurEtude, url: string, o: OutilsEtude, hote: string): Promise<Etude> {
  const desktop = await navigateur.newPage({ viewport: { width: 1440, height: 900 }, userAgent: UA, locale: "fr-FR" });
  const reponse = await desktop.goto(url, { waitUntil: "load", timeout: 45_000 });
  o.garde?.(desktop.url());
  verifierPageChargee(reponse?.status() ?? null, await apercuPage(desktop), hote);
  o.journal("  étude : page chargée, relevé des textes et des couleurs…");
  await pagePrete(desktop);
  await masquerBandeaux(desktop);
  const r = await relever(desktop);
  const hauteur = Math.min(3200, await desktop.evaluate(() => document.documentElement.scrollHeight));
  const capture = new Uint8Array(await desktop.screenshot({ clip: { x: 0, y: 0, width: 1440, height: hauteur }, fullPage: true }));
  await o.ecrire("captures/desktop.png", capture);
  const sections: Etude["sections"] = [];
  for (const b of r.blocs) {
    const h = Math.min(900, b.h, hauteur - b.y);
    if (h < 200) continue;
    const image = `captures/section-${sections.length + 1}.png`;
    const bande = await o.decouper({ chemin: "captures/desktop.png", octets: capture }, { y: b.y, h }, desktop).catch(() => null);
    if (!bande) continue;
    await o.ecrire(image, bande);
    sections.push({ titre: b.titre, image });
  }

  o.journal("  étude : capture ordinateur faite, capture téléphone…");
  const mobile = await navigateur.newPage({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: UA, locale: "fr-FR",
  });
  await mobile.goto(url, { waitUntil: "load", timeout: 45_000 });
  o.garde?.(mobile.url());
  await pagePrete(mobile);
  await masquerBandeaux(mobile);
  const hMobile = Math.min(1700, await mobile.evaluate(() => document.documentElement.scrollHeight));
  await o.ecrire("captures/mobile.png", new Uint8Array(await mobile.screenshot({ clip: { x: 0, y: 0, width: 390, height: hMobile }, fullPage: true })));

  o.journal("  étude : police, logo et images…");
  const { police, source } = await policeAvec(r.famille, r.faces, o);
  const palette = choisirPalette(r.obs);
  const logo = await logoAvec(r.logo, o);
  return {
    url,
    date: new Date().toISOString(),
    langue: r.langue,
    titre: r.titre,
    description: r.description,
    h1: r.h1,
    h2: r.h2,
    paragraphes: r.paragraphes,
    boutons: r.boutons,
    texteSource: r.texteSource,
    palette,
    police,
    policeSource: source,
    logo: logo.nom,
    logoFond: logo.nom ? fondDuLogo(logo.couleur, palette) : null,
    captures: { desktop: "captures/desktop.png", mobile: "captures/mobile.png" },
    sections,
    citations: r.citations,
    images: await imagesAvec(r.images, o),
    charte: choisirCharte(r.obsCharte, palette),
    sombre: lireSombre(r.sombre),
  };
}
