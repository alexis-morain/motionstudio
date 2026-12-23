// Claude Code vu du processus principal de l'app : état, installation, connexion. Faux binaire (script shell) : jamais le
// vrai `claude auth login`.
import { afterAll, describe, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { claudeCodeApp } from "../app/principal/claude-code";
import { cheminClaudeTelecharge } from "../src/claude/claude-code";

const TMP = mkdtempSync(join(tmpdir(), "ms-app-claude-"));
afterAll(() => rmSync(TMP, { recursive: true, force: true }));

/** Faux Claude Code : connecté dès que `auth login` est passé ; sa réponse porte une adresse, qui ne doit pas sortir. */
const FAUX = `#!/bin/sh
d=$(dirname "$0")
if [ "$2" = login ]; then
  [ -f "$d/refuse" ] && exit 1
  [ -f "$d/attend" ] && exec sleep 30
  touch "$d/connecte"; exit 0
fi
if [ -f "$d/connecte" ]; then echo '{"loggedIn":true,"authMethod":"claude.ai","email":"x@exemple.fr","orgName":"Org","subscriptionType":"max"}'
else echo '{"loggedIn":false}'; exit 1; fi
`;
function app(o: { code?: number } = {}) {
  const travail = mkdtempSync(join(TMP, "t-"));
  const binaire = cheminClaudeTelecharge(travail);
  const compte = { installations: 0, changements: 0 };
  const c = claudeCodeApp({
    env: () => ({ PATH: "/usr/bin:/bin", MS_TRAVAIL: travail }), racine: () => join(TMP, "sans-paquet"),
    installer: async () => {
      compte.installations++;
      await Bun.sleep(20);
      if (o.code) return o.code;
      mkdirSync(dirname(binaire), { recursive: true });
      writeFileSync(binaire, FAUX);
      chmodSync(binaire, 0o755);
      return 0;
    },
    change: async () => { compte.changements++; },
  });
  return { c, compte, poser: (nom: string) => writeFileSync(join(dirname(binaire), nom), ""), a: (nom: string) => existsSync(join(dirname(binaire), nom)) };
}

describe.skipIf(process.platform === "win32")("Claude Code de l'app", () => {
  test("absent, installé (deux clics, une installation), connecté : seul l'état sort", async () => {
    const { c, compte } = app();
    expect(c.present()).toBe(false);
    expect(await c.etat()).toEqual({ etat: "absent" });
    await expect(c.connecter("abonnement")).rejects.toThrow(/pas installé/);
    expect(await Promise.all([c.installer(), c.installer()])).toEqual([{ etat: "a-connecter" }, { etat: "a-connecter" }]);
    expect(c.present()).toBe(true);
    expect(await c.installer()).toEqual({ etat: "a-connecter" });
    expect(compte).toEqual({ installations: 1, changements: 1 });
    expect(await c.connecter("abonnement")).toEqual({ etat: "pret", abonnement: "max" });
    expect(compte.changements).toBe(2);
  });

  test("installation ratée : erreur claire, un nouvel essai est possible", async () => {
    const { c, compte } = app({ code: 1 });
    await expect(c.installer()).rejects.toThrow(/installation de Claude Code impossible/);
    await expect(c.installer()).rejects.toThrow(/installation de Claude Code impossible/);
    expect(compte).toEqual({ installations: 2, changements: 0 });
  });

  test("connexion refusée, annulée, ou méthode inconnue", async () => {
    const { c, compte, poser, a } = app();
    await c.installer();
    await expect(c.connecter("--autre")).rejects.toThrow(/connexion inconnue/);
    poser("refuse");
    await expect(c.connecter("console")).rejects.toThrow(/n'a pas abouti/);
    const b = app();
    await b.c.installer();
    b.poser("attend");
    const p = b.c.connecter("abonnement");
    await Bun.sleep(100);
    b.c.annuler();
    await expect(p).rejects.toThrow(/annulée/);
    expect(a("connecte") || b.a("connecte")).toBe(false);
    expect(compte.changements).toBe(1);
  });
});
