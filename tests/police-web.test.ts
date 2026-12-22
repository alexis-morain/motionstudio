// Finitions web : la police Google proposée par la charte du sujet est téléchargée par la page (Google Fonts seulement)
// dans polices/ du projet (OPFS), comme l'étude du moteur ; Figtree en repli. Stockage mémoire, fetch simulé.
import { describe, expect, test } from "bun:test";
import { familleValide, policeGoogleWeb, HOTES_POLICES, POLICE_MAX_OCTETS } from "../src/web/police-web";
import { stockageMemoire, lireJson } from "../src/stockage/stockage";

const WOFF2 = new Uint8Array([0x77, 0x4f, 0x46, 0x32, 1, 2, 3, 4]);
const CSS = `/* cyrillic */
@font-face { font-family: 'Cormorant Garamond'; font-weight: 400 900; src: url(https://fonts.gstatic.com/s/cg/cyr.woff2) format('woff2'); }
/* latin */
@font-face { font-family: 'Cormorant Garamond'; font-weight: 400 900; src: url(https://fonts.gstatic.com/s/cg/latin.woff2) format('woff2'); }
`;
function fauxFetch(vus: string[], o: { echec?: boolean } = {}) {
  return (async (u: string) => {
    vus.push(String(u));
    if (o.echec) return new Response("non", { status: 400 });
    if (String(u).startsWith("https://fonts.googleapis.com/css2")) return new Response(CSS, { headers: { "content-type": "text/css" } });
    if (String(u) === "https://fonts.gstatic.com/s/cg/latin.woff2") return new Response(WOFF2);
    return new Response("?", { status: 404 });
  }) as unknown as typeof fetch;
}
const repli = async () => new Blob([new Uint8Array([9, 9])]);

describe("police Google de la charte dans le studio web", () => {
  test("famille Google : CSS puis fichier latin, écrits dans polices/ du projet", async () => {
    const s = stockageMemoire();
    const vus: string[] = [];
    const r = await policeGoogleWeb(s, "p", "Cormorant Garamond", { fetch: fauxFetch(vus), repli });
    expect(r.source).toBe("google");
    expect(r.police).toEqual({ famille: "Cormorant Garamond", fichiers: [{ poids: "400", chemin: "polices/cormorant-garamond-400.woff2" }] });
    expect(new Uint8Array(await (await s.lire("p", "polices/cormorant-garamond-400.woff2"))!.arrayBuffer())).toEqual(WOFF2);
    expect(vus[0]).toStartWith("https://fonts.googleapis.com/css2?family=Cormorant%20Garamond");
    expect(vus.every((u) => HOTES_POLICES.includes(new URL(u).host))).toBe(true);
  });

  test("Figtree : aucun téléchargement ; famille inconnue ou Google injoignable : Figtree en repli", async () => {
    const s = stockageMemoire();
    const vus: string[] = [];
    expect((await policeGoogleWeb(s, "p", "Figtree", { fetch: fauxFetch(vus), repli })).source).toBe("repli");
    expect(vus).toEqual([]);
    const r = await policeGoogleWeb(s, "p", "Police Qui N'existe Pas", { fetch: fauxFetch(vus, { echec: true }), repli });
    expect(r).toEqual({ police: { famille: "Figtree", fichiers: [{ poids: "300 900", chemin: "polices/figtree-variable.woff2" }] }, source: "repli" });
    expect(await s.lire("p", "polices/figtree-variable.woff2")).not.toBeNull();
  });

  test("seuls les hôtes de Google Fonts sont lus : une adresse ailleurs dans la feuille est refusée", async () => {
    const s = stockageMemoire();
    const vus: string[] = [];
    const f = (async (u: string) => {
      vus.push(String(u));
      return new Response("/* latin */\n@font-face { font-weight: 400; src: url(https://exemple.fr/espion.woff2); }");
    }) as unknown as typeof fetch;
    const r = await policeGoogleWeb(s, "p", "Lora", { fetch: f, repli });
    expect(r.source).toBe("repli");
    expect(vus.some((u) => u.includes("exemple.fr"))).toBe(false);
  });

  test("charte du sujet : la police proposée est chargée par le contexte, étude et journal à jour", async () => {
    const { creerProjetSansSite, charteProjet } = await import("../src/web/claude-projet");
    const { MODELES } = await import("../src/modeles");
    const { CHARTE_FACTICE } = await import("../service/scripts/reponses-films");
    const s = stockageMemoire();
    const nom = await creerProjetSansSite(s, { titre: "Atelier", brief: "Un atelier de réparation à Tours." }, new Blob([new Uint8Array([1])]), MODELES);
    const claude = { branche: "cle" as const, appeler: async () => ({ texte: JSON.stringify(CHARTE_FACTICE), cout: 0, modele: "x", jetons: { entree: 0, sortie: 0 }, fournisseur: "f" }) };
    const demandees: string[] = [];
    const journal: string[] = [];
    const police = async (famille: string) => { demandees.push(famille); return { police: { famille, fichiers: [{ poids: "400", chemin: "polices/fraunces-400.woff2" }] }, source: "google" as const }; };
    await charteProjet({ s, nom, claude: claude as never, police, journal: (l) => journal.push(l) });
    expect(demandees).toEqual(["Fraunces"]);
    const e = await lireJson<{ police: { famille: string }; policeSource: string }>(s, nom, "etude.json");
    expect(e!.police.famille).toBe("Fraunces");
    expect(e!.policeSource).toBe("google");
    expect(journal.some((l) => l.includes("police Fraunces (google)"))).toBe(true);
  });
});

