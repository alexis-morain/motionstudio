// FAUX STRIPE, LOCAL SEULEMENT (lot 1.2). Aucune clé, aucun compte Stripe : il sert les routes que le Worker emploie
// (Checkout, abonnements, portail) et émet des webhooks signés comme Stripe (en-tête Stripe-Signature, HMAC-SHA256),
// pour jouer abonnement, changement de forfait, résiliation, échec de paiement, recharge et remboursement de bout en
// bout. Il tient son état en mémoire.
//   bun service/scripts/faux-stripe.ts [--cible http://127.0.0.1:8787/v1/stripe/webhook] [--secret whsec_faux]
// écoute sur 127.0.0.1:8792 (PORT_FAUX_STRIPE) : le Worker l'appelle par STRIPE_URL (wrangler.jsonc) ; les commandes de
// scénario passent par POST /_faux/<action> (JSON) ou, en code, par l'objet rendu par creerFauxStripe().
// Les formes d'objets suivent l'API « basil » (VERSION_API_STRIPE) : période sur la ligne d'abonnement, facture sans
// payment_intent, abonnement de la facture sous parent.subscription_details. `forme: "ancienne"` rend les formes d'avant
// (current_period_end sur l'abonnement, invoice.subscription et invoice.payment_intent), que le Worker lit aussi.
// Jamais déployé : il n'existe que dans service/scripts.
import { FORFAITS_GRILLE, RECHARGE } from "../../src/forfait/grille";
import { signerWebhook } from "../src/stripe-api";

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
export type Livraison = { evenement: string; type: string; statut: number };
export type OptionsFaux = {
  secret: string;
  /** Remet un webhook au Worker (corps JSON et en-tête Stripe-Signature) ; rend le statut HTTP. */
  livrer: (corps: string, entete: string) => Promise<number>;
  /** Identifiants de prix, comme les variables STRIPE_PRIX_* du Worker : offre → price_… */
  prix?: Record<string, string>;
  forme?: "basil" | "ancienne";
  base?: string; // adresse publique du faux, pour les « url » rendues
  maintenant?: () => number; // epoch en secondes
  fractionProrata?: number; // part de période restante lors d'un changement de forfait (0,5 par défaut)
};

export const PRIX_FAUX = Object.fromEntries([...Object.keys(FORFAITS_GRILLE).filter((f) => FORFAITS_GRILLE[f].prixMoisEuros > 0), RECHARGE.id].map((o) => [o, `price_faux_${o}`]));
const JOUR = 86_400;
const MOIS = 30 * JOUR;

/** Décode un corps application/x-www-form-urlencoded à la Stripe : a[b][0][c]=v → { a: { b: [ { c: v } ] } }. */
export function decoder(corps: string): Obj {
  const racine: Obj = {};
  for (const [cle, valeur] of new URLSearchParams(corps)) {
    const chemin = cle.replace(/\]/g, "").split("[");
    let nœud: Obj = racine;
    chemin.forEach((k, i) => {
      if (i === chemin.length - 1) { nœud[k] = valeur; return; }
      nœud[k] ??= /^\d+$/.test(chemin[i + 1]) ? [] : {};
      nœud = nœud[k];
    });
  }
  return racine;
}

