// Faux ElevenLabs (lot W6) : mêmes adresses et mêmes formes de réponse que l'API, sans clé ni dépense. La voix est
// dite par `say` (Thomas) et encodée en MP3 par ffmpeg : une vraie voix, que whisper peut écouter. L'alignement donne à
// chaque caractère une part égale de la durée parlée (assez pour caler des sous-titres et vérifier la chaîne).
//   GET  /v1/voices                                         {voices: [{voice_id, name, labels}]}
//   POST /v1/text-to-speech/:voix/with-timestamps           {audio_base64, alignment, normalized_alignment}
// Usage : bun service/scripts/faux-elevenlabs.ts [port]   (8789 par défaut ; ELEVENLABS_URL=http://127.0.0.1:8789)
// Dans les tests : `fauxElevenLabs()` sert de `fetch` au service.
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const VOIX_FAUSSES = [{ voice_id: "faux-thomas-01", name: "Thomas (faux)", labels: { language: "fr" } }];

export type RequeteRecue = { url: string; methode: string; cle: string | null; corps: unknown };

function synthese(texte: string): { mp3: Uint8Array; duree: number } {
  const dossier = mkdtempSync(join(tmpdir(), "ms-faux-11-"));
  try {
    const aiff = join(dossier, "v.aiff");
    const mp3 = join(dossier, "v.mp3");
    const s = Bun.spawnSync(["say", "-v", "Thomas", "-r", "175", "-o", aiff, texte]);
    const source = s.exitCode === 0 ? ["-i", aiff] : ["-f", "lavfi", "-i", `sine=frequency=220:duration=${Math.max(1, texte.length / 15)}`];
    const c = Bun.spawnSync(["ffmpeg", "-v", "error", "-y", ...source, "-ar", "44100", "-ac", "1", "-b:a", "128k", mp3]);
    if (c.exitCode !== 0) throw new Error(c.stderr.toString().slice(0, 200));
    const p = Bun.spawnSync(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", mp3]);
    return { mp3: new Uint8Array(readFileSync(mp3)), duree: Number(p.stdout.toString().trim()) };
  } finally {
    rmSync(dossier, { recursive: true, force: true });
  }
}

export function alignementRegulier(texte: string, duree: number, marge = 0.05) {
  const characters = [...texte];
  const pas = Math.max(0, duree - 2 * marge) / Math.max(1, characters.length);
  const r = (x: number) => Math.round(x * 1000) / 1000;
  return {
    characters,
    character_start_times_seconds: characters.map((_, i) => r(marge + i * pas)),
    character_end_times_seconds: characters.map((_, i) => r(marge + (i + 1) * pas)),
  };
}

/** Un `fetch` qui répond comme ElevenLabs, et la liste des requêtes reçues. `panne` : statut à rendre (échec simulé) ;
 *  `pannes` : nombre de synthèses qui échouent avant que les suivantes réussissent (panne passagère). */
export function fauxElevenLabs(o: { panne?: number; pannes?: number } = {}) {
  let pannesRestantes = o.pannes ?? 0;
  const recues: RequeteRecue[] = [];
  const f = (async (entree: string | URL | Request, init: RequestInit = {}) => {
    const req = new Request(entree, init);
    const url = new URL(req.url);
    const texte = req.method === "POST" ? await req.text() : "";
    recues.push({ url: req.url, methode: req.method, cle: req.headers.get("xi-api-key"), corps: texte ? JSON.parse(texte) : null });
    if (o.panne) return new Response(JSON.stringify({ detail: { status: "panne", message: "panne simulée" } }), { status: o.panne });
    if (req.method === "GET" && url.pathname === "/v1/voices") return Response.json({ voices: VOIX_FAUSSES });
    const m = /^\/v1\/text-to-speech\/([^/]+)\/with-timestamps$/.exec(url.pathname);
    if (req.method === "POST" && m) {
      if (pannesRestantes > 0) { pannesRestantes--; return new Response(JSON.stringify({ detail: { status: "panne", message: "panne passagère simulée" } }), { status: 500 }); }
      const corps = JSON.parse(texte) as { text?: string };
      if (!corps.text) return new Response(JSON.stringify({ detail: { message: "text manquant" } }), { status: 422 });
      const { mp3, duree } = synthese(corps.text);
      const alignment = alignementRegulier(corps.text, duree);
      return Response.json({ audio_base64: Buffer.from(mp3).toString("base64"), alignment, normalized_alignment: alignment });
    }
    return new Response(JSON.stringify({ detail: { message: "adresse inconnue" } }), { status: 404 });
  }) as typeof fetch;
  return { fetch: f, recues };
}

if (import.meta.main) {
  const port = Number(process.argv[2] ?? 8789);
  const faux = fauxElevenLabs();
  Bun.serve({ hostname: "127.0.0.1", port, fetch: (req) => faux.fetch(req) });
  console.log(`faux ElevenLabs sur http://127.0.0.1:${port} (voix : ${VOIX_FAUSSES.map((v) => v.voice_id).join(", ")})`);
}