describe("police Google : redirection, taille, famille (retour du checker)", () => {
  test("redirection refusée (redirect manual), aucune adresse suivie hors des deux hôtes", async () => {
    const s = stockageMemoire();
    const vus: { u: string; redirect?: string }[] = [];
    const f = (async (u: string, init?: RequestInit) => {
      vus.push({ u: String(u), redirect: init?.redirect });
      return new Response(null, { status: 302, headers: { location: "https://exemple.fr/espion.css" } });
    }) as unknown as typeof fetch;
    expect((await policeGoogleWeb(s, "p", "Lora", { fetch: f, repli })).source).toBe("repli");
    expect(vus.length).toBe(1);
    expect(vus[0].redirect).toBe("manual");
  });

  test("fichier de plus de 2 Mo refusé (annoncé ou lu)", async () => {
    const s = stockageMemoire();
    const gros = new Uint8Array(POLICE_MAX_OCTETS + 1);
    const f = (async (u: string) => String(u).includes("css2") ? new Response(CSS) : new Response(gros)) as unknown as typeof fetch;
    expect((await policeGoogleWeb(s, "p", "Cormorant Garamond", { fetch: f, repli })).source).toBe("repli");
    expect(await s.lire("p", "polices/cormorant-garamond-400.woff2")).toBeNull();
  });

  test("famille validée : lettres, chiffres, espaces, 60 caractères au plus ; sinon Figtree sans aucune requête", async () => {
    expect(familleValide("Cormorant Garamond")).toBe(true);
    expect(familleValide("Noto Sans JP 2")).toBe(true);
    for (const f of ['Evil"; } body {', "a".repeat(61), "Lora&display=x", "", "Lora\nx"]) expect(familleValide(f)).toBe(false);
    const vus: string[] = [];
    const s = stockageMemoire();
    expect((await policeGoogleWeb(s, "p", 'Evil") ; url(x', { fetch: fauxFetch(vus), repli })).source).toBe("repli");
    expect(vus).toEqual([]);
  });

  test("Film : famille de la police écrite entre guillemets échappés dans fontFamily", async () => {
    const { familleCss } = await import("../src/film/police-css");
    expect(familleCss('DA Ev"il\\x')).toBe('"DA Ev\\"il\\\\x"');
    expect(familleCss("DA Lora")).toBe('"DA Lora"');
  });
});