export function creerFauxStripe(o: OptionsFaux) {
  const prix = o.prix ?? PRIX_FAUX;
  const offreDuPrix = (p: string) => Object.entries(prix).find(([, v]) => v === p)?.[0];
  const centimes = (offre: string) => (offre === RECHARGE.id ? RECHARGE.prixEuros : FORFAITS_GRILLE[offre].prixMoisEuros) * 100;
  const forme = o.forme ?? "basil";
  const maintenant = o.maintenant ?? (() => Math.floor(Date.now() / 1000));
  const base = () => (o.base ?? "http://127.0.0.1:8792").replace(/\/$/, "");
  let n = 0;
  const id = (prefixe: string) => `${prefixe}_faux_${++n}`;

  const sessions = new Map<string, Obj>();
  const clients = new Map<string, Obj>(); // cus_… → { id, email }
  const abonnements = new Map<string, Obj>();
  const factures = new Map<string, Obj>();
  const charges = new Map<string, Obj>();
  const evenements: Obj[] = [];
  const livraisons: Livraison[] = [];
  const requetes: { chemin: string; methode: string; corps: Obj }[] = [];
  const reglages = { carteRefusee: false }; // le prochain paiement automatique est refusé

  // ── Objets ────────────────────────────────────────────────────────────────────────────────────────────────────────
  const objetAbonnement = (s: Obj): Obj => ({
    id: s.id, object: "subscription", customer: s.client, status: s.statut, cancel_at_period_end: s.finDePeriode, metadata: s.metadata,
    items: { data: [{ id: s.item, price: { id: prix[s.offre] }, ...(forme === "basil" ? { current_period_start: s.debut, current_period_end: s.fin } : {}) }] },
    ...(forme === "ancienne" ? { current_period_start: s.debut, current_period_end: s.fin } : {}),
  });
  const ligne = (offre: string, o2: { montant: number; proration: boolean; debut: number; fin: number }): Obj => ({
    amount: o2.montant, period: { start: o2.debut, end: o2.fin },
    ...(forme === "basil" ? { pricing: { price_details: { price: prix[offre] } }, parent: { subscription_item_details: { proration: o2.proration } } } : { price: { id: prix[offre] }, proration: o2.proration }),
  });
  const objetFacture = (f: Obj): Obj => ({
    id: f.id, object: "invoice", customer: f.client, billing_reason: f.raison, status: f.paye ? "paid" : "open", amount_paid: f.paye ? f.montant : 0, amount_due: f.montant,
    lines: { data: f.lignes.map((l: Obj) => ligne(l.offre, l)) },
    ...(forme === "basil"
      ? { parent: { type: "subscription_details", subscription_details: { subscription: f.abonnement, metadata: f.metadata } } }
      : { subscription: f.abonnement, subscription_details: { metadata: f.metadata }, payment_intent: f.intention, charge: f.charge }),
  });
  const objetCharge = (c: Obj): Obj => ({
    id: c.id, object: "charge", customer: c.client, amount: c.montant, amount_refunded: c.rembourse, payment_intent: c.intention, status: "succeeded",
    ...(forme === "ancienne" && c.facture ? { invoice: c.facture } : {}),
  });

  // ── Événements ────────────────────────────────────────────────────────────────────────────────────────────────────
  async function envoyer(ev: Obj): Promise<number> {
    const corps = JSON.stringify(ev);
    const statut = await o.livrer(corps, await signerWebhook(corps, o.secret, maintenant()));
    livraisons.push({ evenement: ev.id, type: ev.type, statut });
    return statut;
  }
  async function emettre(type: string, objet: Obj): Promise<Obj> {
    const ev = { id: id("evt"), object: "event", api_version: "2025-03-31.basil", created: maintenant(), livemode: false, type, data: { object: objet } };
    evenements.push(ev);
    await envoyer(ev);
    return ev;
  }
  const emettreAbonnement = (type: string, s: Obj) => emettre(type, objetAbonnement(s));
  const emettreFacture = (type: string, f: Obj) => emettre(type, objetFacture(f));

  function nouvelleFacture(s: Obj, raison: string, lignes: Obj[], paye: boolean): Obj {
    const f = { id: id("in"), client: s.client, abonnement: s.id, raison, lignes, montant: lignes.reduce((t, l) => t + l.montant, 0), paye, metadata: s.metadata, intention: id("pi"), charge: id("ch") };
    factures.set(f.id, f);
    if (paye) charges.set(f.charge, { id: f.charge, client: s.client, montant: f.montant, rembourse: 0, intention: f.intention, facture: f.id });
    return f;
  }

  // ── Routes de l'API Stripe ────────────────────────────────────────────────────────────────────────────────────────
  const reponse = (corps: Obj, statut = 200) => Response.json(corps, { status: statut });
  const erreur = (statut: number, code: string, message: string) => reponse({ error: { type: "invalid_request_error", code, message } }, statut);

  async function fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const chemin = url.pathname;
    if (chemin.startsWith("/_faux/")) return commandes(req, chemin.slice(7));
    if (req.headers.get("stripe-version") !== "2025-03-31.basil") return erreur(400, "version", "version d'API attendue : 2025-03-31.basil");
    if (!/^Bearer sk_test_|^Bearer sk_faux/.test(req.headers.get("authorization") ?? "")) return erreur(401, "cle", "clé API invalide");
    const corps = req.method === "POST" ? decoder(await req.text()) : {};
    requetes.push({ chemin, methode: req.method, corps });

    if (req.method === "POST" && chemin === "/v1/checkout/sessions") {
      const prixDemande = corps.line_items?.[0]?.price as string;
      const offre = offreDuPrix(prixDemande);
      if (!offre) return erreur(400, "prix", `prix inconnu : ${prixDemande}`);
      if (corps.managed_payments?.enabled !== "true") return erreur(400, "managed_payments", "managed_payments[enabled]=true attendu");
      if (!["subscription", "payment"].includes(corps.mode) || (corps.mode === "subscription") !== (offre !== RECHARGE.id)) return erreur(400, "mode", "mode incompatible avec le prix");
      const s = { id: id("cs"), offre, mode: corps.mode, client: corps.customer as string | undefined, email: corps.customer_email as string | undefined, reference: corps.client_reference_id,
        metadata: corps.metadata ?? {}, metaAbonnement: corps.subscription_data?.metadata ?? {}, metaPaiement: corps.payment_intent_data?.metadata ?? {}, succes: corps.success_url, annule: corps.cancel_url, etat: "ouverte" };
      sessions.set(s.id, s);
      return reponse({ id: s.id, object: "checkout.session", url: `${base()}/pay/${s.id}`, mode: s.mode });
    }
    let m = /^\/v1\/subscriptions\/([^/]+)$/.exec(chemin);
    if (m) {
      const s = abonnements.get(decodeURIComponent(m[1]));
      if (!s) return erreur(404, "resource_missing", "abonnement inconnu");
      if (req.method === "GET") return reponse(objetAbonnement(s));
      if (req.method === "POST") return changerForfait(s, corps);
    }
    if (req.method === "POST" && chemin === "/v1/billing_portal/sessions") {
      if (!clients.has(corps.customer)) return erreur(400, "resource_missing", "client inconnu");
      return reponse({ id: id("bps"), object: "billing_portal.session", url: `${base()}/portail/${corps.customer}`, return_url: corps.return_url });
    }
    return erreur(404, "route", `route inconnue : ${req.method} ${chemin}`);
  }

  /** POST /v1/subscriptions/:id : changement de prix. Montée facturée tout de suite (refusée si la carte l'est), descente sans prorata. */
  async function changerForfait(s: Obj, corps: Obj): Promise<Response> {
    const neuf = offreDuPrix(corps.items?.[0]?.price);
    if (!neuf || corps.items?.[0]?.id !== s.item) return erreur(400, "items", "ligne ou prix invalide");
    const ancien = s.offre;
    if (corps.proration_behavior === "always_invoice") {
      if (reglages.carteRefusee && corps.payment_behavior === "error_if_incomplete") return erreur(402, "card_declined", "Your card was declined.");
      const f = o.fractionProrata ?? 0.5;
      const lignes = [
        { offre: ancien, montant: -Math.round(centimes(ancien) * f), proration: true, debut: maintenant(), fin: s.fin },
        { offre: neuf, montant: Math.round(centimes(neuf) * f), proration: true, debut: maintenant(), fin: s.fin },
      ];
      s.offre = neuf; s.metadata = { ...s.metadata, ...corps.metadata };
      const facture = nouvelleFacture(s, "subscription_update", lignes, true);
      await emettreFacture("invoice.paid", facture);
      await emettreAbonnement("customer.subscription.updated", s);
    } else {
      s.offre = neuf; s.metadata = { ...s.metadata, ...corps.metadata };
      await emettreAbonnement("customer.subscription.updated", s);
    }
    return reponse(objetAbonnement(s));
  }

  // ── Commandes de scénario ─────────────────────────────────────────────────────────────────────────────────────────
  const commande = {
    /** Le client paie sa session Checkout. `ordre` : ordre des événements (Stripe ne le garantit pas). */
    async payer(session: string, opt: { ordre?: "abonnement-facture-session" | "facture-session-abonnement" | "session-abonnement-facture" } = {}) {
      const c = sessions.get(session);
      if (!c) throw new Error(`session inconnue : ${session}`);
      if (c.etat !== "ouverte") throw new Error(`session déjà ${c.etat}`);
      c.etat = "payee";
      let client = c.client as string | undefined;
      if (!client) { client = id("cus"); clients.set(client, { id: client, email: c.email }); }
      const cs = (extra: Obj = {}): Obj => ({ id: c.id, object: "checkout.session", mode: c.mode, customer: client, client_reference_id: c.reference, metadata: c.metadata,
        payment_status: "paid", amount_total: centimes(c.offre), ...extra });
      if (c.mode === "payment") {
        const intention = id("pi"), charge = id("ch");
        charges.set(charge, { id: charge, client, montant: centimes(c.offre), rembourse: 0, intention });
        await emettre("checkout.session.completed", cs({ payment_intent: intention, metadata: { ...c.metadata, ...c.metaPaiement } }));
        return { client, charge };
      }
      const debut = maintenant();
      const s = { id: id("sub"), item: id("si"), client, offre: c.offre, statut: "active", finDePeriode: false, debut, fin: debut + MOIS, metadata: c.metaAbonnement };
      abonnements.set(s.id, s);
      const f = nouvelleFacture(s, "subscription_create", [{ offre: c.offre, montant: centimes(c.offre), proration: false, debut, fin: s.fin }], true);
      const etapes: Record<string, (() => Promise<unknown>)[]> = {
        "abonnement-facture-session": [() => emettreAbonnement("customer.subscription.created", s), () => emettreFacture("invoice.paid", f), () => emettre("checkout.session.completed", cs({ subscription: s.id }))],
        "facture-session-abonnement": [() => emettreFacture("invoice.paid", f), () => emettre("checkout.session.completed", cs({ subscription: s.id })), () => emettreAbonnement("customer.subscription.created", s)],
        "session-abonnement-facture": [() => emettre("checkout.session.completed", cs({ subscription: s.id })), () => emettreAbonnement("customer.subscription.created", s), () => emettreFacture("invoice.paid", f)],
      };
      for (const e of etapes[opt.ordre ?? "abonnement-facture-session"]) await e();
      return { client, abonnement: s.id, facture: f.id, charge: f.charge };
    },

    /** Échéance du mois : facture du cycle, payée ou refusée. Refusée : abonnement « past_due », période avancée (comme Stripe). */
    async renouveler(abonnement: string, opt: { paye?: boolean } = {}) {
      const s = abonnements.get(abonnement)!;
      const paye = opt.paye ?? !reglages.carteRefusee;
      const debut = s.fin;
      s.debut = debut; s.fin = debut + MOIS;
      const f = nouvelleFacture(s, "subscription_cycle", [{ offre: s.offre, montant: centimes(s.offre), proration: false, debut, fin: s.fin }], paye);
      if (paye) { s.statut = "active"; await emettreFacture("invoice.paid", f); await emettreAbonnement("customer.subscription.updated", s); }
      else { s.statut = "past_due"; s.factureOuverte = f.id; await emettreFacture("invoice.payment_failed", f); await emettreAbonnement("customer.subscription.updated", s); }
      return { facture: f.id };
    },

    /** Le client a changé de carte : la facture ouverte est payée, l'abonnement redevient actif. */
    async retablir(abonnement: string) {
      const s = abonnements.get(abonnement)!;
      const f = factures.get(s.factureOuverte);
      if (!f) throw new Error("aucune facture ouverte");
      f.paye = true; s.statut = "active"; delete s.factureOuverte;
      charges.set(f.charge, { id: f.charge, client: s.client, montant: f.montant, rembourse: 0, intention: f.intention, facture: f.id });
      await emettreFacture("invoice.paid", f);
      await emettreAbonnement("customer.subscription.updated", s);
    },

    /** Résiliation : à la fin de la période (le forfait court jusqu'au bout) ou tout de suite. */
    async resilier(abonnement: string, opt: { finDePeriode?: boolean } = {}) {
      const s = abonnements.get(abonnement)!;
      if (opt.finDePeriode ?? true) { s.finDePeriode = true; await emettreAbonnement("customer.subscription.updated", s); }
      else { s.statut = "canceled"; await emettreAbonnement("customer.subscription.deleted", s); }
    },
    /** La fin de période arrive pour un abonnement à résilier. */
    async terminer(abonnement: string) {
      const s = abonnements.get(abonnement)!;
      s.statut = "canceled";
      await emettreAbonnement("customer.subscription.deleted", s);
    },
    /** Abandon de Stripe après les tentatives de paiement : abonnement « unpaid ». */
    async impaye(abonnement: string) {
      const s = abonnements.get(abonnement)!;
      s.statut = "unpaid";
      await emettreAbonnement("customer.subscription.updated", s);
    },

    async rembourser(charge: string, centimesRembourses: number) {
      const c = charges.get(charge);
      if (!c) throw new Error(`charge inconnue : ${charge}`);
      c.rembourse = Math.min(c.montant, c.rembourse + centimesRembourses);
      await emettre("charge.refunded", objetCharge(c));
    },

    /** Même événement, même identifiant, signature neuve (Stripe réessaie ainsi). */
    async rejouer(evenement: string) {
      const ev = evenements.find((e) => e.id === evenement);
      if (!ev) throw new Error(`événement inconnu : ${evenement}`);
      return envoyer(ev);
    },
    /** Livraison d'un événement sous une autre horloge ou une autre signature (essais de refus). */
    async livrerBrut(corps: string, entete: string) { return o.livrer(corps, entete); },
  };

  async function commandes(req: Request, action: string): Promise<Response> {
    const a = req.method === "POST" ? await req.json().catch(() => ({})) as Obj : {};
    if (action === "evenements") return reponse({ evenements, livraisons });
    if (action === "refuser-carte") { reglages.carteRefusee = Boolean(a.valeur ?? true); return reponse({ ok: true }); }
    const f = (commande as Record<string, (...x: any[]) => Promise<unknown>>)[action]; // eslint-disable-line @typescript-eslint/no-explicit-any
    if (!f || action === "livrerBrut") return reponse({ erreur: `commande inconnue : ${action}` }, 404);
    try { return reponse({ resultat: await f(...(a.args ?? [])) ?? null }); } catch (e) { return reponse({ erreur: (e as Error).message }, 400); }
  }

  return {
    fetch, ...commande, reglages, evenements, livraisons, requetes, sessions, abonnements, clients, factures, charges,
    dernierEvenement: (type?: string) => [...evenements].reverse().find((e) => !type || e.type === type),
  };
}

// ── Lancement : bun service/scripts/faux-stripe.ts ───────────────────────────────────────────────────────────────────
if (import.meta.main) {
  const args = process.argv.slice(2);
  const option = (nom: string, defaut: string) => { const i = args.indexOf(`--${nom}`); return i >= 0 ? args[i + 1] : defaut; };
  const port = Number(process.env.PORT_FAUX_STRIPE ?? 8792);
  const cible = option("cible", "http://127.0.0.1:8787/v1/stripe/webhook");
  const secret = option("secret", "whsec_faux");
  const faux = creerFauxStripe({
    secret, base: `http://127.0.0.1:${port}`,
    livrer: async (corps, entete) => (await fetch(cible, { method: "POST", body: corps, headers: { "content-type": "application/json", "stripe-signature": entete } })).status,
  });
  Bun.serve({ port, hostname: "127.0.0.1", fetch: (req) => faux.fetch(req) });
  console.log(`faux Stripe sur http://127.0.0.1:${port} (webhooks vers ${cible})`);
}
