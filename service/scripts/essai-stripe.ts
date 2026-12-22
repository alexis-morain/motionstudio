// Essai de bout en bout du lot 1.2 contre le VRAI Worker : `wrangler dev` (workerd, D1 local, migrations appliquées),
// le faux Stripe dans ce processus (il reçoit les appels du Worker et lui remet ses webhooks signés). Joue les 6 cas :
// abonnement, changement de forfait (montée, descente), résiliation, échec de paiement, recharge, remboursement, avec
// le solde vérifié à chaque étape par le Worker (/v1/compte) ET par la somme du grand livre (admin.ts solde).
// Rien n'est déployé, aucune clé Stripe, aucun compte Cloudflare touché.
//   bun service/scripts/essai-stripe.ts [--sortie <dossier>]
// Rapport JSON dans <sortie>/rapport.json ; code de sortie 1 si une étape n'a pas le solde attendu.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { signerWebhook } from "../src/stripe-api";
import { creerFauxStripe } from "./faux-stripe";

const SERVICE = resolve(import.meta.dir, "..");
const args = process.argv.slice(2);
const option = (n: string) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
const sortie = resolve(option("sortie") ?? mkdtempSync(join(tmpdir(), "essai-stripe-")));
mkdirSync(sortie, { recursive: true });
const base = mkdtempSync(join(tmpdir(), "essai-stripe-d1-"));
const SECRET = "whsec_essai_local";
const port = 8800 + Math.floor(Math.random() * 100);
const portFaux = 8900 + Math.floor(Math.random() * 100);
const ADRESSE = `http://127.0.0.1:${port}`;

const admin = (...a: string[]) => {
  const r = Bun.spawnSync(["bun", join(SERVICE, "scripts/admin.ts"), ...a, "--base", base], { cwd: SERVICE, stdout: "pipe", stderr: "pipe", env: process.env });
  if (r.exitCode !== 0) throw new Error(`admin ${a[0]} : ${r.stderr.toString()}`);
  return r.stdout.toString();
};

const etapes: { cas: string; etape: string; attendu: unknown; obtenu: unknown; ok: boolean }[] = [];
let wrangler: ReturnType<typeof Bun.spawn> | null = null;

