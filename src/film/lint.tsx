// Sonde du contrôle de mise en page : montée par Film quand les props portent `lint: true`.
// Aux images demandées, elle mesure chaque nœud de texte visible (Range.getClientRects), relève les conteneurs
// qui le coupent, passe le tout aux règles de mise-en-page.ts et écrit « MS_LINT:{json} » dans la console,
// que le rendu récupère par onBrowserLog. Elle ne dessine rien.
import { useEffect, useMemo, useRef } from "react";
import { AbsoluteFill, useCurrentFrame, useDelayRender, useVideoConfig } from "remotion";
import { emettreMesureLint } from "./canal-lint";
import { analyserBoites, analyserFiligrane, cacheDansLeFilm, PREFIXE_LINT, type BoiteTexte, type Formes, type Rect } from "./mise-en-page";

function opaciteEffective(el: Element, racine: Element): number {
  let o = 1;
  const autour = racine.parentElement ? getComputedStyle(racine.parentElement).visibility : "visible";
  for (let e: Element | null = el; e && e !== racine.parentElement; e = e.parentElement) {
    const s = getComputedStyle(e);
    if (cacheDansLeFilm(s.visibility, autour) || s.display === "none") return 0;
    o *= Number(s.opacity);
  }
  return o;
}

const EN_LIGNE = new Set(["inline", "inline-block", "inline-flex", "contents"]);

function mesurer(racine: HTMLElement, largeur: number, hauteur: number): BoiteTexte[] {
  const cadre = racine.getBoundingClientRect();
  const kx = largeur / cadre.width;
  const ky = hauteur / cadre.height;
  const norme = (r: DOMRect): Rect => ({ x: (r.left - cadre.left) * kx, y: (r.top - cadre.top) * ky, l: r.width * kx, h: r.height * ky });
  const groupes = new Map<Element, number>();
  const boites: BoiteTexte[] = [];
  const parcours = document.createTreeWalker(racine, NodeFilter.SHOW_TEXT);
  for (let n = parcours.nextNode(); n; n = parcours.nextNode()) {
    const texte = n.textContent ?? "";
    const parent = n.parentElement;
    // Décor (aria-hidden, comme le grand guillemet des citations) : posé exprès, pas contrôlé.
    if (!texte.trim() || !parent || parent.closest("[aria-hidden='true']") || opaciteEffective(parent, racine) < 0.1) continue;
    const plage = document.createRange();
    plage.selectNodeContents(n);
    const rects = [...plage.getClientRects()].map(norme).filter((r) => r.l > 0.5 && r.h > 0.5);
    if (!rects.length) continue;
    // Groupe : le premier ancêtre en bloc (une ligne animée mot à mot forme un seul groupe).
    let bloc: Element = parent;
    while (bloc !== racine && bloc.parentElement && EN_LIGNE.has(getComputedStyle(bloc).display)) bloc = bloc.parentElement;
    if (!groupes.has(bloc)) groupes.set(bloc, groupes.size + 1);
    // Conteneurs qui coupent, jusqu'à la racine du film.
    const coupes: Rect[] = [];
    for (let e: Element | null = parent; e && e !== racine; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (s.overflowX !== "visible" || s.overflowY !== "visible") coupes.push(norme(e.getBoundingClientRect()));
    }
    // Taille de police à l'écran : la taille CSS multipliée par l'échelle des transformations du parent.
    const html = parent as HTMLElement;
    const echelle = html.offsetWidth > 0 ? parent.getBoundingClientRect().width / html.offsetWidth : 1;
    const police = parseFloat(getComputedStyle(parent).fontSize) * echelle * ky;
    // Mots coupés en leur milieu : un mot (sans espace ni trait d'union) sur deux lignes ; et un mot composé coupé à
    // son trait d'union (« vous- / même »), suite du premier usage. Une adresse porte un gluon (U+2060) après son trait
    // d'union (typographie.ts) : elle ne se coupe pas et n'est pas lue comme un mot composé.
    const motsCoupes: string[] = [];
    if (rects.length > 1) {
      for (const m of texte.matchAll(/[\p{L}\p{N}]+(?:[-‐][\p{L}\p{N}]+)+|[^\s\-‐–—/]{2,}/gu)) {
        const r = document.createRange();
        r.setStart(n, m.index!);
        r.setEnd(n, m.index! + m[0].length);
        const morceaux = [...r.getClientRects()].filter((x) => x.width > 0.5);
        const hauts = morceaux.map((x) => x.top);
        if (morceaux.length > 1 && Math.max(...hauts) - Math.min(...hauts) > morceaux[0].height * 0.5) motsCoupes.push(m[0]);
      }
    }
    boites.push({ groupe: groupes.get(bloc)!, texte, bloc: bloc.textContent ?? texte, police, rects, coupes, motsCoupes });
  }
  return boites;
}

