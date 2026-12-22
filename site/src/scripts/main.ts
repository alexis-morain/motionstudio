// MotionStudio, page publique : défilement (Lenis), couture du hero et couleur d'en-tête par chapitre (GSAP
// ScrollTrigger), entrées (Motion), film du haut, champ géant, barre de rendu, liste de fonctions.
// Tout le contenu est lisible sans ce script ; `html[data-anim]` n'existe que si le mouvement est permis.
import Lenis from "lenis";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { animate } from "motion";

gsap.registerPlugin(ScrollTrigger);

const doc = document.documentElement;
const calme = matchMedia("(prefers-reduced-motion: reduce)");
const anime = !calme.matches;
const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector<T>(s);
const $$ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => [...r.querySelectorAll<T>(s)];
const T: Record<string, string> = JSON.parse($("#textes")?.textContent || "{}");
const en = doc.lang === "en";
const jouer = (v: HTMLVideoElement) => { const p = v.play(); if (p) p.catch(() => {}); };

if (anime) doc.dataset.anim = "1";

// ───────── Défilement ─────────
let lenis: Lenis | null = null;
if (anime) {
  lenis = new Lenis({ lerp: 0.12, wheelMultiplier: 1 });
  lenis.on("scroll", ScrollTrigger.update);
  gsap.ticker.add((t) => lenis!.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
}
$$<HTMLAnchorElement>('a[href^="#"]').forEach((a) => {
  a.addEventListener("click", (e) => {
    const cible = a.hash.length > 1 ? document.getElementById(a.hash.slice(1)) : null;
    if (!cible) return;
    e.preventDefault();
    $<HTMLDetailsElement>("details.menu")?.removeAttribute("open");
    if (lenis) lenis.scrollTo(cible, { offset: 0, duration: 1.1 });
    else cible.scrollIntoView();
    history.replaceState(null, "", a.hash);
  });
});

// ───────── Hero : le champ orange monte jusqu'à submerger les deux lignes ─────────
const hero = $(".hero");
const fond = $("[data-hero-fond]");
const fenetre = $("[data-hero-fenetre]");
const interne = $("[data-hero-interne]");
if (anime && hero && fond && fenetre && interne) {
  const mm = gsap.matchMedia();
  mm.add({ mobile: "(max-width: 900px)", bureau: "(min-width: 901px)" }, (ctx) => {
    const depart = ctx.conditions?.mobile ? 46 : 50;
    const tl = gsap.timeline({
      defaults: { ease: "none" },
      scrollTrigger: { trigger: hero, start: "top top", end: "bottom bottom", scrub: true },
    });
    tl.fromTo(fond, { yPercent: depart }, { yPercent: 0, duration: 0.85 }, 0);
    tl.fromTo(fenetre, { yPercent: depart }, { yPercent: 0, duration: 0.85 }, 0);
    tl.fromTo(interne, { yPercent: -depart }, { yPercent: 0, duration: 0.85 }, 0);
    tl.to({}, { duration: 0.15 });
  });
}

// ───────── Couleur d'en-tête par chapitre, 300 ms (transition CSS) ─────────
const barre = $(".barre");
const chapitres = $$("[data-chapitre]");
if (barre && chapitres.length) {
  let courant = barre.dataset.ink;
  const choisir = () => {
    const y = (barre as HTMLElement).offsetHeight / 2;
    let nom = "papier";
    for (const s of chapitres) {
      const r = s.getBoundingClientRect();
      if (r.top <= y && r.bottom > y) { nom = s.dataset.chapitre!; break; }
    }
    if (hero && nom === "papier" && anime) {
      const r = hero.getBoundingClientRect();
      if (r.top <= y && r.bottom > y) {
        const total = r.height - innerHeight;
        const p = total > 0 ? -r.top / total : 0;
        nom = p >= 0.8 ? "accent" : "papier";
      }
    }
    if (nom !== courant) { courant = nom; (barre as HTMLElement).dataset.ink = nom; }
  };
  let attente = false;
  const planifier = () => { if (attente) return; attente = true; requestAnimationFrame(() => { attente = false; choisir(); }); };
  addEventListener("scroll", planifier, { passive: true });
  addEventListener("resize", planifier);
  choisir();
}

// ───────── Entrées : une fois, échelonnées de 70 ms, 24 px ─────────
if (anime && "IntersectionObserver" in window) {
  let lot = 0;
  let dernier = 0;
  const entrees = new IntersectionObserver((es) => {
    for (const e of es) {
      if (!e.isIntersecting) continue;
      const el = e.target as HTMLElement;
      entrees.unobserve(el);
      const now = performance.now();
      if (now - dernier > 140) lot = 0;
      dernier = now;
      const delai = Math.min(lot++, 6) * 0.07;
      const a = animate(el, { opacity: [0.25, 1], transform: ["translateY(24px)", "translateY(0px)"] }, { duration: 0.8, delay: delai, ease: [0.16, 1, 0.3, 1] });
      a.finished.then(() => { el.classList.add("vu"); el.style.opacity = ""; el.style.transform = ""; });
    }
  }, { rootMargin: "0px 0px -8% 0px" });
  $$(".entre").forEach((el) => entrees.observe(el));
}

// ───────── Images qui échouent (connexion coupée, serveur de test limité) : on les redemande ─────────
// Les vignettes de la bande et les affiches des vidéos ne doivent jamais rester vides : jusqu'à 5 essais, de plus en plus espacés.
const redemander = (url: string, essai: number, fini: (url: string) => void) => {
  const sonde = new Image();
  sonde.onload = () => fini(url);
  sonde.onerror = () => { if (essai < 5) setTimeout(() => redemander(url, essai + 1, fini), 300 * essai); };
  sonde.src = essai === 0 ? url : `${url}${url.includes("?") ? "&" : "?"}r=${essai}`;
};
const soigner = (img: HTMLImageElement) => {
  if (img.complete && img.naturalWidth > 0) return;
  const url = img.getAttribute("src") || "";
  const refaire = () => { if (img.naturalWidth === 0) redemander(url.split("?")[0], 1, (u) => { img.src = u; }); };
  img.addEventListener("error", refaire, { once: true });
  if (img.complete) refaire();
};
const soignerTout = () => $$<HTMLImageElement>("[data-scene] img").forEach(soigner);
soignerTout();
addEventListener("load", () => { soignerTout(); setTimeout(soignerTout, 1500); });
$$<HTMLVideoElement>("video[poster]").forEach((v) => {
  const url = v.getAttribute("poster")!;
  const sonde = new Image();
  sonde.onerror = () => redemander(url, 1, (u) => { v.poster = u; });
  sonde.src = url;
});
if ("IntersectionObserver" in window) {
  const bande = $(".bande");
  if (bande) new IntersectionObserver((es) => { if (es[0].isIntersecting) soignerTout(); }, { rootMargin: "300px" }).observe(bande);
}

// ───────── Film du haut : trois versions, bande des scènes ─────────
const VERSIONS: Record<string, { src: string; reel: string; debuts: number[] }> = {
  "16x9": { src: "film-16x9", reel: "fr", debuts: [0, 2.87, 4.53, 8.7, 12.37, 17.33, 20.5] },
  "9x16": { src: "film-9x16", reel: "fr", debuts: [0, 2.87, 4.53, 8.7, 12.37, 17.33, 20.5] },
  en: { src: "film-en", reel: "en", debuts: [0, 3.17, 4.83, 9.0, 12.67, 17.93, 21.1] },
};
const film = $<HTMLVideoElement>("[data-film]");
if (film) {
  const stade = $("[data-scene-film]")!;
  const lecture = $<HTMLButtonElement>("[data-lecture]")!;
  const vignettes = $$<HTMLButtonElement>("[data-scene]");
  const legende = $("[data-legende-version]")!;
  const legendes = JSON.parse(legende.dataset.legendes || "{}");
  const arias = JSON.parse(film.dataset.aria || "{}");
  let version = $<HTMLButtonElement>("[data-version][aria-pressed='true']")?.dataset.version || (en ? "en" : "16x9");
  let courante = 0;
  let veut = anime; // le visiteur veut que ça joue (faux après une pause volontaire)

  const icone = (joue: boolean) => {
    $("[data-icone]", lecture)!.setAttribute("d", joue ? "M4 2h3v12H4zM9 2h3v12H9z" : "M4 2l10 6-10 6z");
    lecture.setAttribute("aria-label", joue ? T.pause : T.lire);
  };
  const majBande = () => {
    const d = VERSIONS[version].debuts;
    let i = 0;
    for (let k = 0; k < d.length; k++) if (film.currentTime >= d[k]) i = k;
    if (i === courante) return;
    courante = i;
    vignettes.forEach((b, k) => (k === i ? b.setAttribute("aria-current", "true") : b.removeAttribute("aria-current")));
  };
  const choisir = (nom: string) => {
    if (!VERSIONS[nom]) return;
    version = nom;
    const v = VERSIONS[nom];
    const enLecture = !film.paused;
    film.poster = `/medias/${v.src}.jpg`;
    const [webm, mp4] = $$<HTMLSourceElement>("source", film);
    webm.src = `/medias/${v.src}.webm`;
    mp4.src = `/medias/${v.src}.mp4`;
    stade.dataset.format = nom === "9x16" ? "9x16" : "16x9";
    film.setAttribute("aria-label", arias[nom] || "");
    film.load();
    courante = -1;
    majBande();
    vignettes.forEach((b, k) => { const im = $<HTMLImageElement>("img", b)!; im.src = `/medias/reel-${v.reel}-${k}.jpg`; soigner(im); });
    if (enLecture || veut) jouer(film);
    $$("[data-version]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.version === nom)));
    legende.textContent = legendes[nom];
  };

  film.addEventListener("timeupdate", majBande);
  film.addEventListener("play", () => icone(true));
  film.addEventListener("pause", () => icone(false));
  lecture.addEventListener("click", () => { if (film.paused) { veut = true; jouer(film); } else { veut = false; film.pause(); } });
  $$("[data-version]").forEach((b) => b.addEventListener("click", () => choisir(b.dataset.version!)));
  vignettes.forEach((b, k) => b.addEventListener("click", () => {
    film.currentTime = VERSIONS[version].debuts[k] + 0.4;
    majBande();
    if (film.paused && !calme.matches) { veut = true; jouer(film); }
  }));
  icone(false);
  if (calme.matches) {
    film.controls = true;
  } else if ("IntersectionObserver" in window) {
    new IntersectionObserver((es) => {
      for (const e of es) {
        if (e.isIntersecting) { film.preload = "auto"; if (veut) jouer(film); } else film.pause();
      }
    }, { threshold: 0.3 }).observe(stade);
  }
}

// ───────── Démos : jouées seulement à l'écran ─────────
const demos = $$<HTMLVideoElement>("[data-demo]");
if (calme.matches) demos.forEach((v) => { v.controls = true; });
else if ("IntersectionObserver" in window) {
  const vu = new IntersectionObserver((es) => {
    for (const e of es) {
      const v = e.target as HTMLVideoElement;
      if (e.isIntersecting) { if (v.preload === "none") v.preload = "auto"; jouer(v); } else v.pause();
    }
  }, { rootMargin: "120px 0px", threshold: 0.25 });
  demos.forEach((v) => vu.observe(v));
}

// Bouton son : un seul film parle à la fois.
const sons = $$<HTMLButtonElement>("[data-son]");
const libelle = (b: HTMLElement, texte: string) => { $("span", b)!.textContent = texte; };
const SON = { allumer: sons[0] ? $("span", sons[0])!.textContent || "" : "", couper: en ? "Turn sound off" : "Couper le son" };
sons.forEach((b) => b.addEventListener("click", () => {
  const v = $<HTMLVideoElement>("video", b.parentElement!)!;
  const allumer = v.muted;
  sons.forEach((a) => {
    $<HTMLVideoElement>("video", a.parentElement!)!.muted = true;
    a.setAttribute("aria-pressed", "false");
    libelle(a, SON.allumer);
    $("[data-onde]", a)!.setAttribute("opacity", "0.35");
  });
  if (allumer) {
    v.muted = false;
    v.currentTime = 0;
    jouer(v);
    b.setAttribute("aria-pressed", "true");
    libelle(b, SON.couper);
    $("[data-onde]", b)!.setAttribute("opacity", "1");
  }
}));

// ───────── Champ géant : une adresse, le storyboard réel dessous ─────────
const saisie = $("[data-saisie]");
if (saisie) {
  const input = $<HTMLInputElement>("input", saisie)!;
  const mesure = $("[data-mesure]", saisie)!;
  const curseur = $("[data-curseur]", saisie)!;
  const plans = $$("[data-plan]");
  const inconnu = $("[data-inconnu]")!;
  const adresseSaisie = $("[data-adresse-saisie]")!;
  const clip = $<HTMLVideoElement>("[data-champ-film]")!;
  const clipCadre = $("[data-clip]")!;
  const boutons = $$<HTMLButtonElement>("[data-exemple]");
  const norm = (s: string) => s.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/+$/, "");
  let planActif: HTMLElement | null = plans[0] || null;
  let visible = false;

  const placer = () => {
    mesure.textContent = input.value.slice(0, input.selectionStart ?? input.value.length);
    const x = Math.min(Math.max(mesure.offsetWidth - input.scrollLeft, 0), input.clientWidth - curseur.offsetWidth);
    curseur.style.transform = `translateX(${x}px)`;
  };

  const chargerFilm = (nom: string) => {
    const [webm, mp4] = $$<HTMLSourceElement>("source", clip);
    if (!webm.src.endsWith(`/${nom}.webm`)) {
      webm.src = `/medias/${nom}.webm`;
      mp4.src = `/medias/${nom}.mp4`;
      clip.poster = `/medias/${nom}.jpg`;
      clip.load();
    }
    if (visible && !calme.matches) jouer(clip);
  };

  const afficher = (plan: HTMLElement | null) => {
    plans.forEach((p) => { p.hidden = p !== plan; });
    inconnu.hidden = !!plan;
    clipCadre.hidden = !plan;
    planActif = plan;
    boutons.forEach((b) => b.setAttribute("aria-pressed", String(!!plan && b.dataset.exemple === plan.dataset.plan)));
    if (plan) chargerFilm(plan.dataset.film!);
    else clip.pause();
  };

  const surSaisie = () => {
    const v = input.value;
    const plan = plans.find((p) => (p.dataset.cles || "").split("|").some((c) => norm(c) === norm(v))) || null;
    if (!v.trim()) {
      adresseSaisie.parentElement!.hidden = true;
      $(".phrase-inconnu", inconnu)!.textContent = inconnu.dataset.aucun || "";
      $<HTMLElement>("[data-remplir]", inconnu)!.hidden = true;
    } else {
      adresseSaisie.parentElement!.hidden = false;
      adresseSaisie.textContent = v.trim();
      $(".phrase-inconnu", inconnu)!.textContent = $(".phrase-inconnu", inconnu)!.dataset.texte || $(".phrase-inconnu", inconnu)!.textContent;
      $<HTMLElement>("[data-remplir]", inconnu)!.hidden = false;
    }
    afficher(plan);
    placer();
  };
  // Le texte « celui-là, on le tourne dans l'app » est celui du HTML : on le garde pour le rétablir.
  const phraseInconnu = $(".phrase-inconnu", inconnu)!;
  phraseInconnu.dataset.texte = phraseInconnu.textContent || "";

  ["input", "keyup", "click", "focus", "select", "scroll"].forEach((ev) => input.addEventListener(ev, ev === "input" ? surSaisie : placer));
  addEventListener("resize", placer);
  document.fonts?.ready.then(placer);
  placer();

  boutons.forEach((b) => b.addEventListener("click", () => {
    input.value = b.dataset.valeur || "";
    input.scrollLeft = 0;
    surSaisie();
  }));

  // Une ligne du storyboard amène le film à sa scène ; la ligne en cours suit la lecture.
  const lignes = (p: HTMLElement) => $$<HTMLButtonElement>("[data-debut]", p);
  plans.forEach((p) => lignes(p).forEach((b) => b.addEventListener("click", () => {
    clip.currentTime = Number(b.dataset.debut) + 0.3;
    lignes(p).forEach((x) => (x === b ? x.setAttribute("aria-current", "true") : x.removeAttribute("aria-current")));
    if (!calme.matches) jouer(clip);
  })));
  clip.addEventListener("timeupdate", () => {
    if (!planActif) return;
    const d = (planActif.dataset.debuts || "").split(",").map(Number);
    let i = 0;
    for (let k = 0; k < d.length; k++) if (clip.currentTime >= d[k]) i = k;
    lignes(planActif).forEach((x, k) => (k === i ? x.setAttribute("aria-current", "true") : x.removeAttribute("aria-current")));
  });
  if (calme.matches) clip.controls = true;
  else if ("IntersectionObserver" in window) {
    new IntersectionObserver((es) => {
      for (const e of es) {
        visible = e.isIntersecting;
        if (visible) { clip.preload = "auto"; if (planActif) jouer(clip); } else clip.pause();
      }
    }, { threshold: 0.25 }).observe(clipCadre);
  }
}

// ───────── Barre de rendu : chaque segment se remplit de gauche à droite, une fois (scaleX, texte contre-échelonné) ─────────
const barreRendu = $("[data-barre]");
if (barreRendu && anime && "IntersectionObserver" in window && !matchMedia("(max-width: 900px)").matches) {
  const segs = $$(".seg", barreRendu).map((seg) => ({ seg, enfants: $$(":scope > *", seg), p: 0.04 }));
  const pose = (x: { seg: HTMLElement; enfants: HTMLElement[]; p: number }) => {
    x.seg.style.transform = `scaleX(${x.p})`;
    x.enfants.forEach((e) => { e.style.transform = `scaleX(${1 / x.p})`; });
  };
  segs.forEach(pose);
  const o = new IntersectionObserver((es) => {
    if (!es[0].isIntersecting) return;
    o.disconnect();
    segs.forEach((x, i) => gsap.to(x, {
      p: 1, duration: 1.1, delay: i * 0.32, ease: "power3.inOut",
      onUpdate: () => pose(x),
      onComplete: () => { x.seg.style.transform = ""; x.enfants.forEach((e) => { e.style.transform = ""; }); },
    }));
  }, { threshold: 0.35 });
  o.observe(barreRendu);
}

// ───────── Phrase : un mot allumé à la fois ─────────
const mots = $$("[data-mot]");
if (mots.length && anime && "IntersectionObserver" in window) {
  let i = 0;
  let minuteur = 0;
  const allumer = (k: number) => mots.forEach((m, j) => (j === k ? m.setAttribute("aria-current", "true") : m.removeAttribute("aria-current")));
  new IntersectionObserver((es) => {
    if (es[0].isIntersecting && !minuteur) minuteur = window.setInterval(() => { i = (i + 1) % mots.length; allumer(i); }, 2000);
    else if (!es[0].isIntersecting && minuteur) { clearInterval(minuteur); minuteur = 0; }
  }, { threshold: 0.2 }).observe($("[data-phrase]")!);
}

// ───────── Fonctions : liste de commandes ─────────
const fonctions = $("[data-fonctions]");
if (fonctions) {
  const champ = $<HTMLInputElement>("[data-recherche]", fonctions)!;
  const lignes = $$<HTMLLIElement>(".commande", fonctions);
  const vide = $("[data-vide]", fonctions)!;
  const visibles = () => lignes.filter((l) => !l.hidden);
  const choisir = (l: HTMLElement | undefined) => {
    if (!l) return;
    lignes.forEach((x) => x.setAttribute("aria-selected", String(x === l)));
    champ.setAttribute("aria-activedescendant", l.id);
  };
  const filtrer = () => {
    const q = champ.value.trim().toLowerCase();
    lignes.forEach((l) => { l.hidden = !!q && !(l.dataset.texte || "").includes(q); });
    const v = visibles();
    vide.hidden = v.length > 0;
    if (!v.some((l) => l.getAttribute("aria-selected") === "true")) choisir(v[0]);
  };
  champ.addEventListener("input", filtrer);
  champ.addEventListener("keydown", (e) => {
    const v = visibles();
    const i = v.findIndex((l) => l.getAttribute("aria-selected") === "true");
    if (e.key === "ArrowDown") { e.preventDefault(); choisir(v[Math.min(i + 1, v.length - 1)]); }
    else if (e.key === "ArrowUp") { e.preventDefault(); choisir(v[Math.max(i - 1, 0)]); }
    else if (e.key === "Escape") { champ.value = ""; filtrer(); }
  });
  lignes.forEach((l) => {
    l.addEventListener("click", () => choisir(l));
    l.addEventListener("mousemove", (e) => { if ((e.movementX || e.movementY) && l.getAttribute("aria-selected") !== "true") choisir(l); });
  });
  // Le raccourci affiché fonctionne : la touche choisit la ligne (hors champ de saisie).
  addEventListener("keydown", (e) => {
    const t = e.target as HTMLElement;
    if (e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable) return;
    const l = lignes.find((x) => x.dataset.touche === e.key.toLowerCase() && !x.hidden);
    if (l) { choisir(l); l.scrollIntoView({ block: "center", behavior: calme.matches ? "auto" : "smooth" }); }
  });
  champ.setAttribute("aria-activedescendant", lignes[0].id);
}
