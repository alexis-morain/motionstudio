// Pages de documentation : bouton « Copier » des blocs de code, section lue dans le sommaire de droite, recherche.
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
const titres = ancres.map((a) => document.getElementById(decodeURIComponent(a.hash.slice(1)))!).filter(Boolean);
if (titres.length) {
  let attente = false;
  const suivre = () => {
    attente = false;
    const lu = titres.findLastIndex((h) => h.getBoundingClientRect().top < 140);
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

async function chercher() {
  const mots = plat(champ.value).split(/\s+/).filter((m) => m.length > 1);
  if (!mots.length) { liste.hidden = true; etat.textContent = ""; return; }
  const demande = champ.value;
  const entrees = await charger();
  if (champ.value !== demande) return; // une frappe plus récente répondra
  const notes = entrees.map((e) => {
    let n = 0;
    for (const m of mots) {
      const x = (e.ns.includes(m) ? 6 : 0) + (e.np.includes(m) ? (e.s ? 1 : 8) : 0) + (e.nt.includes(m) ? 2 : 0);
      if (!x) return { e, n: 0 };
      n += x;
    }
    return { e, n };
  }).filter((x) => x.n > 0).sort((a, b) => b.n - a.n).slice(0, 8);
  liste.replaceChildren(...notes.map(({ e }) => {
    const li = document.createElement("li"), a = document.createElement("a"), titre = document.createElement("b"), extrait = document.createElement("span");
    a.href = e.u;
    titre.textContent = e.s ? `${e.p}, ${e.s}` : e.p;
    const i = Math.max(0, e.nt.indexOf(mots[0]) - 30);
    extrait.textContent = `${i ? "…" : ""}${e.t.slice(i, i + 90)}…`;
    a.append(titre, extrait);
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
  etat.textContent = notes.length ? String(notes.length) : boite.dataset.aucun!;
}
const lancer = () => chercher().catch(() => { liste.hidden = true; });
champ.addEventListener("focus", () => { charger().catch(() => {}); if (champ.value) lancer(); });
champ.addEventListener("input", lancer);
boite.addEventListener("keydown", (e) => {
  const liens = [...liste.querySelectorAll("a")];
  const i = liens.indexOf(document.activeElement as HTMLAnchorElement);
  if (e.key === "Escape") { liste.hidden = true; champ.focus(); }
  else if (e.key === "ArrowDown" && liens.length) { e.preventDefault(); liens[Math.min(i + 1, liens.length - 1)].focus(); }
  else if (e.key === "ArrowUp" && i >= 0) { e.preventDefault(); (i === 0 ? champ : liens[i - 1]).focus(); }
  else if (e.key === "Enter" && document.activeElement === champ && liens[0]) location.href = liens[0].href;
});
document.addEventListener("click", (e) => { if (!boite.contains(e.target as Node)) liste.hidden = true; });
document.addEventListener("keydown", (e) => {
  if (e.key === "/" && !(e.target as HTMLElement).closest("input, textarea")) { e.preventDefault(); champ.focus(); }
});
