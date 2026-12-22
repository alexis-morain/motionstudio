// Script du site public (site/worker.js) : plages d'octets pour les vidéos de /medias/*, que Safari exige.
import { describe, expect, test } from "bun:test";
import site, { lirePlage } from "../site/worker.js";

const FICHIER = new Uint8Array(Array.from({ length: 1000 }, (_, i) => i % 256));
const env = {
  ASSETS: {
    fetch: async (r: Request) => {
      if (new URL(r.url).pathname === "/medias/absent.mp4") return new Response("introuvable", { status: 404 });
      if (r.headers.get("if-none-match") === '"v1"') return new Response(null, { status: 304, headers: { etag: '"v1"' } });
      return new Response(FICHIER, { status: 200, headers: { "content-type": "video/mp4", etag: '"v1"', "content-length": "1000" } });
    },
  },
};
const demander = (entetes: Record<string, string> = {}, chemin = "/medias/film.mp4", method = "GET") =>
  site.fetch(new Request(`https://motionstudio.morain.fr${chemin}`, { method, headers: entetes }), env);

describe("site/worker.js", () => {
  test("lirePlage : formes permises et refus", () => {
    expect(lirePlage("bytes=0-1", 1000)).toEqual({ debut: 0, fin: 1 });
    expect(lirePlage("bytes=900-", 1000)).toEqual({ debut: 900, fin: 999 });
    expect(lirePlage("bytes=-100", 1000)).toEqual({ debut: 900, fin: 999 });
    expect(lirePlage("bytes=990-5000", 1000)).toEqual({ debut: 990, fin: 999 });
    expect(lirePlage("bytes=1000-", 1000)).toBeNull();
    expect(lirePlage("bytes=5-2", 1000)).toBeNull();
    expect(lirePlage("bytes=0-1,5-6", 1000)).toBeNull();
    expect(lirePlage("octets=0-1", 1000)).toBeNull();
  });

  test("Range : 206, la bonne tranche, Content-Range et Content-Length", async () => {
    const r = await demander({ range: "bytes=0-1" });
    expect(r.status).toBe(206);
    expect(r.headers.get("content-range")).toBe("bytes 0-1/1000");
    expect(r.headers.get("content-length")).toBe("2");
    expect(r.headers.get("accept-ranges")).toBe("bytes");
    expect(r.headers.get("content-type")).toBe("video/mp4");
    expect([...new Uint8Array(await r.arrayBuffer())]).toEqual([0, 1]);
    const fin = await demander({ range: "bytes=-3" });
    expect([...new Uint8Array(await fin.arrayBuffer())]).toEqual([997 % 256, 998 % 256, 999 % 256]);
  });

  test("sans Range : 200, fichier entier, Accept-Ranges annoncé", async () => {
    const r = await demander();
    expect(r.status).toBe(200);
    expect(r.headers.get("accept-ranges")).toBe("bytes");
    expect((await r.arrayBuffer()).byteLength).toBe(1000);
  });

  test("plage hors fichier : 416 avec la taille", async () => {
    const r = await demander({ range: "bytes=2000-" });
    expect(r.status).toBe(416);
    expect(r.headers.get("content-range")).toBe("bytes */1000");
  });

  test("404 et 304 du fichier statique passent tels quels", async () => {
    expect((await demander({ range: "bytes=0-1" }, "/medias/absent.mp4")).status).toBe(404);
    expect((await demander({ "if-none-match": '"v1"', range: "bytes=0-1" })).status).toBe(304);
  });

  test("HEAD : 200 sans corps découpé", async () => {
    const r = await demander({ range: "bytes=0-1" }, "/medias/film.mp4", "HEAD");
    expect(r.status).toBe(200);
    expect(r.headers.get("accept-ranges")).toBe("bytes");
  });
});
