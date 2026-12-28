// Documentation du site (site/src/content/docs) : chaque page du plan existe dans les deux langues, avec la même
// charpente de titres, et chaque lien interne mène à une page et à un titre réels. Aucune construction du site ici.
import { expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { adresse, PAGES, type Langue } from "../site/src/docs/plan";

const SITE = join(import.meta.dir, "../site");
const fichier = (l: Langue, id: string) => join(SITE, "src/content/docs", l, `${id}.md`);
const lire = (l: Langue, id: string) => readFileSync(fichier(l, id), "utf8");
const sansCode = (md: string) => md.replace(/^```[\s\S]*?^```/gm, "");
const titres = (md: string) => [...sansCode(md).matchAll(/^(#{2,3}) (.+)$/gm)].map((m) => ({ niveau: m[1].length, texte: m[2] }));
// Même règle que les ancres d'Astro (github-slugger), pour les caractères employés dans la doc.
const ancre = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, "").replace(/\s/g, "-");
const LANGUES: Langue[] = ["fr", "en"];

test("les fichiers et le plan se répondent, dans les deux langues", () => {
  const ids = PAGES.map((p) => p.id).sort();
  for (const l of LANGUES)
    expect(readdirSync(join(SITE, "src/content/docs", l)).filter((f) => f.endsWith(".md")).map((f) => f.slice(0, -3)).sort()).toEqual(ids);
});

test("une page a les mêmes niveaux de titres en français et en anglais", () => {
  for (const { id } of PAGES)
    expect({ id, n: titres(lire("en", id)).map((t) => t.niveau) }).toEqual({ id, n: titres(lire("fr", id)).map((t) => t.niveau) });
});

test("les liens internes, ancres et images existent", () => {
  const ancres = new Map(LANGUES.flatMap((l) => PAGES.map((p) => [adresse(p, l), titres(lire(l, p.id)).map((t) => ancre(t.texte))] as const)));
  const pages = new Set(["/confidentialite/", "/en/privacy/", "/", "/en/", "/soutenir/", "/en/support/"]);
  const casses: string[] = [];
  for (const l of LANGUES) for (const { id } of PAGES) {
    const md = sansCode(lire(l, id));
    for (const [, lien] of md.matchAll(/\]\((\/[^)]*)\)/g)) {
      const [page, a] = lien.split("#");
      if (!pages.has(page) && !ancres.has(page)) casses.push(`${l}/${id} : ${lien}`);
      else if (a && !ancres.get(page)?.includes(a)) casses.push(`${l}/${id} : ancre ${lien}`);
      if (ancres.has(page) && page.startsWith("/en/") !== (l === "en")) casses.push(`${l}/${id} : autre langue, ${lien}`);
    }
    for (const [, src] of md.matchAll(/(?:src|poster)="(\/[^"]+)"/g))
      if (!existsSync(join(SITE, "public", src))) casses.push(`${l}/${id} : média ${src}`);
  }
  expect(casses).toEqual([]);
});

test("les commandes ms citées existent dans l'aide", () => {
  const source = readFileSync(join(SITE, "../scripts/ms.ts"), "utf8");
  const citees = new Set<string>();
  for (const l of LANGUES) for (const { id } of PAGES)
    for (const [, c] of lire(l, id).matchAll(/(?:^|`|bun scripts\/)ms(?:\.ts)? ([a-z]+)\b/gm)) citees.add(c);
  expect([...citees].filter((c) => !new RegExp(`\\b${c}\\b`).test(source))).toEqual([]);
  expect(citees.size).toBeGreaterThan(25);
});
