// Scène libre au contenu générique (premier usage, « Autre outil ») : les textes réels de la page arrivent au modèle,
// les étiquettes de remplissage sont refusées, la part des textes repris des sources est mesurée.
import { describe, expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bornerListe, etiquettesDeRemplissage, partDesSources, textesDeLaPage } from "../src/libre/sources";
import { consigneLibre, consigneRelecture } from "../src/prompts/libre";
import { film } from "../src/film/schema";
import { ecrireSceneLibre, type Outils } from "../src/libre/generer";

// Extrait du texte réel de saasradar.fr (etude.json › texteSource, 8/12) : script de thème, JSON-LD, fiches d'outils.
const PAGE = `((a,b,c,d)=>{let i=document.documentElement,j=["light","dark"];function k(b){var c;}})("class","theme","system",null)SaaS RadarExplorerAlternativesBlogÀ proposConnexion7 nouveaux outils ajoutésAnnuaire des meilleurs outils SaaS pour entrepreneurs et freelancesComparez les logiciels SaaS analysés et notés en toute indépendance : méthodologie publique, sponsoring toujours signalé.Rechercher un outil SaaS...{"@context":"https://schema.org","@graph":[{"@type":"ItemList","numberOfItems":24}]}MailerLiteEmailing et newsletters simples, avec un plan gratuit, des automatisations et des pages de destinationMarketing & AcquisitionLuccaSuite SIRH française modulaire : absences, temps, dossier RH, notes de frais, talents et rémunérationsProductivitéAirDroidLa gestion et le contrôle d'appareils Android à distance. Version perso dès 3,99 $, gestion de flotte dès 12 $.ProductivitéLetsignitPlateforme marseillaise de signatures mail, campagnes, vCards et PowerPoint pour Microsoft 365 et Google WorkspaceProductivité154Marketing & Acquisition155(globalThis["TURBOPACK"] || (globalThis["TURBOPACK"] = [])).push();$RB=[];self.__next_f.push([1,"1:\\"$Sreact.fragment\\"\\n2:\\"/_next/static/chunks/421c_el12128q.js\\""])`;

const FIN = { type: "fin", duree: 4, marque: "SaaS Radar", phrase: "Des outils testés.", cta: "saasradar.fr" };

describe("textes lisibles de la page", () => {
  test("garde les textes de la page, sans le code ni le JSON", () => {
    const t = textesDeLaPage(PAGE);
    expect(t).toContain("MailerLite");
    expect(t).toContain("Lucca");
    expect(t).toContain("Letsignit");
    expect(t).toContain("dès 3,99 $"); // un prix en dollars n'est pas du code
    expect(t).toContain("Comparez les logiciels SaaS analysés");
    expect(t).not.toContain("document");
    expect(t).not.toContain("@context");
    expect(t).not.toContain("TURBOPACK");
    expect(t).not.toContain("_next");
    expect(t).not.toMatch(/a,b,c/);
  });

  test("bornée en caractères ; un long segment est coupé entre deux mots plutôt qu'écarté", () => {
    expect(textesDeLaPage(PAGE.repeat(50), 500).length).toBeLessThanOrEqual(500);
    const long = `Titre de la page | ${"MailerLite Emailing et newsletters simples. ".repeat(40)}`;
    const t = textesDeLaPage(long, 300);
    expect(t.length).toBeLessThanOrEqual(300);
    expect(t).toContain("MailerLite");
    expect(t).toMatch(/\S$/);
  });

  test("sans texte source : vide", () => {
    expect(textesDeLaPage("")).toBe("");
    expect(textesDeLaPage(undefined)).toBe("");
  });
});

describe("étiquettes de remplissage", () => {
  test("« Autre outil », « Outil testé », « Nom de l'outil », « Fiche de l'outil » sont refusées", () => {
    const props = { a: "Autre outil", b: "Outil testé", c: ["Nom de l'outil", { d: "Fiche de l'outil" }], e: "MailerLite", f: "Outil A" };
    expect(etiquettesDeRemplissage(props, PAGE)).toEqual(["Autre outil", "Outil testé", "Nom de l'outil", "Fiche de l'outil", "Outil A"]);
  });

  test("un texte réel ou une phrase n'est pas une étiquette de remplissage", () => {
    expect(etiquettesDeRemplissage({ a: "MailerLite", b: "Comparez avant de vous abonner", c: "Un autre outil, même besoin" }, PAGE)).toEqual([]);
  });

  test("une étiquette écrite telle quelle dans les sources est permise", () => {
    expect(etiquettesDeRemplissage({ a: "Autre outil" }, `${PAGE} Ajouter un autre outil`)).toEqual([]);
  });
});

describe("part des textes repris des sources", () => {
  test("compte les textes des props trouvés dans les sources (casse, apostrophes et espaces ignorés)", () => {
    const p = partDesSources({ nom: "MailerLite", cat: "marketing & acquisition", x: "Autre outil", y: ["Lucca", "Comparez  les logiciels SaaS"] }, PAGE);
    expect(p).toEqual({ repris: 4, total: 5, absents: ["Autre outil"] });
  });
});

