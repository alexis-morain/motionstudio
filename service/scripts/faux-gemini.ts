// Faux Gemini (lot 0.5) : même adresse et mêmes formes de réponse que l'API Interactions, sans clé ni dépense.
//   POST /v1beta/interactions  model lyria-* : MP3 (ffmpeg, battements réguliers, 30 s pour le clip, 60 s pour 3.5)
//                                            et texte des sections horodatées
//                              model gemini-nano-banana-3 : une image JPEG (ffmpeg) au format demandé, 1K
// Usage : bun service/scripts/faux-gemini.ts [port]   (8790 par défaut ; GEMINI_URL=http://127.0.0.1:8790)
// Dans les tests : `fauxGemini()` sert de `fetch` au service (voir fetchCompose).
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export type RequeteGemini = { url: string; cle: string | null; revision: string | null; corps: { model?: string; input?: unknown; response_format?: { aspect_ratio?: string } } };

function ffmpeg(args: string[], sortie: string): Uint8Array {
  const dossier = mkdtempSync(join(tmpdir(), "ms-faux-gemini-"));
  try {
    const f = join(dossier, sortie);
    const c = Bun.spawnSync(["ffmpeg", "-v", "error", "-y", ...args, f]);
    if (c.exitCode !== 0) throw new Error(c.stderr.toString().slice(0, 300));
    return new Uint8Array(readFileSync(f));
  } finally {
    rmSync(dossier, { recursive: true, force: true });
  }
}

/** Musique de `duree` s : une note tenue et un battement net toutes les 0,5 s (120 BPM), assez pour les temps forts. */
export function musiqueFausse(duree: number): Uint8Array {
  return ffmpeg(["-f", "lavfi", "-i", `aevalsrc='0.3*sin(2*PI*220*t)+0.6*sin(2*PI*80*t)*exp(-25*mod(t,0.5))':s=44100:d=${duree}`, "-ac", "2", "-b:a", "128k"], "m.mp3");
}

const TAILLES_1K: Record<string, [number, number]> = { "16:9": [1344, 768], "4:5": [896, 1120], "1:1": [1024, 1024], "9:16": [768, 1344] };

export function imageFausse(format: string, teinte: number): Uint8Array {
  const [l, h] = TAILLES_1K[format] ?? TAILLES_1K["1:1"];
  return ffmpeg(["-f", "lavfi", "-i", `testsrc2=s=${l}x${h}:r=1,hue=h=${teinte}`, "-frames:v", "1", "-q:v", "4"], "i.jpg");
}

const b64 = (o: Uint8Array) => Buffer.from(o).toString("base64");

/** Un `fetch` qui répond comme l'API Interactions de Gemini. `panne` : statut à rendre à chaque appel ; `panneAu` : le
 *  n-ième appel seul échoue (503) ; `sansSortie` : réponse sans audio ni image. */
export function fauxGemini(o: { panne?: number; panneAu?: number; sansSortie?: boolean } = {}) {
  const recues: RequeteGemini[] = [];
  let n = 0;
  const f = (async (entree: string | URL | Request, init: RequestInit = {}) => {
    const req = new Request(entree, init);
    const url = new URL(req.url);
    if (req.method !== "POST" || url.pathname !== "/v1beta/interactions") return new Response("introuvable", { status: 404 });
    const corps = JSON.parse(await req.text());
    recues.push({ url: req.url, cle: req.headers.get("x-goog-api-key"), revision: req.headers.get("api-revision"), corps });
    if (o.panne || o.panneAu === recues.length) {
      return Response.json({ error: { code: o.panne ?? 503, message: "panne simulée", status: "UNAVAILABLE" } }, { status: o.panne ?? 503 });
    }
    const id = `interaction-${++n}`;
    if (o.sansSortie) return Response.json({ id, status: "completed", steps: [{ type: "model_output", content: [] }] });
    const modele = String(corps.model ?? "");
    if (modele.startsWith("lyria-")) {
      const duree = modele === "lyria-3-clip-preview" ? 30 : 60;
      return Response.json({ id, status: "completed", steps: [
        { type: "user_input", content: [{ type: "text", text: String(corps.input) }] },
        { type: "model_output", content: [{ type: "text", text: "[0:00] Intro\n[0:08] Verse\n[0:16] Chorus\n[0:24] Outro" }, { type: "audio", mime_type: "audio/mpeg", data: b64(musiqueFausse(duree)) }] },
      ] });
    }
    if (modele === "gemini-nano-banana-3") {
      return Response.json({ id, status: "completed", steps: [
        { type: "model_output", content: [{ type: "image", mime_type: "image/jpeg", data: b64(imageFausse(String(corps.response_format?.aspect_ratio ?? "1:1"), (n * 70) % 360)) }] },
      ] });
    }
    return Response.json({ error: { code: 404, message: `modèle inconnu ${modele}` } }, { status: 404 });
  }) as typeof fetch;
  return { fetch: f, recues };
}

/** Un `fetch` qui envoie chaque requête au faux dont l'adresse la préfixe ; le reste au `repli`. */
export function fetchCompose(routes: Record<string, typeof fetch>, repli?: typeof fetch): typeof fetch {
  return (async (entree: string | URL | Request, init?: RequestInit) => {
    const u = entree instanceof Request ? entree.url : String(entree);
    for (const [prefixe, f] of Object.entries(routes)) if (u.startsWith(prefixe)) return f(entree, init);
    if (repli) return repli(entree, init);
    return new Response("aucun faux pour cette adresse", { status: 599 });
  }) as typeof fetch;
}

if (import.meta.main) {
  const port = Number(process.argv[2] ?? 8790);
  const faux = fauxGemini();
  Bun.serve({ hostname: "127.0.0.1", port, fetch: (req) => faux.fetch(req) });
  console.log(`faux Gemini sur http://127.0.0.1:${port}`);
}
