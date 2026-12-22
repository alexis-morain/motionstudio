// Crée dans Stripe (MODE TEST) les produits, les prix, le portail client et le point d'arrivée des webhooks de la grille
// (src/forfait/grille.ts). PAS LANCÉ à ce stade : il attend un compte Stripe MotionStudio et sa clé de test (décision
// d'Alexis ; aucune clé d'un autre projet ne doit servir). Une clé de production est refusée (même garde que le Worker).
//   STRIPE_SECRET_KEY=sk_test_… bun service/scripts/stripe-produits.ts --tax-code txcd_10103001 --webhook https://<service>/v1/stripe/webhook
//        [--retour https://…/] [--secret-webhook-vers <fichier>] [--seche]
//   --tax-code   code fiscal ÉLIGIBLE à Managed Payments (obligatoire ; txcd_10103001 = SaaS usage professionnel, voir la liste
//                https://docs.stripe.com/payments/managed-payments/eligibility) : à confirmer avec la relecture juridique
//   --webhook    adresse publique du Worker pour /v1/stripe/webhook (sinon le point d'arrivée n'est pas créé)
//   --retour     adresse de retour du portail (URL_RETOUR_PAIEMENT)
//   --secret-webhook-vers  écrit le secret de signature (whsec_…, rendu une seule fois par Stripe) dans ce fichier en 0600 ; jamais affiché
//   --seche      n'appelle pas Stripe : montre ce qui serait créé
// Idempotent : un prix est retrouvé par sa clé de recherche (lookup_key « motionstudio_<offre> »), un point d'arrivée par son adresse.
// Sortie : les lignes STRIPE_PRIX_… à poser comme variables du Worker (ce ne sont pas des secrets) et l'identifiant du portail.
// Les paramètres suivent l'API lue le 15/12/2026 ; non essayés contre un vrai compte : vérifier à la première exécution.
import { writeFileSync } from "node:fs";
import { FORFAITS_GRILLE, FORFAITS_PAYANTS, RECHARGE } from "../../src/forfait/grille";
import { clientStripe, configStripe, VERSION_API_STRIPE, type Any } from "../src/stripe-api";

const args = process.argv.slice(2);
const option = (n: string) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
const seche = args.includes("--seche");
const taxCode = option("tax-code");
const webhook = option("webhook");
const retour = option("retour");
const fichierSecret = option("secret-webhook-vers");

const EVENEMENTS = ["customer.subscription.created", "customer.subscription.updated", "customer.subscription.deleted", "invoice.paid", "invoice.payment_failed",
  "checkout.session.completed", "checkout.session.async_payment_succeeded", "charge.refunded"];

const offres = [
  ...FORFAITS_PAYANTS.map((id) => ({ id, nom: `MotionStudio ${FORFAITS_GRILLE[id].nom}`, centimes: FORFAITS_GRILLE[id].prixMoisEuros * 100, recurrent: true,
    description: `Forfait mensuel : ${FORFAITS_GRILLE[id].creditsMois} crédits par mois` })),
  { id: RECHARGE.id, nom: "MotionStudio Recharge", centimes: RECHARGE.prixEuros * 100, recurrent: false, description: `${RECHARGE.credits} crédits, valables ${RECHARGE.validiteMois} mois` },
];

if (!taxCode || !/^txcd_\d+$/.test(taxCode)) { console.error("--tax-code txcd_… obligatoire (code fiscal éligible à Managed Payments)."); process.exit(1); }

if (seche) {
  console.log("Mode sec : rien n'est envoyé à Stripe. Seraient créés (HT, EUR, taxe exclusive) :");
  for (const o of offres) console.log(`  ${o.id.padEnd(9)} ${o.nom} : ${(o.centimes / 100).toFixed(2)} €${o.recurrent ? " / mois" : " (une fois)"}, code fiscal ${taxCode}, clé « motionstudio_${o.id} »`);
  console.log(webhook ? `  webhook ${webhook} (API ${VERSION_API_STRIPE}) : ${EVENEMENTS.join(", ")}` : "  (pas de webhook : --webhook absent)");
  console.log("  portail client : moyen de paiement, factures, résiliation en fin de période, changement de forfait (montée tout de suite, descente à l'échéance)");
  process.exit(0);
}

