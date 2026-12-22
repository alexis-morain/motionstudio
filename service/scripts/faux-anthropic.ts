// FAUX ANTHROPIC, LOCAL SEULEMENT. Répond sur http://127.0.0.1:8788/v1/messages comme l'API Messages, pour essayer le
// service (wrangler dev) sans compte Anthropic. Deux modes :
//   --relais-claude-p  chaque requête part à `claude -p` sur ce Mac (compte de CLAUDE_CONFIG_DIR ; exporter
//                      CLAUDE_CONFIG_DIR=~/.claude-pro). Les images jointes sont écrites dans un dossier temporaire et
//                      lues par l'outil Read. Jetons et coût sont ceux annoncés par claude -p, pas ceux de l'API.
//   --plafond          répond comme une organisation dont le plafond mensuel est atteint (essai de l'arrêt propre).
//   --films            réponses écrites d'avance par route (reponses-films.ts) : charte, storyboard, scène libre,
//                      relecture, retouche, doublage passent les contrôles ; création d'un film de bout en bout (lot W7).
//                      Répond aussi au préflight CORS, comme Anthropic pour un appel direct depuis le navigateur.
//   (sans option)      réponse fixe {"ok": true}, jetons inventés.
//   --delai <ms>       attend avant de répondre (appels qui se chevauchent : essai des plafonds sous concurrence).
// Jamais déployé : il n'existe que dans service/scripts.
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CORS_ANTHROPIC, messageFactice } from "./reponses-films";

const mode = process.argv.includes("--relais-claude-p") ? "relais" : process.argv.includes("--plafond") ? "plafond" : process.argv.includes("--films") ? "films" : "fixe";
const port = Number(process.env.PORT_FAUX_ANTHROPIC ?? 8788);
const i = process.argv.indexOf("--delai");
const delai = i > 0 ? Number(process.argv[i + 1]) : 0;
const alias: Record<string, string> = { "claude-sonnet-5-5": "sonnet", "claude-opus-5-5": "opus" };

type Bloc = { type: string; text?: string; source?: { media_type: string; data: string } };

async function relais(model: string, contenu: Bloc[]) {
  const images = contenu.filter((b) => b.type === "image");
  let prompt = contenu.filter((b) => b.type === "text").map((b) => b.text).join("\n");
  if (images.length) {
    const d = mkdtempSync(join(tmpdir(), "faux-anthropic-"));
    const chemins = images.map((b, i) => {
      const f = join(d, `image-${i + 1}.${b.source!.media_type.split("/")[1]}`);
      writeFileSync(f, Buffer.from(b.source!.data, "base64"));
      return f;
    });
    prompt = `Les images jointes sont dans ces fichiers, dans l'ordre (lis-les avec l'outil Read) :\n${chemins.map((c, i) => `image ${i + 1} : ${c}`).join("\n")}\n\n${prompt}`;
  }
  const args = ["claude", "-p", "--model", alias[model] ?? "sonnet", "--output-format", "json", ...(images.length ? ["--allowedTools", "Read"] : [])];
  const p = Bun.spawn(args, { stdin: new Blob([prompt]), stdout: "pipe", stderr: "pipe" });
  const [sortie, erreurs, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  const s = JSON.parse(sortie || "{}");
  if (code !== 0 || s.is_error) return Response.json({ type: "error", error: { type: "api_error", message: `relais claude -p : ${s.result ?? erreurs.slice(0, 300)}` } }, { status: 500 });
  const u = s.usage ?? {};
  console.log(`[faux Anthropic, relais claude -p] ${model} : ${u.input_tokens ?? 0} + ${u.output_tokens ?? 0} jetons, ${s.total_cost_usd ?? 0} $ annoncés`);
  return Response.json({ id: "local", type: "message", model, content: [{ type: "text", text: String(s.result) }], stop_reason: "end_turn",
    usage: { input_tokens: u.input_tokens ?? 0, output_tokens: u.output_tokens ?? 0, cache_read_input_tokens: u.cache_read_input_tokens ?? 0, cache_creation_input_tokens: u.cache_creation_input_tokens ?? 0 } });
}

Bun.serve({
  port,
  hostname: "127.0.0.1",
  async fetch(req) {
    if (mode === "films" && req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_ANTHROPIC });
    if (new URL(req.url).pathname !== "/v1/messages" || req.method !== "POST") return new Response("faux Anthropic local : POST /v1/messages", { status: 404 });
    const corps = await req.json() as { model: string; max_tokens: number; messages: { content: Bloc[] }[] };
    console.log(`[faux Anthropic, ${mode}] ${corps.model}, max_tokens ${corps.max_tokens}, ${corps.messages[0].content.length} bloc(s)`);
    if (delai) await Bun.sleep(delai);
    if (mode === "plafond") return Response.json({ type: "error", error: { type: "invalid_request_error", message: "You have reached your specified API usage limits. You will regain access on 2027-01-01 at 00:00 UTC." } }, { status: 400 });
    if (mode === "relais") return relais(corps.model, corps.messages[0].content);
    if (mode === "films") return Response.json(messageFactice(corps.model, corps.messages[0].content.filter((b) => b.type === "text").map((b) => b.text).join("\n")), { headers: CORS_ANTHROPIC });
    return Response.json({ id: "local", type: "message", model: corps.model, content: [{ type: "text", text: '{"ok": true}' }], stop_reason: "end_turn", usage: { input_tokens: 1000, output_tokens: 100 } });
  },
});
console.log(`faux Anthropic LOCAL (${mode}) sur http://127.0.0.1:${port}/v1/messages`);
