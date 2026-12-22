// Tâche planifiée : les réponses de Claude gardées pour le rejeu sont effacées après 7 jours (page de confidentialité, lot W9).
import { describe, expect, test } from "bun:test";
import { d1Simule } from "./aides/d1-bun";
import { nettoyer } from "../service/src/connexion";
import type { Env } from "../service/src/config";

describe("nettoyer", () => {
  test("réponse de plus de 7 jours effacée (ligne gardée), récente ou en cours intacte", async () => {
    const db = d1Simule();
    db.sqlite.run("INSERT INTO comptes (id, email, solde, cree) VALUES ('c1', 'a@b.fr', 0, '2026-01-01')");
    const jours = (n: number) => new Date(Date.now() - n * 86400_000).toISOString();
    const ligne = (cle: string, etat: string, date: string) =>
      db.sqlite.run("INSERT INTO appels (compte, cle, route, etat, credits, reponse, date) VALUES ('c1', ?, 'charte', ?, 1, 'texte secret', ?)", [cle, etat, date]);
    ligne("vieille", "fait", jours(8)); ligne("recente", "fait", jours(2)); ligne("vieille-en-cours", "en_cours", jours(8));
    await nettoyer({ DB: db } as unknown as Env);
    expect(db.sqlite.query("SELECT cle, reponse FROM appels ORDER BY cle").all()).toEqual([
      { cle: "recente", reponse: "texte secret" }, { cle: "vieille", reponse: null }, { cle: "vieille-en-cours", reponse: "texte secret" },
    ]);
  });
});
