// Service Motion-Studio simulé, dans un processus à part (tests/studio-web.test.ts) : Worker du service appelé par
// Bun.serve, D1 sur bun:sqlite, R2 de Miniflare (getPlatformProxy). À part, parce que dans le long processus de la
// suite complète l'arrêt d'un autre serveur Bun emportait celui-ci (vu deux fois le 8/12). Ouvre une session pour
// web@exemple.fr et écrit sur stdout une ligne JSON { adresse, session } ; tourne jusqu'à ce qu'on l'arrête.
// Usage : bun tests/aides/service-simule.ts <origine du studio web>
import { join } from "node:path";
import { d1Simule } from "./d1-bun";
import { creerService } from "../../service/src/index";
import type { Env } from "../../service/src/config";
import { poserForfait } from "../../service/src/forfaits";
import { genererClesForfait } from "../../src/forfait/jeton";

const RACINE = join(import.meta.dir, "../..");
const { getPlatformProxy } = await import(join(RACINE, "service/node_modules/wrangler"));
const proxy = await getPlatformProxy({ configPath: join(RACINE, "service/wrangler.jsonc"), persist: false });
const db = d1Simule();
// Objet lu en entier : le flux du mandataire de Miniflare casse sous Bun (voir tests/sauvegarde.test.ts).
const r2 = new Proxy(proxy.env.SAUVEGARDES as R2Bucket, { get: (c, n) => n !== "get" ? Reflect.get(c, n).bind(c) : async (k: string) => {
  const o = await c.get(k); if (!o) return null; const b = await o.arrayBuffer();
  return { key: o.key, size: o.size, customMetadata: o.customMetadata, body: new Blob([b]).stream(), arrayBuffer: async () => b };
} });
// Lot 1.3 : jetons de forfait signés par une clé tirée ici ; le service local rend sa clé publique au studio de
// développement. Le compte est au forfait Solo au départ ; POST /essai/forfait?nom=<forfait> (route de ce script, hors
// du Worker) le change, pour les tests du forfait gratuit.
const env: Env = { DB: db, ENV: "local", SAUVEGARDES: r2, STUDIO_ORIGINES: process.argv[2] ?? "", FORFAIT_CLE_PRIVEE: (await genererClesForfait()).privee };
const worker = creerService();
let compte = "";
const serveur = Bun.serve({ hostname: "127.0.0.1", port: 0, maxRequestBodySize: 200 * 1024 * 1024, fetch: async (req) => {
  const u = new URL(req.url);
  if (req.method === "POST" && u.pathname === "/essai/forfait") {
    await poserForfait(db, compte, u.searchParams.get("nom") ?? "", { source: "admin" });
    return new Response("ok");
  }
  return worker.fetch(req, env);
} });
const adresse = `http://127.0.0.1:${serveur.port}`;
const post = (c: string, corps: unknown) => fetch(`${adresse}${c}`, { method: "POST", body: JSON.stringify(corps), headers: { "content-type": "application/json" } });
const journal = console.log;
console.log = (...a: unknown[]) => console.error(...a); // stdout : la seule ligne JSON
await post("/v1/connexion", { email: "web@exemple.fr" });
const jeton = /jeton=([0-9a-f]{64})/.exec((db.sqlite.query("SELECT corps FROM mails ORDER BY id DESC LIMIT 1").get() as { corps: string }).corps)![1];
const { session } = await (await post("/v1/connexion/verifier", { jeton })).json() as { session: string };
compte = (db.sqlite.query("SELECT id FROM comptes WHERE email = 'web@exemple.fr'").get() as { id: string }).id;
await poserForfait(db, compte, "solo", { source: "admin" });
journal(JSON.stringify({ adresse, session }));
process.on("SIGTERM", async () => { serveur.stop(true); await proxy.dispose(); process.exit(0); });
