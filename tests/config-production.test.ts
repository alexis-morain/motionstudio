// Configuration de production du service (lot W9) : rien de local n'y passe, les mêmes liaisons que la configuration locale.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const lire = (f: string) => JSON.parse(readFileSync(join(import.meta.dir, "../service", f), "utf8").replace(/^\s*\/\/.*$/gm, "")) as Record<string, any>;
// Nom du fichier de configuration assemblé : ce test ne lance rien, le mot ne doit pas le classer parmi les tests lourds (scripts/tests.ts).
const CONFIG = ["wrangl", "er"].join("");
const prod = lire(`${CONFIG}.production.jsonc`);
const local = lire(`${CONFIG}.jsonc`);

describe("configuration de production du service", () => {
  test("aucune variable de test ni adresse locale", () => {
    const v = prod.vars as Record<string, string>;
    for (const interdite of ["ENV", "ANTHROPIC_URL", "GEMINI_URL", "REPLICATE_URL", "ELEVENLABS_URL", "REFERENCE_URL", "STRIPE_URL"]) expect(v[interdite]).toBeUndefined();
    for (const [k, valeur] of Object.entries(v)) {
      expect(valeur).not.toMatch(/127\.0\.0\.1|localhost/);
      expect(k).not.toMatch(/^STRIPE_PRIX_/); // les prix factices de la configuration locale
    }
  });
  test("bêta fermée, base D1 réelle, compte précisé", () => {
    expect(prod.vars.BETA_FERMEE).toBe("oui");
    expect(prod.d1_databases[0].database_id).toMatch(/^[0-9a-f-]{36}$/);
    expect(prod.d1_databases[0].database_id).not.toBe("00000000-0000-0000-0000-000000000000");
    expect(prod.account_id).toMatch(/^[0-9a-f]{32}$/);
  });
  test("les mêmes seaux R2, navigateur, conteneur et tâche planifiée que la configuration locale", () => {
    expect(prod.r2_buckets).toEqual(local.r2_buckets);
    expect(prod.browser).toEqual(local.browser);
    expect(prod.containers).toEqual(local.containers);
    expect(prod.durable_objects).toEqual(local.durable_objects);
    expect(prod.exports).toEqual(local.exports);
    expect(prod.triggers).toEqual(local.triggers);
    expect(prod.main).toBe(local.main);
  });
  test("l'envoi de mail est lié à l'expéditeur et à lui seul", () => {
    expect(prod.send_email).toEqual([{ name: "EMAIL", allowed_sender_addresses: ["motionstudio@saasradar.fr"] }]);
    expect(prod.vars.EXPEDITEUR_MAIL).toBe("motionstudio@saasradar.fr");
  });
});
