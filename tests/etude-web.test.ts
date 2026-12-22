// Lot W5 : copie dans le projet (stockage du studio web) d'une étude faite par le service. Faux service : pas de
// navigateur ici (tests/etude-service.test.ts fait le vrai parcours).
import { describe, expect, test } from "bun:test";
import { etudeDuService, ErreurEtudeWeb } from "../src/web/etude-web";
import { stockageMemoire } from "../src/stockage/stockage";
import { lireJson } from "../src/stockage/stockage";

const ETUDE = { url: "https://atelier.fr/", titre: "Atelier", policeSource: "repli", police: { famille: "Figtree", fichiers: [{ poids: "300 900", chemin: "polices/figtree-variable.woff2" }] }, captures: { desktop: "captures/desktop.png", mobile: "captures/mobile.png" }, logo: "logo.png" };

function fauxService(o: { fichiers?: { chemin: string; taille: number }[]; erreur?: { statut: number; code: string; message: string }; manque?: string } = {}) {
  const requetes: { url: string; methode: string; entetes: Record<string, string>; corps: string }[] = [];
  const fichiers = o.fichiers ?? [{ chemin: "captures/desktop.png", taille: 3 }, { chemin: "captures/mobile.png", taille: 3 }, { chemin: "logo.png", taille: 3 }];
  const f = (async (u: string, i: RequestInit = {}) => {
    requetes.push({ url: u, methode: i.method ?? "GET", entetes: i.headers as Record<string, string>, corps: String(i.body ?? "") });
    if (u.endsWith("/v1/etude")) {
      if (o.erreur) return Response.json({ erreur: { code: o.erreur.code, message: o.erreur.message } }, { status: o.erreur.statut });
      return Response.json({ id: "etude-x-1234", etude: ETUDE, fichiers, secondes: 12.3, credits: { debites: 1, solde: 9 } });
    }
    const chemin = u.split("/v1/etude/etude-x-1234/")[1];
    if (chemin === o.manque) return Response.json({ erreur: { code: "introuvable", message: "x" } }, { status: 404 });
    return new Response(new Uint8Array([1, 2, 3]));
  }) as unknown as typeof fetch;
  return { f, requetes };
}

const ctx = (f: typeof fetch, journal: string[] = []) => ({
  s: stockageMemoire(), nom: "atelier-fr", service: "https://service.test/", session: "session-0123", journal: (l: string) => journal.push(l),
  police: async () => new Blob([new Uint8Array([9, 9])]), fetch: f,
});

describe("étude du service copiée dans le projet", () => {
  test("fichiers copiés, Figtree du studio posée pour une police de repli, etude.json écrit, journal", async () => {
    const { f, requetes } = fauxService();
    const journal: string[] = [];
    const c = ctx(f, journal);
    const etude = await etudeDuService(c, "https://atelier.fr/");
    expect(etude.titre).toBe("Atelier");
    expect((await c.s.lister("atelier-fr")).map((x) => x.chemin).sort()).toEqual(["captures/desktop.png", "captures/mobile.png", "etude.json", "logo.png", "polices/figtree-variable.woff2"]);
    expect(new Uint8Array(await (await c.s.lire("atelier-fr", "polices/figtree-variable.woff2"))!.arrayBuffer())).toEqual(new Uint8Array([9, 9]));
    expect((await lireJson<{ url: string }>(c.s, "atelier-fr", "etude.json"))!.url).toBe("https://atelier.fr/");
    expect(requetes[0]).toMatchObject({ url: "https://service.test/v1/etude", methode: "POST" });
    expect(requetes[0].entetes.authorization).toBe("Bearer session-0123");
    expect(JSON.parse(requetes[0].corps)).toMatchObject({ url: "https://atelier.fr/" });
    expect(JSON.parse(requetes[0].corps).idempotence).toMatch(/^etude-atelier-fr-[0-9a-f]{8}$/);
    expect(requetes.slice(1).map((r) => r.url)).toEqual(["captures/desktop.png", "captures/mobile.png", "logo.png"].map((x) => `https://service.test/v1/etude/etude-x-1234/${x}`));
    expect(journal.join("\n")).toContain("1 unité du service (reste 9)");
  });

  test("site qui bloque : le message du service remonte tel quel, avec son code ; rien n'est écrit", async () => {
    const { f } = fauxService({ erreur: { statut: 422, code: "bloque", message: "Le site x.fr bloque les robots (protection Cloudflare) : … Aucun crédit débité (solde : 10)." } });
    const c = ctx(f);
    const e = await etudeDuService(c, "https://x.fr/").catch((x) => x) as ErreurEtudeWeb;
    expect(e).toBeInstanceOf(ErreurEtudeWeb);
    expect(e.code).toBe("bloque");
    expect(e.message).toContain("bloque les robots");
    expect(await c.s.lister("atelier-fr")).toEqual([]);
  });

  test("fichier expiré, chemin inattendu, service muet : erreurs claires", async () => {
    expect((await etudeDuService(ctx(fauxService({ manque: "logo.png" }).f), "https://x.fr/").catch((x) => x)).message).toContain("relance l'étude");
    expect((await etudeDuService(ctx(fauxService({ fichiers: [{ chemin: "../../secret", taille: 1 }] }).f), "https://x.fr/").catch((x) => x)).message).toContain("inattendu");
    const muet = (async () => { throw new TypeError("Failed to fetch"); }) as unknown as typeof fetch;
    expect((await etudeDuService(ctx(muet), "https://x.fr/").catch((x) => x)).message).toContain("ne répond pas");
  });

  test("garde de la clé : une clé Anthropic collée dans l'adresse ne part pas au service", async () => {
    const { f, requetes } = fauxService();
    const e = await etudeDuService(ctx(f), `https://x.fr/?k=sk-ant-api03-${"a".repeat(90)}`).catch((x) => x);
    expect(String(e.message)).toMatch(/clé|cle/i);
    expect(requetes).toEqual([]);
  });
});
