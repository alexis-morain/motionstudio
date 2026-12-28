// Plan de la documentation : groupes, ordre et adresses des pages, dans les deux langues. `id` est aussi le nom du
// fichier Markdown (src/content/docs/<langue>/<id>.md). tests/site-docs.test.ts vérifie que tout se répond.
export type Langue = "fr" | "en";
export type PageDocs = { id: string; fr: string; en: string };
export type Groupe = { fr: string; en: string; pages: PageDocs[] };

const p = (id: string, fr: string, en = id): PageDocs => ({ id, fr, en });

export const PLAN: Groupe[] = [
  { fr: "Découvrir", en: "Start here", pages: [
    p("index", "", ""),
    p("why", "pourquoi"),
    p("first-film", "premier-film"),
    p("connect-a-model", "brancher-un-modele"),
  ] },
  { fr: "Comprendre", en: "Concepts", pages: [
    p("how-it-works", "comment-ca-marche"),
    p("storyboard", "storyboard"),
    p("checks", "controles"),
    p("free-scenes", "scenes-libres"),
    p("sound", "son"),
    p("rendering", "rendu"),
  ] },
  { fr: "Faire", en: "Guides", pages: [
    p("sources", "sources"),
    p("editing", "retoucher"),
    p("studio", "studio"),
    p("mcp", "mcp"),
    p("data-and-costs", "donnees-et-couts"),
    p("troubleshooting", "depannage"),
  ] },
  { fr: "Référence", en: "Reference", pages: [
    p("scene-types", "types-de-scenes"),
    p("cli", "ligne-de-commande"),
    p("configuration", "configuration"),
    p("ms-kit", "ms-kit"),
  ] },
  { fr: "Projet", en: "Project", pages: [
    p("architecture", "architecture"),
    p("contributing", "contribuer"),
    p("licences", "licences"),
  ] },
];

export const PAGES = PLAN.flatMap((g) => g.pages);
/** Date de la dernière relecture d'ensemble, pour le plan du site. */
export const RELUE = "2026-12-28";
export const SITE = "https://motionstudio.morain.fr";
const RACINES = { fr: "/docs/", en: "/en/docs/" } as const;
export const adresse = (x: PageDocs, l: Langue) => RACINES[l] + (x[l] ? `${x[l]}/` : "");
export const chemins = (l: Langue) => PAGES.map((x) => ({ params: { page: x[l] || undefined }, props: { id: x.id } }));

export const TEXTES = {
  fr: {
    docs: "Documentation", menu: "Sommaire", surPage: "Sur cette page", chercher: "Chercher dans la doc", aucun: "Rien trouvé. Essaie un autre mot.",
    resultats: (n: number) => `${n} résultat${n > 1 ? "s" : ""}`,
    avant: "Avant", apres: "Ensuite", modifier: "Corriger cette page sur GitHub", nav: "Pages de la documentation", navHaut: "Navigation principale",
    accueil: "MotionStudio, accueil", saut: "Aller au contenu", copier: "Copier", copie: "Copié", telecharger: "Télécharger", code: "Code source", langue: "English",
    piedNote: "Doc écrite pour la version 0.3.4. Un détail faux ou flou est un bug.", signaler: "Ouvrir un ticket", index: "/docs/recherche.json",
  },
  en: {
    docs: "Documentation", menu: "Contents", surPage: "On this page", chercher: "Search the docs", aucun: "Nothing found. Try another word.",
    resultats: (n: number) => `${n} result${n > 1 ? "s" : ""}`,
    avant: "Previous", apres: "Next", modifier: "Edit this page on GitHub", nav: "Documentation pages", navHaut: "Main navigation",
    accueil: "MotionStudio, home", saut: "Skip to content", copier: "Copy", copie: "Copied", telecharger: "Download", code: "Source code", langue: "Français",
    piedNote: "Written for version 0.3.4. A wrong or vague detail is a bug.", signaler: "Open an issue", index: "/en/docs/search.json",
  },
} as const;
