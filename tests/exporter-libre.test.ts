import { describe, expect, test } from "bun:test";
import { aExporter, scruter } from "../scripts/exporter-libre";

describe("export du dépôt public", () => {
  test("les dossiers internes ne partent pas, le code part", () => {
    for (const c of ["docs/beta/invites-proposes.md", "docs/journal.md", "plans/2026-12-08-app-publique.md", "essais/lot-w9/commun.ts", "CLAUDE.md", "opencode.json", "PRODUCT.md"]) expect(aExporter(c)).toBe(false);
    for (const c of ["src/film/Film.tsx", "README.md", "README.en.md", "LICENSE", "service/src/index.ts", "site/src/i18n/fr.ts", "DESIGN.md", ".github/workflows/windows.yml"]) expect(aExporter(c)).toBe(true);
  });
  test("exemples (23/12) : les preuves et leur page partent avec le code, pour que les liens du README marchent", () => {
    for (const c of ["exemples/lancement-motionstudio/preuve.json", "exemples/ordre.json", "docs/exemples.md"]) expect(aExporter(c)).toBe(true);
    expect(aExporter("docs/revue-concurrence-2026-12.md")).toBe(false);
  });
  test("liste fermée : un fichier neuf à la racine ou un fichier de secrets ne part pas", () => {
    for (const c of ["essais2/a.md", "AGENTS.md", ".env.example", "notes.md", "service/.dev.vars", "app/certificat.p12", "src/.env", "site/captures/a.png"]) expect(aExporter(c)).toBe(false);
  });
  test("une adresse de tiers arrête l'export, le contact du projet passe", () => {
    expect(scruter("a.md", "écrire à alexis@morain.fr ou jean@exemple.fr")).toEqual([]);
    expect(scruter("a.md", "invité : quelquun@gmail.com")).toEqual([{ chemin: "a.md", quoi: "adresse mail hors liste", extrait: "quelquun@gmail.com" }]);
    expect(scruter("a.ts", 'import x from "logo@2x.png"; // @remotion/renderer@4.0.549')).toEqual([]);
  });
  test("clés et chemins de machine", () => {
    expect(scruter("a.ts", `const k = "sk-ant-${"a".repeat(30)}"`).map((d) => d.quoi)).toEqual(["clé Anthropic"]);
    expect(scruter("a.json", '"/Users/alex-pack/.bun/bin/bun"').map((d) => d.quoi)).toEqual(["chemin du Mac d'Alexis", "chemin d'une machine"]);
    expect(scruter("tests/a.test.ts", '"/Users/a/films" "/Users/alex-pack/x"').map((d) => d.quoi)).toEqual(["chemin du Mac d'Alexis"]);
    expect(scruter("a.md", "/Users/jeanne/films").length).toBe(1);
    expect(scruter("a.md", "0612345678@orange.fr quelquun@anthropic.com x@localhost.fr").length).toBe(3);
    expect(scruter("tests/x.test.ts", `"sk_live_pasunevraie" "sk-ant-api03-${"b".repeat(24)}" a@b.fr`)).toEqual([]);
    expect(scruter("tests/x.test.ts", "vrai.nom@gmail.com").length).toBe(1);
  });
});