// Pastille des sous-titres (data-ms="sous-titres") et boîtes de contenu : éléments visibles hors décor (aria-hidden) et
// hors fond de scène (data-ms-fond, la vidéo face caméra) qui ont un fond, une bordure ou une ombre, et les images. Leur texte (ou « une image ») nomme la boîte dans le message.
const VIDE = new Set(["", "none", "rgba(0, 0, 0, 0)", "transparent"]);
function mesurerFormes(racine: HTMLElement, largeur: number, hauteur: number): Formes {
  const cadre = racine.getBoundingClientRect();
  const kx = largeur / cadre.width;
  const ky = hauteur / cadre.height;
  const norme = (r: DOMRect): Rect => ({ x: (r.left - cadre.left) * kx, y: (r.top - cadre.top) * ky, l: r.width * kx, h: r.height * ky });
  const visible = (e: Element) => !e.closest("[aria-hidden='true']") && opaciteEffective(e, racine) >= 0.1;
  const pastilles = [...racine.querySelectorAll("[data-ms='sous-titres']")].filter(visible).map((e) => norme(e.getBoundingClientRect()));
  const contenus: Formes["contenus"] = [];
  if (!pastilles.length) return { pastilles, contenus };
  for (const e of racine.querySelectorAll("*")) {
    if (e.closest("[data-ms='sous-titres'], [data-ms-fond]") || !visible(e)) continue;
    const s = getComputedStyle(e);
    const image = ["IMG", "VIDEO", "CANVAS"].includes(e.tagName);
    const boite = !VIDE.has(s.backgroundColor) || s.backgroundImage !== "none" || parseFloat(s.borderTopWidth) > 0 || s.boxShadow !== "none";
    if (!image && !boite) continue;
    // Rognée par ses conteneurs qui coupent (la capture d'un navigateur dépasse sa vitre, masquée).
    let r = e.getBoundingClientRect();
    let [g, h, d, b] = [r.left, r.top, r.right, r.bottom];
    for (let a = e.parentElement; a && a !== racine; a = a.parentElement) {
      const sa = getComputedStyle(a);
      if (sa.overflowX === "visible" && sa.overflowY === "visible") continue;
      r = a.getBoundingClientRect();
      [g, h, d, b] = [Math.max(g, r.left), Math.max(h, r.top), Math.min(d, r.right), Math.min(b, r.bottom)];
    }
    const rect = norme(new DOMRect(g, h, d - g, b - h));
    if (rect.l < 4 || rect.h < 4) continue;
    const texte = ((e as HTMLElement).innerText ?? e.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 80);
    contenus.push({ texte: texte || (image ? "une image" : "un bloc"), rect });
  }
  return { pastilles, contenus };
}

// Image suivante : requestAnimationFrame, ou 100 ms au plus. Un onglet caché (Safari ouvert en arrière-plan par
// `ms rendre --navigateur safari`, fenêtre cachée de l'app) ne donne plus d'images : la sonde attendait sans fin et le
// rendu restait bloqué (finitions web, 13/12).
export const prochaineImage = () => new Promise<void>((ok) => {
  let fait = false;
  const fin = () => { if (!fait) { fait = true; ok(); } };
  requestAnimationFrame(fin);
  setTimeout(fin, 100);
});

export function SondeMiseEnPage({ images, filigrane = false }: { images: number[]; filigrane?: boolean }) {
  const image = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const ref = useRef<HTMLDivElement>(null);
  const actif = images.includes(image);
  // Attente rattachée à ce rendu (useDelayRender) : le rendu dans la page (@remotion/web-renderer) n'attend pas les
  // attentes globales et démontait la sonde avant sa mesure (essai du 8/12).
  const { delayRender, continueRender } = useDelayRender();
  // Une attente par image contrôlée : l'image n'est pas capturée avant la mesure.
  const poignee = useMemo(() => (actif ? delayRender(`contrôle de mise en page, image ${image}`) : null), [actif, image, delayRender]);
  useEffect(() => {
    if (poignee === null) return;
    let fini = false;
    (async () => {
      try {
        await document.fonts.ready;
        await Promise.all([...document.images].map((i) => i.decode().catch(() => undefined)));
        await prochaineImage();
        await prochaineImage();
        const racine = ref.current?.parentElement;
        if (!racine) throw new Error("racine du film introuvable");
        const boites = mesurer(racine, width, height);
        const formes = mesurerFormes(racine, width, height);
        const cadre = { largeur: width, hauteur: height };
        const defauts = [...analyserBoites(boites, cadre, formes), ...analyserFiligrane(boites, cadre, filigrane)];
        // Dans la page : canal signé (src/film/canal-lint.ts) ; rendu serveur : la console, lue par onBrowserLog.
        const m = { image, textes: boites.length, defauts };
        if (!emettreMesureLint(m)) console.log(PREFIXE_LINT + JSON.stringify(m));
      } catch (e) {
        const m = { image, erreur: String(e) };
        if (!emettreMesureLint(m)) console.log(PREFIXE_LINT + JSON.stringify(m));
      } finally {
        if (!fini) { fini = true; continueRender(poignee); }
      }
    })();
  }, [poignee, image, width, height, filigrane]);
  return <AbsoluteFill ref={ref} style={{ pointerEvents: "none" }} />;
}
