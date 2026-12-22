// Faux Replicate (lot 0.5) : mêmes adresses et mêmes formes de réponse que l'API des prédictions, sans clé ni dépense.
//   POST /v1/models/bytedance/seedance-1-lite/predictions   {input: {prompt, duration, resolution, aspect_ratio}}
//        → {id, status: "starting", urls: {get}} (ou « succeeded » tout de suite avec `immediat`)
//   GET  /v1/predictions/:id      « processing » pendant `attentes` lectures, puis « succeeded » avec output (URL)
//   GET  /fichiers/:id.mp4        la vidéo (ffmpeg testsrc, H.264, durée et rapport demandés, 480p)
// Usage : bun service/scripts/faux-replicate.ts [port]   (8791 par défaut ; REPLICATE_URL=http://127.0.0.1:8791)
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const TAILLES_480: Record<string, [number, number]> = { "16:9": [864, 480], "3:4": [480, 640], "1:1": [480, 480], "9:16": [480, 864] };

export function videoFausse(duree: number, ratio: string): Uint8Array {
  const [l, h] = TAILLES_480[ratio] ?? TAILLES_480["16:9"];
  const dossier = mkdtempSync(join(tmpdir(), "ms-faux-replicate-"));
  try {
    const f = join(dossier, "v.mp4");
    const c = Bun.spawnSync(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", `testsrc2=s=${l}x${h}:r=24:d=${duree}`, "-c:v", "libx264", "-pix_fmt", "yuv420p", f]);
    if (c.exitCode !== 0) throw new Error(c.stderr.toString().slice(0, 300));
    return new Uint8Array(readFileSync(f));
  } finally {
    rmSync(dossier, { recursive: true, force: true });
  }
}

export type PredictionFausse = { id: string; input: { prompt?: string; duration?: number; resolution?: string; aspect_ratio?: string }; lectures: number; cle: string | null };

/**
 * Un `fetch` qui répond comme Replicate. `base` : adresse sous laquelle il est joint (pour les URL de sortie) ;
 * `attentes` : lectures « processing » avant la fin ; `echec` : message d'une prédiction qui échoue ; `immediat` : la
 * réponse au POST est déjà finie (Prefer: wait).
 */
export function fauxReplicate(o: { base?: string; attentes?: number; echec?: string; immediat?: boolean; panne?: number } = {}) {
  const base = (o.base ?? "http://replicate.faux").replace(/\/$/, "");
  const predictions = new Map<string, PredictionFausse>();
  const envois: { cle: string | null; prefer: string | null; annulerApres: string | null; corps: unknown }[] = [];
  let n = 0;
  const etat = (p: PredictionFausse) => {
    const fini = p.lectures > (o.attentes ?? 1);
    if (!fini) return { id: p.id, status: "processing", output: null, urls: { get: `${base}/v1/predictions/${p.id}` } };
    if (o.echec) return { id: p.id, status: "failed", error: o.echec, output: null };
    return { id: p.id, status: "succeeded", output: `${base}/fichiers/${p.id}.mp4`, metrics: { predict_time: 30 } };
  };
  const f = (async (entree: string | URL | Request, init: RequestInit = {}) => {
    const req = new Request(entree, init);
    const url = new URL(req.url);
    if (req.method === "POST" && url.pathname === "/v1/models/bytedance/seedance-1-lite/predictions") {
      const corps = JSON.parse(await req.text());
      envois.push({ cle: req.headers.get("authorization"), prefer: req.headers.get("prefer"), annulerApres: req.headers.get("cancel-after"), corps });
      if (o.panne) return Response.json({ detail: "panne simulée" }, { status: o.panne });
      const p: PredictionFausse = { id: `pred${++n}`, input: corps.input ?? {}, lectures: o.immediat ? 99 : 0, cle: req.headers.get("authorization") };
      predictions.set(p.id, p);
      return Response.json(o.immediat ? etat(p) : { id: p.id, status: "starting", output: null, urls: { get: `${base}/v1/predictions/${p.id}` } }, { status: 201 });
    }
    const lu = /^\/v1\/predictions\/([\w-]+)$/.exec(url.pathname);
    if (req.method === "GET" && lu) {
      const p = predictions.get(lu[1]);
      if (!p) return Response.json({ detail: "introuvable" }, { status: 404 });
      p.lectures++;
      return Response.json(etat(p));
    }
    const fichier = /^\/fichiers\/([\w-]+)\.mp4$/.exec(url.pathname);
    if (req.method === "GET" && fichier) {
      const p = predictions.get(fichier[1]);
      if (!p) return new Response("introuvable", { status: 404 });
      return new Response(videoFausse(Number(p.input.duration ?? 5), String(p.input.aspect_ratio ?? "16:9")), { headers: { "content-type": "video/mp4" } });
    }
    return new Response("introuvable", { status: 404 });
  }) as typeof fetch;
  return { fetch: f, predictions, envois };
}

if (import.meta.main) {
  const port = Number(process.argv[2] ?? 8791);
  const faux = fauxReplicate({ base: `http://127.0.0.1:${port}` });
  Bun.serve({ hostname: "127.0.0.1", port, fetch: (req) => faux.fetch(req) });
  console.log(`faux Replicate sur http://127.0.0.1:${port}`);
}
