// Pages de documentation : bouton « Copier » des blocs de code, section lue dans le sommaire de droite, recherche,
// menu du téléphone, pages demandées dès le survol.
// Sans ce script, la page se lit en entier ; seule la recherche ne répond pas.
const corps = document.body;

for (const pre of document.querySelectorAll<HTMLElement>(".prose pre")) {
  const cadre = document.createElement("div");
  cadre.className = "code";
  pre.replaceWith(cadre);
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = corps.dataset.copier!;
  b.addEventListener("click", async () => {
    await navigator.clipboard.writeText(pre.textContent ?? "");
    b.textContent = corps.dataset.copie!;
    setTimeout(() => (b.textContent = corps.dataset.copier!), 1600);
  });
  cadre.append(pre, b);
}

const ancres = [...document.querySelectorAll<HTMLAnchorElement>(".docs-ancres a")];
const langue = document.querySelector<HTMLAnchorElement>(".barre .langue")!;
const titres = ancres.map((a) => document.getElementById(decodeURIComponent(a.hash.slice(1)))!).filter(Boolean);
if (titres.length) {
  let attente = false;
  const suivre = () => {
    attente = false;
    const fond = scrollY > 0 && scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
    const lu = fond ? titres.length - 1 : titres.findLastIndex((h) => h.getBoundingClientRect().top < 140);
    langue.hash = ancres[lu]?.dataset.autre ?? "";
    ancres.forEach((a, i) => (i === lu ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current")));
  };
  addEventListener("scroll", () => { if (!attente) { attente = true; requestAnimationFrame(suivre); } }, { passive: true });
  suivre();
}

type Entree = { p: string; s: string; u: string; t: string };
const boite = document.querySelector<HTMLElement>(".docs-recherche")!;
const champ = boite.querySelector("input")!;
const liste = boite.querySelector("ul")!;
const etat = boite.querySelector<HTMLElement>("[role=status]")!;
const plat = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").replace(/[’]/g, "'").replace(/[\u00a0\u202f]/g, " ").toLowerCase();
let index: Promise<(Entree & { np: string; ns: string; nt: string })[]> | undefined;
const charger = () => (index ??= fetch(boite.dataset.index!)
  .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<Entree[]>; })
  .then((l) => l.map((e) => ({ ...e, np: plat(e.p), ns: plat(e.s), nt: plat(e.t) })))
  .catch((e) => { index = undefined; throw e; }));

/** Une centaine de caractères autour du premier mot trouvé, sans couper de mot. */
function extrait(e: Entree & { nt: string }, mots: string[]): string {
  const trouve = Math.min(...mots.map((m) => e.nt.indexOf(m)).filter((i) => i >= 0));
  let debut = Number.isFinite(trouve) ? Math.max(0, trouve - 36) : 0;
  if (debut) debut = e.t.indexOf(" ", debut) + 1;
  let fin = Math.min(e.t.length, debut + 110);
  if (fin < e.t.length) fin = Math.max(e.t.lastIndexOf(" ", fin), debut + 40);
  return `${debut ? "… " : ""}${e.t.slice(debut, fin)}${fin < e.t.length ? " …" : ""}`;
}
/** Le texte, avec les mots cherchés dans des <mark>. */
function surligner(texte: string, mots: string[]): (Node | string)[] {
  const bas = plat(texte), noeuds: (Node | string)[] = [];
  if (bas.length !== texte.length) return [texte]; // accents décomposés : les positions ne se répondent plus
  let i = 0;
  while (i < texte.length) {
    const suivants = mots.map((m) => ({ m, k: bas.indexOf(m, i) })).filter((x) => x.k >= 0).sort((a, b) => a.k - b.k || b.m.length - a.m.length);
    if (!suivants.length) break;
    const { m, k } = suivants[0], marque = document.createElement("mark");
    marque.textContent = texte.slice(k, k + m.length);
    noeuds.push(texte.slice(i, k), marque);
    i = k + m.length;
  }
  return [...noeuds, texte.slice(i)];
}

