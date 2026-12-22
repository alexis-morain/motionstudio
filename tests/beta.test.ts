// Route POST /v1/beta du service : demandes d'invitation posées par la page publique (site/). D1 simulé.
import { describe, expect, test } from "bun:test";
import { d1Simule } from "./aides/d1-bun";
import { creerService } from "../service/src/index";
import { BETA_PAR_IP, lireDemande } from "../service/src/beta";
import type { Env } from "../service/src/config";

const SITE = "https://motionstudio.morain.fr";

function service() {
  const db = d1Simule();
  const env = { DB: db, ENV: "local" } as unknown as Env;
  const s = creerService((() => { throw new Error("aucun appel sortant attendu"); }) as unknown as typeof fetch);
  const poser = (corps: unknown, { ip = "1.2.3.4", origine = SITE, brut }: { ip?: string; origine?: string; brut?: string } = {}) =>
    s.fetch(new Request("http://service/v1/beta", {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": ip, origin: origine },
      body: brut ?? JSON.stringify(corps),
    }), env);
  const lignes = () => db.sqlite.query("SELECT email, systeme, usage, langue, ip, demandes FROM beta ORDER BY id").all();
  return { db, env, s, poser, lignes };
}

describe("POST /v1/beta", () => {
  test("une demande valide est enregistrée, sans session, adresse en minuscules", async () => {
    const { poser, lignes } = service();
    const r = await poser({ email: " Prenom@Exemple.FR ", systeme: "windows", usage: "Mon lancement", langue: "fr" });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true });
    expect(lignes()).toEqual([{ email: "prenom@exemple.fr", systeme: "windows", usage: "Mon lancement", langue: "fr", ip: "1.2.3.4", demandes: 1 }]);
  });

  test("la même adresse redemande : une seule ligne, mise à jour, demandes comptées", async () => {
    const { poser, lignes } = service();
    await poser({ email: "a@b.fr", systeme: "mac", langue: "fr" });
    const r = await poser({ email: "A@b.fr", systeme: "windows", usage: "posts LinkedIn", langue: "en" });
    expect(r.status).toBe(200);
    expect(lignes()).toEqual([{ email: "a@b.fr", systeme: "windows", usage: "posts LinkedIn", langue: "en", ip: "1.2.3.4", demandes: 2 }]);
  });

  test("champs invalides : 400 avec un code, rien n'est écrit", async () => {
    const { poser, lignes } = service();
    const cas: [unknown, string][] = [
      [{ email: "pas-une-adresse", systeme: "mac", langue: "fr" }, "email"],
      [{ email: "a@b.fr", systeme: "linux", langue: "fr" }, "systeme"],
      [{ email: "a@b.fr", systeme: "mac", langue: "de" }, "langue"],
      [{ email: "a@b.fr", systeme: "mac", langue: "fr", usage: "x".repeat(1001) }, "usage"],
    ];
    for (const [corps, code] of cas) {
      const r = await poser(corps);
      expect(r.status).toBe(400);
      expect(((await r.json()) as { erreur: { code: string } }).erreur.code).toBe(code);
    }
    expect(lignes()).toEqual([]);
  });

  test("JSON illisible : 400 ; corps de plus de 8 Ko : 413", async () => {
    const { poser } = service();
    expect((await poser(null, { brut: "{pas du json" })).status).toBe(400);
    const gros = JSON.stringify({ email: "a@b.fr", usage: "x".repeat(9000) });
    const r = await poser(null, { brut: gros });
    expect(r.status).toBe(413);
    expect(r.headers.get("access-control-allow-origin")).toBe(SITE);
  });

  test("champ piège rempli : réponse ok, rien n'est écrit", async () => {
    const { poser, lignes } = service();
    const r = await poser({ email: "robot@spam.fr", systeme: "mac", langue: "fr", site_web: "http://spam" });
    expect(r.status).toBe(200);
    expect(lignes()).toEqual([]);
  });

  test(`${BETA_PAR_IP.nombre} adresses nouvelles par IP et par heure ; une adresse connue passe toujours`, async () => {
    const { poser, lignes } = service();
    for (let i = 0; i < BETA_PAR_IP.nombre; i++) expect((await poser({ email: `p${i}@x.fr`, langue: "fr" })).status).toBe(200);
    const refus = await poser({ email: "encore@x.fr", langue: "fr" });
    expect(refus.status).toBe(429);
    expect(((await refus.json()) as { erreur: { code: string } }).erreur.code).toBe("trop-de-demandes");
    expect((await poser({ email: "p0@x.fr", systeme: "windows", langue: "fr" })).status).toBe(200);
    expect((await poser({ email: "autre@x.fr", langue: "fr" }, { ip: "5.6.7.8" })).status).toBe(200);
    expect(lignes()).toHaveLength(BETA_PAR_IP.nombre + 1);
  });

  test("demandes simultanées d'une même IP : la limite tient", async () => {
    const { poser, lignes } = service();
    const r = await Promise.all(Array.from({ length: 9 }, (_, i) => poser({ email: `s${i}@x.fr`, langue: "en" })));
    expect(r.filter((x) => x.status === 200)).toHaveLength(BETA_PAR_IP.nombre);
    expect(r.filter((x) => x.status === 429)).toHaveLength(9 - BETA_PAR_IP.nombre);
    expect(lignes()).toHaveLength(BETA_PAR_IP.nombre);
  });

  test("CORS : la page publique est permise, une autre origine non", async () => {
    const { s, env, poser } = service();
    const pre = (origine: string) => s.fetch(new Request("http://service/v1/beta", {
      method: "OPTIONS", headers: { origin: origine, "access-control-request-method": "POST" },
    }), env);
    const ok = await pre(SITE);
    expect(ok.status).toBe(204);
    expect(ok.headers.get("access-control-allow-origin")).toBe(SITE);
    expect(ok.headers.get("access-control-allow-headers")).toBe("content-type");
    const non = await pre("https://ailleurs.example");
    expect(non.status).toBe(403);
    expect(non.headers.get("access-control-allow-origin")).toBeNull();
    const r = await poser({ email: "c@d.fr", langue: "fr" });
    expect(r.headers.get("access-control-allow-origin")).toBe(SITE);
    const erreur = await poser({ email: "x" });
    expect(erreur.headers.get("access-control-allow-origin")).toBe(SITE);
  });

  test("origines réglables par BETA_ORIGINES (aperçu local)", async () => {
    const { s, env } = service();
    env.BETA_ORIGINES = "http://127.0.0.1:8790, https://motionstudio.morain.fr";
    const r = await s.fetch(new Request("http://service/v1/beta", { method: "OPTIONS", headers: { origin: "http://127.0.0.1:8790" } }), env);
    expect(r.status).toBe(204);
    expect(r.headers.get("access-control-allow-origin")).toBe("http://127.0.0.1:8790");
  });

  test("valeurs par défaut : Mac et français", () => {
    expect(lireDemande({ email: "a@b.fr" })).toEqual({ demande: { email: "a@b.fr", systeme: "mac", usage: "", langue: "fr" }, piege: false });
  });

  test("les autres routes demandent toujours une session", async () => {
    const { s, env } = service();
    const r = await s.fetch(new Request("http://service/v1/compte"), env);
    expect(r.status).toBe(401);
  });
});
