// Lot 1.4, service : le mail de connexion part dans la langue de l'interface qui le demande (champ « langue », fr par
// défaut). Les erreurs du service gardent leur code stable, que l'app traduit.
import { describe, expect, test } from "bun:test";
import { creerService } from "../service/src/index";
import type { Env } from "../service/src/config";
import { d1Simule } from "./aides/d1-bun";

async function mailPour(corps: Record<string, unknown>) {
  const db = d1Simule();
  const env: Env = { DB: db, ENV: "local" };
  const service = creerService();
  const r = await service.fetch(new Request("http://service/v1/connexion", { method: "POST", body: JSON.stringify(corps), headers: { "content-type": "application/json" } }), env);
  expect(r.status).toBe(200);
  return db.sqlite.query("SELECT objet, corps FROM mails ORDER BY id DESC LIMIT 1").get() as { objet: string; corps: string };
}

describe("mail de connexion", () => {
  test("en français par défaut, comme avant", async () => {
    const m = await mailPour({ email: "a@exemple.fr" });
    expect(m.objet).toBe("Votre lien de connexion à MotionStudio");
    expect(m.corps).toMatch(/^Bonjour,\n\nPour vous connecter, ouvrez ce lien dans les \d+ minutes :\n.+jeton=[0-9a-f]{64}\n\nSi vous n'avez rien demandé, ignorez ce message.\n$/);
  });

  test("en anglais quand l'interface est en anglais", async () => {
    const m = await mailPour({ email: "b@example.com", langue: "en" });
    expect(m.objet).toBe("Your MotionStudio sign-in link");
    expect(m.corps).toMatch(/^Hello,\n\nTo sign in, open this link within \d+ minutes:\n.+jeton=[0-9a-f]{64}\n\nIf you didn't ask for it, you can ignore this email.\n$/);
  });

  test("une langue inconnue donne le français", async () => {
    expect((await mailPour({ email: "c@exemple.fr", langue: "de" })).objet).toBe("Votre lien de connexion à MotionStudio");
  });
});