const c = configStripe({ STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY, ENV: "script" } as never);
if (!c.ok) { console.error(c.message); process.exit(1); }
if (c.mode !== "test") { console.error("Ce script ne tourne qu'en mode test."); process.exit(1); }
const api = clientStripe(c);

const prix: Record<string, string> = {};
const produits: Record<string, string> = {};
for (const o of offres) {
  const cle = `motionstudio_${o.id}`;
  const trouves = await api.get<Any>(`/v1/prices?lookup_keys[0]=${cle}&active=true&limit=1`);
  if (trouves.data?.[0]) { prix[o.id] = trouves.data[0].id; produits[o.id] = String(trouves.data[0].product); console.log(`${o.id} : prix déjà là (${prix[o.id]})`); continue; }
  const produit = await api.post<Any>("/v1/products", { name: o.nom, description: o.description, tax_code: taxCode, metadata: { offre: o.id, appli: "motionstudio" } });
  const p = await api.post<Any>("/v1/prices", {
    product: produit.id, currency: "eur", unit_amount: o.centimes, tax_behavior: "exclusive", lookup_key: cle, metadata: { offre: o.id },
    ...(o.recurrent ? { recurring: { interval: "month" } } : {}),
  });
  prix[o.id] = p.id; produits[o.id] = produit.id;
  console.log(`${o.id} : produit ${produit.id}, prix ${p.id}`);
}

let portail = "";
{
  const p = await api.post<Any>("/v1/billing_portal/configurations", {
    business_profile: { headline: "MotionStudio : abonnement et factures" },
    ...(retour ? { default_return_url: retour } : {}),
    features: {
      customer_update: { enabled: true, allowed_updates: ["email", "address", "tax_id"] },
      invoice_history: { enabled: true },
      payment_method_update: { enabled: true },
      subscription_cancel: { enabled: true, mode: "at_period_end", proration_behavior: "none" },
      subscription_update: {
        enabled: true, default_allowed_updates: ["price"], proration_behavior: "always_invoice",
        products: FORFAITS_PAYANTS.map((id) => ({ product: produits[id], prices: [prix[id]] })),
        schedule_at_period_end: { conditions: [{ type: "decreasing_item_amount" }] },
      },
    },
  });
  portail = p.id;
}

if (webhook) {
  const existants = await api.get<Any>("/v1/webhook_endpoints?limit=100");
  const deja = existants.data?.find((e: Any) => e.url === webhook);
  if (deja) console.log(`webhook déjà là (${deja.id}) : son secret n'est plus lisible ; le supprimer dans le tableau de bord pour en tirer un nouveau.`);
  else {
    const e = await api.post<Any>("/v1/webhook_endpoints", { url: webhook, api_version: VERSION_API_STRIPE, enabled_events: EVENEMENTS, description: "MotionStudio (service)" });
    console.log(`webhook créé (${e.id}) pour ${webhook}`);
    if (fichierSecret && e.secret) { writeFileSync(fichierSecret, `${e.secret}\n`, { mode: 0o600 }); console.log(`secret de signature écrit dans ${fichierSecret} (0600) : \`wrangler secret put STRIPE_WEBHOOK_SECRET < ${fichierSecret}\`, puis effacer le fichier.`); }
    else if (e.secret) console.log("secret de signature non affiché (relancer avec --secret-webhook-vers <fichier> sur un nouveau point d'arrivée).");
  }
}

console.log("\nÀ poser comme variables du Worker (wrangler.jsonc, pas des secrets) :");
for (const o of offres) console.log(`STRIPE_PRIX_${o.id.toUpperCase()}=${prix[o.id]}`);
console.log(`STRIPE_PORTAIL_CONFIG=${portail}`);
console.log("\nSecrets (wrangler secret put) : STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET. Mode réel : jamais avant la relecture juridique (STRIPE_MODE_REEL).");