let tour = 0; // une recherche en cours ne rouvre pas une liste fermée entre-temps
const fermer = () => { tour++; liste.hidden = true; etat.textContent = ""; };
async function chercher() {
  const mots = plat(champ.value).split(/\s+/).filter((m) => m.length > 1);
  if (!mots.length) { fermer(); return; }
  const demande = ++tour;
  const entrees = await charger();
  if (tour !== demande) return; // fermée, ou une frappe plus récente répondra
  const notes = entrees.map((e) => {
    let n = 0;
    for (const m of mots) {
      const x = (e.ns.includes(m) ? 6 : 0) + (e.np.includes(m) ? (e.s ? 1 : 8) : 0) + (e.nt.includes(m) ? 2 : 0);
      if (!x) return { e, n: 0 };
      n += x;
    }
    return { e, n };
  }).filter((x) => x.n > 0).sort((a, b) => b.n - a.n).slice(0, 7);
  liste.replaceChildren(...notes.map(({ e }) => {
    const li = document.createElement("li"), a = document.createElement("a"), titre = document.createElement("b"), texte = document.createElement("span");
    a.href = e.u;
    titre.append(...surligner(e.s ? `${e.p} › ${e.s}` : e.p, mots));
    texte.append(...surligner(extrait(e, mots), mots));
    a.append(titre, texte);
    li.append(a);
    return li;
  }));
  if (!notes.length) {
    const li = document.createElement("li");
    li.className = "vide";
    li.textContent = boite.dataset.aucun!;
    liste.append(li);
  }
  liste.hidden = false;
  liste.scrollTop = 0;
  etat.textContent = !notes.length ? boite.dataset.aucun! : notes.length === 1 ? boite.dataset.un! : boite.dataset.des!.replace("2", String(notes.length));
}
const lancer = () => chercher().catch(fermer);
champ.addEventListener("focus", () => { charger().catch(() => {}); if (champ.value) lancer(); });
champ.addEventListener("input", lancer);
boite.addEventListener("keydown", async (e) => {
  const liens = [...liste.querySelectorAll("a")];
  const i = liens.indexOf(document.activeElement as HTMLAnchorElement);
  if (e.key === "Escape" && !liste.hidden) { e.preventDefault(); champ.focus(); fermer(); }
  else if (e.key === "ArrowDown" && liens.length && !liste.hidden) { e.preventDefault(); liens[Math.min(i + 1, liens.length - 1)].focus(); }
  else if (e.key === "ArrowUp" && i >= 0) { e.preventDefault(); (i === 0 ? champ : liens[i - 1]).focus(); }
  else if (e.key === "Enter" && document.activeElement === champ && !e.isComposing) {
    await lancer(); // Entrée peut arriver avant l'index
    if (!liste.hidden) liste.querySelector("a")?.click();
  }
});
liste.addEventListener("click", (e) => { if ((e.target as Element).closest("a")) { fermer(); champ.blur(); } });
boite.addEventListener("focusout", (e) => { if (e.relatedTarget && !boite.contains(e.relatedTarget as Node)) fermer(); });
document.addEventListener("keydown", (e) => {
  const saisie = (e.target as HTMLElement).closest("input, textarea");
  if ((e.key === "/" && !saisie && !e.metaKey && !e.ctrlKey) || (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey))) { e.preventDefault(); champ.focus(); champ.select(); }
});

// Menu du téléphone : s'ouvre sur la page courante, se ferme dehors ou avec Échap.
const menu = document.querySelector<HTMLDetailsElement>(".docs-menu")!;
menu.addEventListener("toggle", () => {
  if (!menu.open) return;
  const nav = menu.querySelector("nav")!, ici = nav.querySelector<HTMLElement>("[aria-current]")!;
  nav.scrollTop += ici.getBoundingClientRect().top - nav.getBoundingClientRect().top - nav.clientHeight / 2;
});
document.addEventListener("click", (e) => {
  if (!boite.contains(e.target as Node)) fermer();
  if (!menu.contains(e.target as Node)) menu.open = false;
});
menu.addEventListener("keydown", (e) => { if (e.key === "Escape") { menu.open = false; menu.querySelector("summary")!.focus(); } });
document.querySelector(".docs-ici")?.addEventListener("click", (e) => {
  if ((e.target as Element).closest("a")) (e.currentTarget as HTMLDetailsElement).open = false;
});

// Une page de la doc est demandée dès qu'on vise son lien : elle est là au clic.
const demandees = new Set([location.pathname]);
const viser = (e: Event) => {
  const a = (e.target as Element).closest?.("a");
  if (!a || a.origin !== location.origin || !a.pathname.includes("/docs/") || demandees.has(a.pathname)) return;
  demandees.add(a.pathname);
  const l = document.createElement("link");
  l.rel = "prefetch";
  l.href = a.pathname;
  document.head.append(l);
};
for (const type of ["pointerover", "focusin", "touchstart"]) document.addEventListener(type, viser, { passive: true });
