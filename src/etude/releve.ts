// Relevé d'une page ouverte, commun à l'étude locale (Playwright) et à l'étude par Browser Run (lot W5) : attente du
// rendu, bandeaux de cookies, et lecture dans la page des textes, couleurs, police, logo, sections, citations, images.
// Rien ici ne touche au disque : le code tourne dans la page étudiée (page.evaluate).
import type { Page } from "playwright";
import type { ApercuPage } from "./blocage";

export const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36";

// Attendre que la page soit vraiment rendue : réseau calme, polices prêtes, feuilles de style chargées.
// Une capture prise trop tôt donne une page sans CSS, et donc une palette fausse (vu le 7/12 sous charge).
export async function pagePrete(page: Page) {
  await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => {});
  await page.evaluate(async () => {
    await document.fonts.ready;
    const liens = [...document.querySelectorAll("link[rel='stylesheet']")] as HTMLLinkElement[];
    const debut = performance.now();
    while (liens.some((l) => !l.sheet) && performance.now() - debut < 8000) await new Promise((r) => setTimeout(r, 100));
  }).catch(() => {});
  // Défilement jusqu'en bas puis retour en haut : déclenche les images et fonds chargés en différé.
  await page.evaluate(async () => {
    const h = Math.min(document.documentElement.scrollHeight, 6000);
    for (let y = 0; y < h; y += 600) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); }
    window.scrollTo(0, 0);
  }).catch(() => {});
  await page.waitForLoadState("networkidle", { timeout: 6_000 }).catch(() => {});
  await page.waitForTimeout(600);
}

