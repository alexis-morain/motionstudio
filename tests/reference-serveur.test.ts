// Lot W8 : le petit serveur du conteneur (service/conteneur/serveur.py), avec un faux yt-dlp en tête du PATH. Vérifie le
// protocole que lit le Worker : 200 + vidéo + x-duree, 422 + {echec}, 400, 429, health. La vraie image se vérifie à part.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { programme } from "../src/chemins";

const SERVEUR = resolve(import.meta.dir, "../service/conteneur/serveur.py");
const dossier = mkdtempSync(join(tmpdir(), "ms-faux-ytdlp-"));
let processus: ReturnType<typeof Bun.spawn>;
let base = "";

beforeAll(async () => {
  // Faux yt-dlp : « ok » fabrique une vidéo de 2 s, « long » est écarté par le filtre (sortie 0, sans fichier), « robot » échoue,
  // « lent » dépasse le délai, « duree » fabrique une vidéo de 12 s (le conteneur la mesure : 4 s + 5 s de marge au plus ici).
  writeFileSync(join(dossier, "yt-dlp"), `#!/bin/sh
for a in "$@"; do url="$a"; done
while [ $# -gt 0 ]; do [ "$1" = "-o" ] && sortie="$2"; shift; done
sortie=$(echo "$sortie" | sed 's/%(ext)s/mp4/')
case "$url" in
  *ok*) ${programme("ffmpeg")} -v error -f lavfi -i testsrc=duration=2:size=160x90:rate=10 -pix_fmt yuv420p "$sortie" ;;
  *duree*) ${programme("ffmpeg")} -v error -f lavfi -i testsrc=duration=12:size=160x90:rate=10 -pix_fmt yuv420p "$sortie" ;;
  *long*) echo "[download] Titre does not pass filter (duration<=?4), skipping .." ;;
  *robot*) echo "ERROR: [youtube] abc: Sign in to confirm you're not a bot." >&2; exit 1 ;;
  *lent*) sleep 30 ;;
esac
`);
  chmodSync(join(dossier, "yt-dlp"), 0o755);
  const port = 20000 + Math.floor(Math.random() * 20000);
  base = `http://127.0.0.1:${port}`;
  processus = Bun.spawn(["python3", SERVEUR], { env: { ...process.env, PATH: `${dossier}:${process.env.PATH}`, PORT: String(port), DUREE_MAX_S: "4", DELAI_S: "2" }, stdout: "ignore", stderr: "ignore" });
  for (let i = 0; i < 50; i++) { try { if ((await fetch(`${base}/health`)).ok) return; } catch { /* pas encore */ } await Bun.sleep(100); }
  throw new Error("le serveur du conteneur ne démarre pas");
});
afterAll(() => { processus?.kill(); rmSync(dossier, { recursive: true, force: true }); });

const telecharger = (url: unknown, corps?: string) => fetch(`${base}/telecharger`, { method: "POST", body: corps ?? JSON.stringify({ url }) });

describe("serveur du conteneur", () => {
  test("health", async () => expect(await (await fetch(`${base}/health`)).json()).toEqual({ ok: true }));

  test("une vidéo : 200, MP4, durée mesurée", async () => {
    const r = await telecharger("https://exemple.fr/ok");
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("video/mp4");
    expect(Number(r.headers.get("x-duree"))).toBeGreaterThan(1.5);
    const o = new Uint8Array(await r.arrayBuffer());
    expect(o.byteLength).toBe(Number(r.headers.get("content-length")));
    expect(new TextDecoder().decode(o.slice(4, 8))).toBe("ftyp");
  });

  test("vidéo écartée par le filtre de durée : 422 avec la sortie de yt-dlp", async () => {
    const r = await telecharger("https://exemple.fr/long");
    expect(r.status).toBe(422);
    const { echec } = await r.json() as { echec: { sortie: string; code: number; delai: boolean } };
    expect(echec.sortie).toContain("does not pass filter");
    expect(echec.delai).toBe(false);
  });

  test("vidéo plus longue que prévu, mesurée après coup : 422", async () => {
    const r = await telecharger("https://exemple.fr/duree");
    expect(r.status).toBe(422);
    expect(((await r.json()) as { echec: { sortie: string } }).echec.sortie).toContain("does not pass filter");
  });

  test("échec de yt-dlp : 422, code et sortie", async () => {
    const r = await telecharger("https://exemple.fr/robot");
    expect(r.status).toBe(422);
    const { echec } = await r.json() as { echec: { sortie: string; code: number } };
    expect(echec.code).toBe(1);
    expect(echec.sortie).toContain("not a bot");
  });

  test("délai dépassé : 422 avec delai", async () => {
    const r = await telecharger("https://exemple.fr/lent");
    expect(r.status).toBe(422);
    expect(((await r.json()) as { echec: { delai: boolean } }).echec.delai).toBe(true);
  });

  test("requêtes illisibles : 400", async () => {
    expect((await telecharger("ftp://exemple.fr/v.mp4")).status).toBe(400);
    expect((await telecharger("pas une adresse")).status).toBe(400);
    expect((await telecharger(null, "pas du json")).status).toBe(400);
    expect((await telecharger(null, "")).status).toBe(400);
  });

  test("un seul téléchargement à la fois : 429 pendant qu'un autre tourne", async () => {
    const lent = telecharger("https://exemple.fr/lent");
    await Bun.sleep(300);
    expect((await telecharger("https://exemple.fr/ok")).status).toBe(429);
    expect((await lent).status).toBe(422);
    expect((await telecharger("https://exemple.fr/ok")).status).toBe(200);
  });

  test("route inconnue : 404", async () => expect((await fetch(`${base}/autre`)).status).toBe(404));
});
