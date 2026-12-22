// service/scripts/stripe-produits.ts (lot 1.2) : jamais lancé contre Stripe ici ; on vérifie ce qu'il annonce en mode
// sec, qu'il exige un code fiscal, et qu'il refuse une clé de production avant tout appel réseau.
import { describe, expect, test } from "bun:test";
import { join } from "node:path";

const SCRIPT = join(import.meta.dir, "../service/scripts/stripe-produits.ts");
const lancer = (args: string[], env: Record<string, string> = {}) => {
  const r = Bun.spawnSync(["bun", SCRIPT, ...args], { stdout: "pipe", stderr: "pipe", env: { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "", ...env } });
  return { code: r.exitCode, sortie: r.stdout.toString(), erreur: r.stderr.toString() };
};

describe("stripe-produits.ts", () => {
  test("mode sec : les 4 forfaits mensuels et la recharge, aux prix de la grille, sans clé ni réseau", () => {
    const r = lancer(["--tax-code", "txcd_10103001", "--webhook", "https://service.exemple/v1/stripe/webhook", "--seche"]);
    expect(r.code).toBe(0);
    expect(r.sortie).toContain("perso     MotionStudio Perso (apporte ton Claude) : 12.00 € / mois");
    expect(r.sortie).toContain("solo      MotionStudio Solo : 19.00 € / mois");
    expect(r.sortie).toContain("pro       MotionStudio Pro : 49.00 € / mois");
    expect(r.sortie).toContain("studio    MotionStudio Studio : 129.00 € / mois");
    expect(r.sortie).toContain("recharge  MotionStudio Recharge : 12.00 € (une fois)");
    expect(r.sortie).toContain("txcd_10103001");
    expect(r.sortie).toContain("2025-03-31.basil");
  });
  test("sans code fiscal : refus ; clé de production : refus avant tout appel", () => {
    expect(lancer(["--seche"]).code).toBe(1);
    const r = lancer(["--tax-code", "txcd_10103001"], { STRIPE_SECRET_KEY: "sk_live_pasunevraiecle" });
    expect(r.code).toBe(1);
    expect(r.erreur).toContain("STRIPE_MODE_REEL");
    const sans = lancer(["--tax-code", "txcd_10103001"]);
    expect(sans.code).toBe(1);
    expect(sans.erreur).toContain("STRIPE_SECRET_KEY");
  });
});
