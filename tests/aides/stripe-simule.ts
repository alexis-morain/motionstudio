// Banc d'essai Stripe (lot 1.2) : le vrai service sur un D1 simulé, le faux Stripe dans le même processus (le service
// l'appelle par `fetch`, le faux lui remet ses webhooks signés par `service.fetch`). Même scénarios que
// service/scripts/essai-stripe.ts, qui les joue contre `wrangler dev`.
import { d1Simule } from "./d1-bun";
import { creerService } from "../../service/src/index";
import type { Env } from "../../service/src/config";
import { sommeMouvements } from "../../service/src/grand-livre";
import { creerFauxStripe, PRIX_FAUX } from "../../service/scripts/faux-stripe";
import { genererClesForfait } from "../../src/forfait/jeton";

export const SECRET = "whsec_essai";
export const STRIPE = "http://faux-stripe.local";

export async function banc(o: { env?: Partial<Env>; forme?: "basil" | "ancienne"; fraction?: number } = {}) {
  const db = d1Simule();
  const cles = await genererClesForfait();
  const env: Env = {
    DB: db, ENV: "local", ANTHROPIC_API_KEY: "sk-organisation", FORFAIT_CLE_PRIVEE: cles.privee, CREDITS_OFFERTS: "0",
    STRIPE_SECRET_KEY: "sk_test_faux", STRIPE_WEBHOOK_SECRET: SECRET, STRIPE_URL: STRIPE, URL_RETOUR_PAIEMENT: "http://studio.local/",
    STRIPE_PRIX_PERSO: PRIX_FAUX.perso, STRIPE_PRIX_SOLO: PRIX_FAUX.solo, STRIPE_PRIX_PRO: PRIX_FAUX.pro, STRIPE_PRIX_STUDIO: PRIX_FAUX.studio, STRIPE_PRIX_RECHARGE: PRIX_FAUX.recharge,
    ...o.env,
  };
  let faux!: ReturnType<typeof creerFauxStripe>;
  const service = creerService(((u: string | URL | Request, i?: RequestInit) => {
    const url = String(u instanceof Request ? u.url : u);
    return url.startsWith(STRIPE) ? faux.fetch(new Request(url, i)) : Promise.resolve(new Response("{}", { status: 500 }));
  }) as unknown as typeof fetch);
  const appeler = (chemin: string, init: RequestInit = {}) => service.fetch(new Request(`http://service${chemin}`, init), env);
  faux = creerFauxStripe({
    secret: SECRET, base: STRIPE, forme: o.forme, fractionProrata: o.fraction,
    livrer: async (corps, entete) => (await appeler("/v1/stripe/webhook", { method: "POST", body: corps, headers: { "stripe-signature": entete, "content-type": "application/json" } })).status,
  });
  const post = (chemin: string, corps: unknown, session?: string) => appeler(chemin, { method: "POST", body: JSON.stringify(corps), headers: { "content-type": "application/json", ...(session ? { authorization: `Bearer ${session}` } : {}) } });
  const lire = (chemin: string, session: string) => appeler(chemin, { headers: { authorization: `Bearer ${session}` } });
  const connecter = async (email: string) => {
    await post("/v1/connexion", { email });
    const mail = db.sqlite.query("SELECT corps FROM mails WHERE a = ?1 ORDER BY id DESC LIMIT 1").get(email) as { corps: string };
    const jeton = /jeton=([0-9a-f]{64})/.exec(mail.corps)![1];
    const r = await (await post("/v1/connexion/verifier", { jeton })).json() as { session: string };
    const compte = (db.sqlite.query("SELECT id FROM comptes WHERE email = ?1").get(email) as { id: string }).id;
    return { session: r.session, compte, email };
  };
  const solde = (compte: string) => (db.sqlite.query("SELECT solde FROM comptes WHERE id = ?1").get(compte) as { solde: number }).solde;
  /** Le solde est toujours la somme du grand livre. */
  const coherent = async (compte: string) => { const s = solde(compte), m = await sommeMouvements(db, compte); if (s !== m) throw new Error(`solde ${s} ≠ grand livre ${m}`); return s; };
  const brut = (compte: string) => db.sqlite.query("SELECT forfait, forfait_jusqua AS jusqua, forfait_source AS source, forfait_reference AS reference FROM comptes WHERE id = ?1").get(compte) as { forfait: string; jusqua: string | null; source: string; reference: string };
  /** Checkout puis paiement de la session : l'enchaînement d'un client qui s'abonne ou recharge. */
  const acheter = async (c: { session: string }, offre: string, opt?: Parameters<typeof faux.payer>[1]) => {
    const r = await post("/v1/stripe/checkout", { offre, langue: "fr" }, c.session);
    if (r.status !== 200) throw new Error(`checkout ${offre} : ${r.status} ${await r.text()}`);
    const { url } = await r.json() as { url: string };
    return faux.payer(url.split("/pay/")[1], opt);
  };
  return { db, env, service, appeler, post, lire, connecter, solde, coherent, brut, acheter, faux };
}
