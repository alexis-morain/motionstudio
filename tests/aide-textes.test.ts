// Prise en main (23/12) : textes FR et EN de même forme, sans tiret cadratin, sans « ton Claude » (le studio accepte
// d'autres modèles : on dit « ton modèle d'IA »).
import { expect, test } from "bun:test";
import { aideEn } from "../ui/src/i18n/aide-en";
import { aideFr } from "../ui/src/i18n/aide-fr";

function forme(x: unknown): unknown {
  if (typeof x === "function") return `fn${x.length}`;
  if (Array.isArray(x)) return x.map(forme);
  if (x && typeof x === "object") return Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, forme(v)]));
  return typeof x;
}
function textes(x: unknown): string[] {
  if (typeof x === "string") return [x];
  if (typeof x === "function") return [String((x as (...a: unknown[]) => string)("30", "lecture")), String((x as (...a: unknown[]) => string)("30", "voix"))];
  if (x && typeof x === "object") return Object.values(x).flatMap(textes);
  return [];
}

test("FR et EN ont la même forme", () => {
  expect(forme(aideEn)).toEqual(forme(aideFr));
});

test("ni tiret cadratin, ni « ton Claude », ni apostrophe droite en français", () => {
  for (const t of [...textes(aideFr), ...textes(aideEn)]) {
    expect(t).not.toContain("—");
    expect(t).not.toMatch(/\b(ton|your) Claude\b/i);
  }
  for (const t of textes(aideFr)) expect(t).not.toMatch(/[a-zé]'[a-zéèêà]/i);
});
