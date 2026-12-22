// Lot 0.6 : route publique des modèles de voix (service), sur un R2 en mémoire. Sans session, par plages, fichiers du manifeste seulement.
import { describe, expect, test } from "bun:test";
import { d1Simule } from "./aides/d1-bun";
import { r2Memoire } from "./aides/r2-memoire";
import { creerService } from "../service/src/index";
import type { Env } from "../service/src/config";

const NOM = "fr_FR-siwis-medium.onnx.json";
function preparer(avecR2 = true) {
  const r2 = r2Memoire();
  const env: Env = { DB: d1Simule(), ENV: "local", ...(avecR2 ? { MODELES_VOIX: r2 } : {}) };
  const service = creerService();
  return { r2, appeler: (chemin: string, init: RequestInit = {}) => service.fetch(new Request(`http://service${chemin}`, init), env) };
}

describe("GET /v1/voix-modeles/<fichier>", () => {
  test("public : sans session, le fichier arrive avec ses en-têtes de cache et de partage", async () => {
    const { r2, appeler } = preparer();
    await r2.put(`voix/${NOM}`, "0123456789");
    const r = await appeler(`/v1/voix-modeles/${NOM}`);
    expect(r.status).toBe(200);
    expect(await r.text()).toBe("0123456789");
    expect(r.headers.get("access-control-allow-origin")).toBe("*");
    expect(r.headers.get("cache-control")).toMatch(/public/);
    expect(r.headers.get("content-length")).toBe("10");
    expect(r.headers.get("content-type")).toBe("application/json");
    expect(r.headers.get("accept-ranges")).toBe("bytes");
  });
  test("par plages (reprise d'un téléchargement)", async () => {
    const { r2, appeler } = preparer();
    await r2.put(`voix/${NOM}`, "0123456789");
    const r = await appeler(`/v1/voix-modeles/${NOM}`, { headers: { range: "bytes=2-5" } });
    expect(r.status).toBe(206);
    expect(await r.text()).toBe("2345");
    expect(r.headers.get("content-range")).toBe("bytes 2-5/10");
    const fin = await appeler(`/v1/voix-modeles/${NOM}`, { headers: { range: "bytes=-3" } });
    expect(await fin.text()).toBe("789");
  });
  test("HEAD : taille sans corps ; OPTIONS : CORS ; POST refusé", async () => {
    const { r2, appeler } = preparer();
    await r2.put(`voix/${NOM}`, "0123456789");
    const h = await appeler(`/v1/voix-modeles/${NOM}`, { method: "HEAD" });
    expect(h.status).toBe(200);
    expect(h.headers.get("content-length")).toBe("10");
    expect(await h.text()).toBe("");
    expect((await appeler(`/v1/voix-modeles/${NOM}`, { method: "OPTIONS" })).status).toBe(204);
    expect((await appeler(`/v1/voix-modeles/${NOM}`, { method: "POST", body: "x" })).status).toBe(405);
  });
  test("seuls les fichiers du manifeste sont servis (pas d'autre clé du bucket, pas de remontée)", async () => {
    const { r2, appeler } = preparer();
    await r2.put("voix/autre.onnx", "secret");
    await r2.put("sauvegardes/compte/x", "secret");
    expect((await appeler("/v1/voix-modeles/autre.onnx")).status).toBe(404);
    expect((await appeler("/v1/voix-modeles/..%2Fsauvegardes%2Fcompte%2Fx")).status).toBe(404);
    expect((await appeler("/v1/voix-modeles/%E0%A4%A")).status).toBe(404);
  });
  test("fichier du manifeste pas encore posé : 404 ; sans bucket : 503", async () => {
    expect((await preparer().appeler(`/v1/voix-modeles/${NOM}`)).status).toBe(404);
    expect((await preparer(false).appeler(`/v1/voix-modeles/${NOM}`)).status).toBe(503);
  });
});
