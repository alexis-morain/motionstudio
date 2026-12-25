import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { depuisGitHub, SPONSORS } from "../src/sponsors";
import { DONS as DONS_SITE } from "../site/src/i18n/liens";
import { COMPTE_SPONSORS, DONS } from "../src/libre";

const lire = (f: string) => readFileSync(join(import.meta.dir, "..", f), "utf8");
const reponse = (nodes: unknown[]) => ({ data: { user: { sponsorshipsAsMaintainer: { nodes } } } }) as Parameters<typeof depuisGitHub>[0];

test("la liste livrée est valide", () => { expect(Array.isArray(SPONSORS)).toBe(true); });
test("un sponsor privé n'est jamais cité", () => {
  expect(depuisGitHub(reponse([
    { privacyLevel: "PUBLIC", sponsorEntity: { login: "marie-x", name: "Marie X" } },
    { privacyLevel: "PRIVATE", sponsorEntity: { login: "secret", name: "Secret" } },
    { privacyLevel: "PUBLIC", sponsorEntity: { login: "sans-nom", name: null } },
    { privacyLevel: "PUBLIC", sponsorEntity: null }, null,
  ]))).toEqual([{ nom: "Marie X", lien: "https://github.com/marie-x" }, { nom: "sans-nom", lien: "https://github.com/sans-nom" }]);
});
test("une réponse en erreur ne vide pas la liste", () => { expect(() => depuisGitHub({})).toThrow(); });
test("mêmes liens de don partout, GitHub Sponsors en premier", () => {
  expect(DONS.map((d) => d.lien)).toEqual([`https://github.com/sponsors/${COMPTE_SPONSORS}`, "https://ko-fi.com/alexismorain", "https://buymeacoffee.com/alexismorain", "https://paypal.me/alexmorain2612"]);
  expect(DONS_SITE).toEqual(DONS);
  for (const d of DONS) expect(lire("README.md").split(`(${d.lien})`).length).toBe(3); // français et anglais
  const f = Bun.YAML.parse(lire(".github/FUNDING.yml")) as { github: string; ko_fi: string; buy_me_a_coffee: string; custom: string[] };
  expect([`https://github.com/sponsors/${f.github}`, `https://ko-fi.com/${f.ko_fi}`, `https://buymeacoffee.com/${f.buy_me_a_coffee}`, ...f.custom]).toEqual(DONS.map((d) => d.lien));
});