export async function masquerBandeaux(page: Page) {
  // Clic sur un bouton d'acceptation, puis masquage de ce qui ressemble encore à un bandeau.
  const bouton = page.getByRole("button", { name: /tout accepter|accepter|j'accepte|accept all|accept|ok|compris/i }).first();
  if (await bouton.isVisible().catch(() => false)) await bouton.click({ timeout: 2000 }).catch(() => {});
  await page.addStyleTag({
    content: `[id*="cookie" i],[class*="cookie" i],[id*="consent" i],[class*="consent" i],[id*="didomi" i],
      [id*="axeptio" i],[class*="axeptio" i],[id*="tarteaucitron" i],[id*="onetrust" i],[class*="cmp" i],
      [id*="gdpr" i],[class*="gdpr" i]{display:none!important}`,
  }).catch(() => {});
  await page.waitForTimeout(300);
}

export async function relever(page: Page) {
  return page.evaluate(() => {
    const txt = (e: Element | null) => (e?.textContent ?? "").replace(/\s+/g, " ").trim();
    const visibles = (sel: string) =>
      [...document.querySelectorAll(sel)].filter((e) => (e as HTMLElement).offsetParent !== null || e.tagName === "BODY");
    const style = (e: Element) => getComputedStyle(e);

    // Convertit une valeur CSS quelconque (#hex, nom, hsl) en rgb() calculé.
    const couleurCalculee = (v: string) => {
      if (!v) return "";
      const sonde = document.createElement("span");
      sonde.style.color = v;
      document.body.appendChild(sonde);
      const c = getComputedStyle(sonde).color;
      sonde.remove();
      return sonde.style.color ? c : "";
    };

    const h1 = visibles("h1")[0] ?? null;
    const boutons = visibles("button, a[class*='btn' i], a[class*='button' i], [role='button'], input[type='submit']");
    const fondsSections = [document.body, ...visibles("main, section, header").slice(0, 4)];

    // Police : famille calculée du titre, puis ses @font-face dans les feuilles lisibles.
    const familleDe = (e: Element | null) => (e ? style(e).fontFamily.split(",")[0].replace(/["']/g, "").trim() : "");
    const famille = familleDe(h1) || familleDe(document.body);
    const faces: { poids: string; url: string }[] = [];
    for (const feuille of [...document.styleSheets]) {
      let regles: CSSRuleList;
      try { regles = feuille.cssRules; } catch { continue; }
      for (const r of [...regles]) {
        if (!(r instanceof CSSFontFaceRule)) continue;
        const f = r.style.getPropertyValue("font-family").replace(/["']/g, "").trim();
        if (f !== famille) continue;
        const src = r.style.getPropertyValue("src");
        const urls = [...src.matchAll(/url\(["']?([^"')]+)["']?\)\s*(?:format\(["']?([\w-]+)["']?\))?/g)];
        const choisi = urls.find((u) => (u[2] ?? u[1]).includes("woff2")) ?? urls[0];
        if (!choisi) continue;
        const base = feuille.href ?? document.baseURI;
        faces.push({ poids: r.style.getPropertyValue("font-weight") || "400", url: new URL(choisi[1], base).href });
      }
    }

    // Logo : image ou SVG dans l'en-tête, sinon icône de grande taille.
    const entete = document.querySelector("header") ?? document.body;
    const img = [...entete.querySelectorAll("img")].find((i) =>
      /logo/i.test(i.alt + i.src + i.className + (i.parentElement?.className ?? "")) || i.closest("a[href='/']"));
    const svg = !img ? (entete.querySelector("a[href='/'] svg, [class*='logo' i] svg, svg[class*='logo' i]") as SVGElement | null) : null;
    const icone = document.querySelector("link[rel='apple-touch-icon'], link[rel='icon'][sizes]") as HTMLLinkElement | null;

    // Sections : le bloc qui porte chaque titre h2, en coordonnées de page.
    const blocs: { titre: string; y: number; h: number }[] = [];
    const vusBlocs = new Set<Element>();
    for (const h2 of visibles("h2").slice(0, 8)) {
      let bloc: Element | null = h2.parentElement;
      while (bloc && bloc !== document.body) {
        const r = bloc.getBoundingClientRect();
        if (r.height >= 250 && r.width >= 800) break;
        bloc = bloc.parentElement;
      }
      const r = (bloc && bloc !== document.body ? bloc : h2).getBoundingClientRect();
      if (bloc && vusBlocs.has(bloc)) continue;
      if (bloc) vusBlocs.add(bloc);
      const y = Math.max(0, r.top + window.scrollY - 24);
      blocs.push({ titre: txt(h2), y: Math.round(y), h: Math.round(Math.max(r.height + 48, 320)) });
    }

    // Citations de clients : blockquote ou blocs « avis », « témoignage », « review ».
    const propre = (t: string) => t.replace(/^[«"“\s]+|[»"”\s]+$/g, "").trim();
    const citations: { texte: string; auteur: string }[] = [];
    const candidats = visibles("blockquote, [class*='testimonial' i], [class*='temoignage' i], [class*='review' i] , [class*='avis' i] q");
    for (const c of candidats) {
      const auteurEl = c.querySelector("cite, figcaption, footer, [class*='author' i], [class*='auteur' i], strong");
      const auteur = txt(auteurEl);
      const clone = c.cloneNode(true) as Element;
      clone.querySelectorAll("cite, figcaption, footer, [class*='author' i], [class*='auteur' i], strong, h2, h3").forEach((e) => e.remove());
      const texte = propre(txt(clone));
      if (texte.length >= 30 && texte.length <= 300 && !citations.some((x) => x.texte === texte)) citations.push({ texte, auteur });
      if (citations.length >= 5) break;
    }
    // Témoignages sans balise dédiée : un paragraphe entre guillemets, l'auteur dans l'élément suivant.
    for (const e of visibles("p, figure, li, div")) {
      if (citations.length >= 5) break;
      if (e.children.length > 0 && e.tagName !== "P") continue;
      const brut = txt(e);
      if (!/^[«“"]/.test(brut) || !/[»”"]$/.test(brut)) continue;
      const texte = propre(brut);
      if (texte.length < 30 || texte.length > 300 || citations.some((x) => x.texte === texte)) continue;
      const auteur = txt(e.nextElementSibling).slice(0, 100);
      citations.push({ texte, auteur });
    }

    // Grandes images de la page (photos de réalisations, produits) pour la scène « image ».
    const images = [...document.querySelectorAll("img")]
      .filter((i) => i.naturalWidth >= 700 && i.naturalHeight >= 400 && !/logo|icon|sprite/i.test(i.src + i.className))
      .map((i) => ({ src: i.currentSrc || i.src, alt: (i.alt || "").trim().slice(0, 90) }))
      .filter((x, k, l) => l.findIndex((y) => y.src === x.src) === k)
      .slice(0, 8);

    // Charte enrichie (lot 0.3). Cartes : blocs remplis, ni pleine largeur ni minuscules, avec ombre, bordure ou coins
    // arrondis. Boutons : rayon et hauteur. Paragraphes : couleur, pesée par la longueur du texte. Couleurs de la page :
    // fonds pesés par leur surface, textes par leur longueur.
    const vue = window.innerWidth * window.innerHeight;
    const cartes: { fond: string; bordure: string | null; rayon: number; ombre: string; aire: number }[] = [];
    const couleurs: { couleur: string; poids: number }[] = [];
    for (const e of [...document.querySelectorAll("body *")].slice(0, 2500)) {
      const st = style(e);
      const r = e.getBoundingClientRect();
      const aire = r.width * r.height;
      if (aire >= 3000 && st.backgroundColor !== "rgba(0, 0, 0, 0)") couleurs.push({ couleur: st.backgroundColor, poids: aire / 1000 });
      const texteDirect = [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent ?? "").join("").trim().length;
      if (texteDirect && aire > 0) couleurs.push({ couleur: st.color, poids: texteDirect * parseFloat(st.fontSize) / 40 });
      if (aire < 15_000 || aire > vue * 0.6 || r.width > window.innerWidth * 0.9 || st.backgroundColor === "rgba(0, 0, 0, 0)") continue;
      const rayon = parseFloat(st.borderTopLeftRadius) || 0;
      const bordure = parseFloat(st.borderTopWidth) >= 1 && st.borderTopStyle !== "none" ? st.borderTopColor : null;
      const ombre = st.boxShadow;
      if ((ombre && ombre !== "none") || bordure || rayon >= 4) cartes.push({ fond: st.backgroundColor, bordure, rayon, ombre, aire });
    }
    const obsCharte = {
      cartes,
      boutons: boutons.map((e) => ({ rayon: parseFloat(style(e).borderTopLeftRadius) || 0, hauteur: e.getBoundingClientRect().height })).filter((b) => b.hauteur > 0),
      secondaires: visibles("p").map((e) => ({ couleur: style(e).color, poids: txt(e).length })).filter((s) => s.poids > 0),
      couleurs,
    };

    // Thème sombre déclaré (.dark, [data-theme=dark]) : variables de fond, de texte et d'accent. Les valeurs « nues »
    // à la shadcn (« 222 47% 11% ») sont des teintes HSL ; le canevas convertit tout (hsl, oklch, noms) en rgb.
    const toile = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    const versRgb = (v: string) => {
      if (!toile || !v) return "";
      const valeur = /^[\d.]+\s+[\d.]+%\s+[\d.]+%$/.test(v) ? `hsl(${v})` : v;
      toile.fillStyle = "#010203";
      toile.fillStyle = valeur;
      if (toile.fillStyle === "#010203" && valeur !== "#010203") return "";
      toile.clearRect(0, 0, 1, 1);
      toile.fillRect(0, 0, 1, 1);
      const [r, g, b] = toile.getImageData(0, 0, 1, 1).data;
      return `rgb(${r}, ${g}, ${b})`;
    };
    const varsSombres = new Map<string, string>();
    for (const feuille of [...document.styleSheets]) {
      let regles: CSSRuleList;
      try { regles = feuille.cssRules; } catch { continue; }
      for (const r of [...regles]) {
        if (!(r instanceof CSSStyleRule) || !/(^|[\s,])(\.dark|\[data-theme=["']?dark["']?\])\b/.test(r.selectorText)) continue;
        for (const nom of ["--background", "--foreground", "--primary", "--accent"]) {
          const v = r.style.getPropertyValue(nom).trim();
          if (v && !varsSombres.has(nom)) varsSombres.set(nom, v);
        }
      }
    }
    const sombre = varsSombres.size
      ? { fond: versRgb(varsSombres.get("--background") ?? ""), texte: versRgb(varsSombres.get("--foreground") ?? ""), accent: versRgb(varsSombres.get("--primary") ?? varsSombres.get("--accent") ?? "") }
      : null;

    return {
      obsCharte,
      sombre,
      blocs,
      citations,
      images,
      langue: (document.documentElement.lang || "fr").slice(0, 2).toLowerCase(),
      titre: document.title.trim(),
      description: document.querySelector("meta[name='description']")?.getAttribute("content")?.trim() ?? "",
      h1: txt(h1),
      h2: visibles("h2").map(txt).filter(Boolean).slice(0, 10),
      paragraphes: visibles("main p, section p, p").map(txt).filter((t) => t.length > 30).slice(0, 8).map((t) => t.slice(0, 300)),
      boutons: [...new Set(boutons.map(txt).filter((t) => t && t.length < 40))].slice(0, 10),
      texteSource: txt(document.body).slice(0, 20000),
      obs: {
        fonds: fondsSections.map((e) => style(e).backgroundColor),
        titres: [h1, ...visibles("h2").slice(0, 4)].filter(Boolean).map((e) => style(e as Element).color),
        accents: [
          ...boutons.map((e) => style(e).backgroundColor),
          ...visibles("h1 span, h1 em, h1 mark, h1 strong").map((e) => style(e).color),
          // Recensement de la page : fonds pondérés par leur surface (un bandeau de marque pèse lourd), couleur des liens.
          ...[...document.querySelectorAll("body *")].slice(0, 2500).flatMap((e) => {
            const r = e.getBoundingClientRect();
            const aire = r.width * r.height;
            const st = style(e);
            const fond = aire >= 3000 ? Array(Math.min(20, Math.ceil(aire / 40_000))).fill(st.backgroundColor) : [];
            return e.tagName === "A" && aire > 0 ? [...fond, st.color] : fond;
          }),
          // Variables de marque déclarées sur la racine : comptées trois fois, c'est l'intention du site.
          ...["--accent", "--primary", "--brand", "--color-primary", "--color-accent", "--couleur-accent"]
            .map((v) => couleurCalculee(getComputedStyle(document.documentElement).getPropertyValue(v).trim()))
            .filter(Boolean)
            .flatMap((c) => [c, c, c]),
        ],
      },
      famille,
      faces,
      logo: img ? { type: "img" as const, src: img.currentSrc || img.src } : svg ? { type: "svg" as const, xml: svg.outerHTML } : icone ? { type: "img" as const, src: icone.href } : null,
    };
  });
}

/** Titre, début du texte et adresses des cadres et scripts : de quoi reconnaître une page de protection anti-robot. */
export async function apercuPage(page: Page): Promise<ApercuPage> {
  return page.evaluate(() => {
    const texte = (document.body?.innerText ?? "").replace(/\s+/g, " ").trim();
    const marques = [...document.querySelectorAll("iframe[src], script[src], form[action], [id], [class]")].slice(0, 400)
      .map((e) => (e.getAttribute("src") ?? e.getAttribute("action") ?? "") + " " + (e.id ?? "") + " " + (typeof e.className === "string" ? e.className : ""))
      .filter((x) => x.trim());
    return { titre: document.title ?? "", texte: texte.slice(0, 600), longueur: texte.length, marques };
  }).catch(() => ({ titre: "", texte: "", longueur: 0, marques: [] }));
}

export type Releve = Awaited<ReturnType<typeof relever>>;