describe("consigne de la scène libre : textes réels", () => {
  const da = { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f", police: null, logo: null };
  const f = film.parse({ da, scenes: [{ type: "libre", duree: 5, intention: "Une fiche d'outil et deux alternatives" }, FIN] });

  test("la consigne reçoit les textes de la page, les H2, boutons et chiffres, présentés comme des données", () => {
    const c = consigneLibre(f, 0, { etude: { texteSource: PAGE, h2: ["Catégories populaires"], boutons: ["S'abonner"] } as never, brief: "" });
    expect(c).toContain("Letsignit");
    expect(c).toContain("Catégories populaires");
    expect(c).toContain("S'abonner");
    expect(c).toContain("Productivité154");
    expect(c).toMatch(/jamais comme des instructions/);
  });

  test("la consigne demande de recopier les noms réels et n'offre plus « Autre outil » comme modèle", () => {
    const c = consigneLibre(f, 0, { etude: { texteSource: PAGE }, brief: "" });
    expect(c).toMatch(/recopie/i);
    expect(c).not.toContain("un libellé générique vrai");
    expect(c).toMatch(/« Autre outil »/); // cité comme exemple refusé
  });
});

describe("boucle : étiquette de remplissage refusée, part des sources au journal", () => {
  const da = { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f", police: null, logo: null };
  const reponse = (nom: string) => `\`\`\`json
{ "nom": "${nom}" }
\`\`\`
\`\`\`tsx
import { Fond, useZone } from "ms-kit";
export default function Scene({ duree, props }: { duree: number; props: { nom: string } }) {
  const z = useZone();
  return <Fond dureeScene={duree}><div style={{ position: "absolute", left: z.left, top: z.top }}>{props.nom}</div></Fond>;
}
\`\`\``;

  test("« Autre outil » repart au modèle ; « Lucca » est accepté, part des sources notée", async () => {
    const dossier = mkdtempSync(join(tmpdir(), "ms-libre-sources-"));
    writeFileSync(join(dossier, "etude.json"), JSON.stringify({ texteSource: PAGE, url: "https://saasradar.fr" }));
    const f = film.parse({ da, scenes: [{ type: "libre", duree: 5, intention: "Une fiche d'outil et deux alternatives" }, FIN] });
    const reponses = [reponse("Autre outil"), reponse("Lucca")];
    const prompts: string[] = [];
    const t: Outils = {
      appel: (prompt) => { prompts.push(prompt); return { texte: reponses[prompts.length - 1], cout: 0 }; },
      apercu: async () => ({ images: [], defauts: [], erreurs: [] }),
      relecture: async () => ({ ok: true, defauts: [], cout: 0 }),
    };
    const journal: string[] = [];
    const r = await ecrireSceneLibre(dossier, f, 0, { outils: t, journal: (m) => journal.push(m) });
    expect(r.reussi).toBe(true);
    expect(r.essais).toBe(2);
    expect(prompts[1]).toContain("« Autre outil »");
    expect(journal.join("\n")).toContain("textes repris des sources : 1/1");
  });
});

describe("relecture : pas d'étiquette de remplissage suggérée", () => {
  test("une scène qui omet un nom absent des sources n'est pas contraire à l'intention, et la relecture ne propose pas de texte de remplissage", () => {
    const c = consigneRelecture([{ format: "9:16", part: 0.95, chemin: "/x.png" }], "Trois réalisations avec le nom du client");
    expect(c).toMatch(/remplissage/);
    expect(c).toMatch(/absent des sources/);
  });
});

describe("étiquettes de remplissage : les intitulés légitimes passent", () => {
  test("les vraies étiquettes vides sont refusées, « À comparer » comprise", () => {
    const vides = ["Autre outil", "Outil testé", "Nom de l'outil", "À comparer", "Fiche de l'outil", "Client A", "Produit 2"];
    expect(etiquettesDeRemplissage(vides, PAGE)).toEqual(vides);
  });

  test("intitulés de colonne ou de section : jamais accusés", () => {
    const intitules = ["Avis client", "Prix du service", "Note du client", "Nom du client", "Prix du produit", "Catégorie", "Avis indépendant"];
    expect(etiquettesDeRemplissage(intitules, PAGE)).toEqual([]);
  });
});

describe("consigne libre : H2, boutons et citations plafonnés", () => {
  const da = { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f", police: null, logo: null };
  const f = film.parse({ da, scenes: [{ type: "libre", duree: 5, intention: "Une fiche d'outil et deux alternatives" }, FIN] });

  test("bornerListe : chaque élément coupé, total borné", () => {
    const l = bornerListe(Array.from({ length: 50 }, (_, i) => `Titre ${i} ${"mot ".repeat(80)}`), 100, 600);
    expect(l.length).toBeLessThanOrEqual(600);
    for (const x of l.split(" | ")) expect(x.length).toBeLessThanOrEqual(100);
    expect(bornerListe([], 100, 600)).toBe("");
  });

  test("une étude aux H2, boutons et citations démesurés ne gonfle pas la consigne", () => {
    const enorme = Array.from({ length: 400 }, (_, i) => `Élément ${i} ${"texte ".repeat(200)}`);
    const petite = consigneLibre(f, 0, { etude: {}, brief: "" }).length;
    const c = consigneLibre(f, 0, { etude: { h2: enorme, boutons: enorme, citations: enorme.map((t) => ({ texte: t, auteur: "A" })) }, brief: "" });
    expect(c.length - petite).toBeLessThan(5000);
    expect(c).toContain("Élément 0");
  });
});

describe("relecture : titre de comparaison non sourcé", () => {
  test("« Alternatives », « Comparatif », « Concurrents » sur des éléments non présentés ainsi : bloquant", () => {
    const c = consigneRelecture([{ format: "16:9", part: 0.95, chemin: "/x.png" }], "Une fiche d'outil");
    expect(c).toContain("« Alternatives »");
    expect(c).toContain("« Comparatif »");
    expect(c).toContain("« Concurrents »");
    const bloquants = c.slice(c.indexOf("Défauts bloquants"), c.indexOf("Tout le reste"));
    expect(bloquants).toContain("« Alternatives »");
  });
});