try {
  admin("migrer");
  wrangler = Bun.spawn([join(SERVICE, "node_modules/.bin/wrangler"), "dev", "--port", String(port), "--ip", "127.0.0.1", "--persist-to", base, "--show-interactive-dev-session=false",
    "--var", "STRIPE_SECRET_KEY:sk_test_faux", "--var", `STRIPE_WEBHOOK_SECRET:${SECRET}`, "--var", `STRIPE_URL:http://127.0.0.1:${portFaux}`, "--var", "CREDITS_OFFERTS:0"],
    { cwd: SERVICE, stdout: Bun.file(join(sortie, "wrangler.log")), stderr: Bun.file(join(sortie, "wrangler.err.log")), env: { ...process.env, CI: "1" } });
  for (let i = 0; ; i++) {
    try { if ((await fetch(`${ADRESSE}/v1/compte`)).status === 401) break; } catch { /* pas encore */ }
    if (i > 120) throw new Error("wrangler dev ne répond pas");
    await Bun.sleep(500);
  }

  const faux = creerFauxStripe({
    secret: SECRET, base: `http://127.0.0.1:${portFaux}`,
    livrer: async (corps, entete) => (await fetch(`${ADRESSE}/v1/stripe/webhook`, { method: "POST", body: corps, headers: { "content-type": "application/json", "stripe-signature": entete } })).status,
  });
  const serveurFaux = Bun.serve({ port: portFaux, hostname: "127.0.0.1", fetch: (req) => faux.fetch(req) });

  const post = (c: string, corps: unknown, session?: string) => fetch(`${ADRESSE}${c}`, { method: "POST", body: JSON.stringify(corps), headers: { "content-type": "application/json", ...(session ? { authorization: `Bearer ${session}` } : {}) } });
  const lire = (c: string, session: string) => fetch(`${ADRESSE}${c}`, { headers: { authorization: `Bearer ${session}` } });
  const connecter = async (email: string) => {
    await post("/v1/connexion", { email });
    const jeton = /jeton=([0-9a-f]{64})/.exec(admin("mail", email))![1];
    const { session } = await (await post("/v1/connexion/verifier", { jeton })).json() as { session: string };
    return { session, email };
  };
  const acheter = async (c: { session: string }, offre: string) => {
    const r = await post("/v1/stripe/checkout", { offre, langue: "fr" }, c.session);
    if (!r.ok) throw new Error(`checkout ${offre} : ${r.status} ${await r.text()}`);
    return faux.payer(((await r.json()) as { url: string }).url.split("/pay/")[1]);
  };
  const etat = async (c: { session: string }) => (await (await lire("/v1/stripe/etat", c.session)).json()) as { forfait: string; abonne: boolean; jusqua: string | null };
  const solde = async (c: { session: string }) => ((await (await lire("/v1/compte", c.session)).json()) as { solde: number }).solde;
  /** Vérifie solde du Worker, somme du grand livre (écart refusé) et forfait. */
  async function verifier(cas: string, etape: string, c: { session: string; email: string }, attendu: { solde: number; forfait?: string }) {
    const ledger = admin("solde", c.email);
    const obtenu = { solde: await solde(c), forfait: (await etat(c)).forfait, grandLivreOk: !ledger.includes("ÉCART"), ledger: ledger.trim() };
    const ok = obtenu.solde === attendu.solde && (attendu.forfait === undefined || obtenu.forfait === attendu.forfait) && obtenu.grandLivreOk;
    etapes.push({ cas, etape, attendu, obtenu, ok });
    console.log(`${ok ? "✓" : "✗"} ${cas} — ${etape} : solde ${obtenu.solde} (attendu ${attendu.solde}), forfait ${obtenu.forfait}${attendu.forfait ? ` (attendu ${attendu.forfait})` : ""}`);
  }
  const verifierVrai = (cas: string, etape: string, ok: boolean, obtenu: unknown) => { etapes.push({ cas, etape, attendu: true, obtenu, ok }); console.log(`${ok ? "✓" : "✗"} ${cas} — ${etape}`); };

  // Webhook refusé s'il n'est pas signé, ou signé trop tard.
  const corpsBidon = JSON.stringify({ id: "evt_bidon", type: "invoice.paid", livemode: false, data: { object: {} } });
  verifierVrai("sécurité", "webhook sans signature refusé (400)", (await fetch(`${ADRESSE}/v1/stripe/webhook`, { method: "POST", body: corpsBidon })).status === 400, null);
  verifierVrai("sécurité", "webhook signé d'il y a une heure refusé (400)", (await fetch(`${ADRESSE}/v1/stripe/webhook`, { method: "POST", body: corpsBidon, headers: { "stripe-signature": await signerWebhook(corpsBidon, SECRET, Math.floor(Date.now() / 1000) - 3600) } })).status === 400, null);
  const grille = await (await fetch(`${ADRESSE}/v1/grille`)).json() as { provisoire: boolean; paiement: { actif: boolean; mode: string } };
  verifierVrai("grille", "GET /v1/grille : provisoire, paiement actif en mode test", grille.provisoire && grille.paiement.actif && grille.paiement.mode === "test", grille);

  // 1. Abonnement
  const a = await connecter("abonne@exemple.fr");
  const ra = await acheter(a, "solo");
  await verifier("1 abonnement", "Solo payé : 100 crédits", a, { solde: 100, forfait: "solo" });
  for (const e of [...faux.evenements]) await faux.rejouer(e.id);
  await verifier("1 abonnement", "événements rejoués : rien de plus", a, { solde: 100, forfait: "solo" });

  // 2. Changement de forfait
  const m = await post("/v1/stripe/changer", { forfait: "pro" }, a.session);
  verifierVrai("2 changement", "montée Solo → Pro acceptée", m.ok, await m.json());
  await verifier("2 changement", "montée : +200 crédits (300 − 100), Pro tout de suite", a, { solde: 300, forfait: "pro" });
  const d = await post("/v1/stripe/changer", { forfait: "solo" }, a.session);
  verifierVrai("2 changement", "descente Pro → Solo acceptée", d.ok, await d.json());
  await verifier("2 changement", "descente : Pro gardé jusqu'à l'échéance, aucun crédit", a, { solde: 300, forfait: "pro" });
  await faux.renouveler(ra.abonnement!);
  await verifier("2 changement", "échéance au tarif Solo : Solo, +100 crédits", a, { solde: 400, forfait: "solo" });

  // 3. Résiliation
  const r = await connecter("resilie@exemple.fr");
  const rr = await acheter(r, "pro");
  await faux.resilier(rr.abonnement!);
  await verifier("3 résiliation", "résiliation en fin de période : Pro jusqu'au bout", r, { solde: 300, forfait: "pro" });
  await faux.terminer(rr.abonnement!);
  await verifier("3 résiliation", "période finie : gratuit, crédits gardés", r, { solde: 300, forfait: "decouverte" });

  // 4. Échec de paiement
  const e = await connecter("echec@exemple.fr");
  const re = await acheter(e, "solo");
  const jusqua = (await etat(e)).jusqua;
  await faux.renouveler(re.abonnement!, { paye: false });
  await verifier("4 échec", "paiement refusé : aucun crédit du mois", e, { solde: 100, forfait: "solo" });
  verifierVrai("4 échec", "fin de forfait non prolongée (jamais de mois gratuit)", (await etat(e)).jusqua === jusqua, { avant: jusqua, apres: (await etat(e)).jusqua });
  await faux.impaye(re.abonnement!);
  await verifier("4 échec", "Stripe renonce (impayé) : forfait suspendu", e, { solde: 100, forfait: "decouverte" });
  const e2 = await connecter("echec2@exemple.fr");
  const re2 = await acheter(e2, "solo");
  await faux.renouveler(re2.abonnement!, { paye: false });
  await faux.retablir(re2.abonnement!);
  await verifier("4 échec", "carte remplacée avant la fin de la grâce : crédits du mois versés", e2, { solde: 200, forfait: "solo" });

  // 5. Recharge
  const c5 = await connecter("recharge@exemple.fr");
  const rc = await acheter(c5, "recharge");
  await verifier("5 recharge", "recharge payée : 50 crédits, forfait inchangé", c5, { solde: 50, forfait: "decouverte" });
  for (const ev of [...faux.evenements]) await faux.rejouer(ev.id);
  await verifier("5 recharge", "événements rejoués : rien de plus", c5, { solde: 50, forfait: "decouverte" });

  // 6. Remboursement
  await faux.rembourser(rc.charge!, 600);
  await verifier("6 remboursement", "moitié remboursée (6 € sur 12 €) : 25 crédits repris", c5, { solde: 25, forfait: "decouverte" });
  await faux.rejouer(faux.dernierEvenement("charge.refunded")!.id);
  await verifier("6 remboursement", "événement rejoué : rien de plus", c5, { solde: 25, forfait: "decouverte" });
  await faux.rembourser(rc.charge!, 600);
  await verifier("6 remboursement", "tout remboursé : solde à 0, jamais négatif", c5, { solde: 0, forfait: "decouverte" });
  const refus = faux.livraisons.filter((l) => l.statut !== 200);
  verifierVrai("bilan", `${faux.livraisons.length} webhooks livrés, tous acceptés (200)`, refus.length === 0, refus);
  serveurFaux.stop(true);
} catch (err) {
  etapes.push({ cas: "erreur", etape: String((err as Error).message), attendu: null, obtenu: String((err as Error).stack ?? err), ok: false });
  console.error(err);
} finally {
  wrangler?.kill("SIGINT");
  await Promise.race([wrangler?.exited, Bun.sleep(8000)]);
  if (wrangler && wrangler.exitCode === null) wrangler.kill("SIGKILL");
  writeFileSync(join(sortie, "rapport.json"), JSON.stringify({ date: new Date().toISOString(), service: "wrangler dev (workerd, D1 local)", ok: etapes.every((x) => x.ok), etapes }, null, 2));
  if (base.includes("essai-stripe-d1-")) rmSync(base, { recursive: true, force: true });
  console.log(`rapport : ${join(sortie, "rapport.json")}`);
  process.exit(etapes.every((x) => x.ok) ? 0 : 1);
}
