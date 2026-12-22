// Stripe dans le Worker (lots 1.1 et 1.2) : grille unique, garde du mode, signature des webhooks, idempotence, et les
// cas de paiement joués de bout en bout contre le faux Stripe (service/scripts/faux-stripe.ts) sur un D1 simulé :
// abonnement, changement de forfait (montée, descente), résiliation, échec de paiement, recharge, remboursement.
// À chaque étape, le solde doit être celui attendu ET la somme du grand livre.
import { describe, expect, test } from "bun:test";
import { banc, SECRET, STRIPE } from "./aides/stripe-simule";
import { configStripe, corpsFormulaire, signerWebhook, verifierSignature } from "../service/src/stripe-api";
import { FORFAITS, placePartages, placeSauvegarde } from "../service/src/config";
import { FORFAITS_GRILLE, FORFAITS_PAYANTS, grillePublique, GRACE_JOURS, RECHARGE } from "../src/forfait/grille";
import { forfaitDuCompte } from "../service/src/forfaits";
import { decoder, PRIX_FAUX } from "../service/scripts/faux-stripe";

const JOUR = 86_400_000;
const dans = (jours: number) => new Date(Date.now() + jours * JOUR);

describe("grille (lot 1.1) : une seule source", () => {
  test("la proposition chiffrée du plan, marquée provisoire, lue par le Worker", () => {
    const g = grillePublique();
    expect(g.provisoire).toBe(true);
    expect(g.horsTaxes).toBe(true);
    expect(g.forfaits.map((f) => [f.id, f.prixMoisEuros, f.creditsMois])).toEqual([["decouverte", 0, 0], ["perso", 12, 30], ["solo", 19, 100], ["pro", 49, 300], ["studio", 129, 900]]);
    expect(g.recharge).toMatchObject({ prixEuros: 12, credits: 50, validiteMois: 12 });
    expect(FORFAITS_PAYANTS).toEqual(["perso", "solo", "pro", "studio"]);
    // Le Worker ne recopie rien : ce sont les mêmes objets.
    expect(FORFAITS).toBe(FORFAITS_GRILLE);
  });
  test("places par forfait croissantes ; les variables d'essai les remplacent", () => {
    const ordre = ["decouverte", "perso", "solo", "pro", "studio"];
    const sauve = ordre.map((f) => placeSauvegarde({} as never, f));
    const partage = ordre.map((f) => placePartages({} as never, f));
    expect([...sauve].sort((a, b) => a - b)).toEqual(sauve);
    expect([...partage].sort((a, b) => a - b)).toEqual(partage);
    expect(placeSauvegarde({} as never, "decouverte")).toBe(1000 * 1024 * 1024);
    expect(placeSauvegarde({ PLACE_MAX_COMPTE_MO: "5" } as never, "studio")).toBe(5 * 1024 * 1024);
    expect(placeSauvegarde({} as never, "inconnu")).toBe(placeSauvegarde({} as never, "decouverte"));
  });
  test("GET /v1/grille : publique, avec l'état du paiement", async () => {
    const s = await banc();
    const r = await s.appeler("/v1/grille");
    expect(r.status).toBe(200);
    expect(r.headers.get("access-control-allow-origin")).toBe("*");
    const j = await r.json() as ReturnType<typeof grillePublique> & { paiement: { actif: boolean; mode: string } };
    expect(j.provisoire).toBe(true);
    expect(j.paiement).toEqual({ actif: true, mode: "test" });
    const sans = await banc({ env: { STRIPE_SECRET_KEY: undefined } });
    expect(((await (await sans.appeler("/v1/grille")).json()) as { paiement: Obj }).paiement).toMatchObject({ actif: false, raison: "non-configure" });
  });
});
type Obj = Record<string, unknown>;

describe("mode : test seulement tant que le drapeau n'est pas posé", () => {
  test("clé de production refusée sans STRIPE_MODE_REEL, admise avec", () => {
    expect(configStripe({ STRIPE_SECRET_KEY: "sk_live_x" } as never)).toMatchObject({ ok: false, code: "mode-reel-refuse" });
    expect(configStripe({ STRIPE_SECRET_KEY: "rk_live_x", STRIPE_MODE_REEL: "non" } as never)).toMatchObject({ ok: false, code: "mode-reel-refuse" });
    expect(configStripe({ STRIPE_SECRET_KEY: "sk_live_x", STRIPE_MODE_REEL: "oui" } as never)).toMatchObject({ ok: true, mode: "reel", base: "https://api.stripe.com" });
    expect(configStripe({ STRIPE_SECRET_KEY: "sk_test_x" } as never)).toMatchObject({ ok: true, mode: "test" });
    expect(configStripe({} as never)).toMatchObject({ ok: false, code: "non-configure" });
  });
  test("une clé de forme inconnue ou STRIPE_URL hors local sont refusées", () => {
    expect(configStripe({ STRIPE_SECRET_KEY: "abc" } as never)).toMatchObject({ ok: false, code: "configuration" });
    expect(configStripe({ STRIPE_SECRET_KEY: "abc", STRIPE_URL: "http://x", ENV: "local" } as never)).toMatchObject({ ok: true, mode: "test" });
    expect(configStripe({ STRIPE_SECRET_KEY: "sk_test_x", STRIPE_URL: "http://x" } as never)).toMatchObject({ ok: false, code: "configuration" });
  });
  test("clé de production sans drapeau : aucune route de paiement ne répond, webhook compris ; rien n'est crédité", async () => {
    const s = await banc({ env: { STRIPE_SECRET_KEY: "sk_live_x", STRIPE_URL: undefined } });
    const c = await s.connecter("reel@exemple.fr");
    const r = await s.post("/v1/stripe/checkout", { offre: "solo" }, c.session);
    expect(r.status).toBe(503);
    expect(((await r.json()) as { erreur: { code: string } }).erreur.code).toBe("mode-reel-refuse");
    const corps = JSON.stringify({ id: "evt_1", type: "invoice.paid", livemode: true, data: { object: {} } });
    const w = await s.appeler("/v1/stripe/webhook", { method: "POST", body: corps, headers: { "stripe-signature": await signerWebhook(corps, SECRET) } });
    expect(w.status).toBe(503);
    expect(((await (await s.appeler("/v1/grille")).json()) as { paiement: Obj }).paiement).toMatchObject({ actif: false, raison: "mode-reel-refuse" });
  });
  test("événement de production refusé en mode test, même bien signé", async () => {
    const s = await banc();
    const corps = JSON.stringify({ id: "evt_prod", type: "invoice.paid", livemode: true, data: { object: {} } });
    const w = await s.appeler("/v1/stripe/webhook", { method: "POST", body: corps, headers: { "stripe-signature": await signerWebhook(corps, SECRET) } });
    expect(w.status).toBe(400);
    expect(((await w.json()) as { erreur: { code: string } }).erreur.code).toBe("mode-reel-refuse");
  });
});

describe("signature des webhooks", () => {
  const corps = '{"id":"evt_1"}';
  test("valide dans la tolérance ; corps changé, mauvais secret, trop ancien ou futur, absent, illisible : refusés", async () => {
    const t = 1_800_000_000;
    const bon = await signerWebhook(corps, SECRET, t);
    const v = (c: string, e: string | null, now = t * 1000) => verifierSignature(c, e, SECRET, 300, now);
    expect(await v(corps, bon)).toBe("ok");
    expect(await v(corps + " ", bon)).toBe("fausse");
    expect(await verifierSignature(corps, bon, "whsec_autre", 300, t * 1000)).toBe("fausse");
    expect(await v(corps, bon, (t + 301) * 1000)).toBe("trop-ancienne");
    expect(await v(corps, bon, (t - 301) * 1000)).toBe("trop-ancienne");
    expect(await v(corps, bon, (t + 299) * 1000)).toBe("ok");
    expect(await v(corps, null)).toBe("absente");
    expect(await v(corps, "n'importe quoi")).toBe("illisible");
    expect(await v(corps, `t=${t}`)).toBe("illisible");
    expect(await v(corps, `t=${t},v1=zz`)).toBe("fausse");
    // Plusieurs signatures (rotation du secret) : une bonne suffit.
    expect(await v(corps, `${bon},v1=${"0".repeat(64)}`)).toBe("ok");
    expect(await v(corps, `t=${t},v1=${"0".repeat(64)},${bon.split(",")[1]}`)).toBe("ok");
  });
  test("webhook : signature fausse ou absente = 400, rien d'écrit ; secret absent = 503", async () => {
    const s = await banc();
    const corps = JSON.stringify({ id: "evt_x", type: "invoice.paid", data: { object: {} } });
    expect((await s.appeler("/v1/stripe/webhook", { method: "POST", body: corps })).status).toBe(400);
    expect((await s.appeler("/v1/stripe/webhook", { method: "POST", body: corps, headers: { "stripe-signature": await signerWebhook(corps, "whsec_autre") } })).status).toBe(400);
    expect((await s.appeler("/v1/stripe/webhook", { method: "POST", body: corps, headers: { "stripe-signature": await signerWebhook(corps, SECRET, Math.floor(Date.now() / 1000) - 3600) } })).status).toBe(400);
    expect((s.db.sqlite.query("SELECT COUNT(*) AS n FROM stripe_evenements").get() as { n: number }).n).toBe(0);
    const sans = await banc({ env: { STRIPE_WEBHOOK_SECRET: undefined } });
    expect((await sans.appeler("/v1/stripe/webhook", { method: "POST", body: corps })).status).toBe(503);
    expect((await s.appeler("/v1/stripe/webhook", { method: "GET" })).status).toBe(405);
  });
  test("formulaire encodé comme Stripe et relu à l'identique", () => {
    const p = { mode: "subscription", line_items: [{ price: "price_1", quantity: 1 }], managed_payments: { enabled: true }, metadata: { compte: "a b&c" }, absent: undefined };
    expect(corpsFormulaire(p)).toBe("mode=subscription&line_items%5B0%5D%5Bprice%5D=price_1&line_items%5B0%5D%5Bquantity%5D=1&managed_payments%5Benabled%5D=true&metadata%5Bcompte%5D=a%20b%26c");
    expect(decoder(corpsFormulaire(p))).toEqual({ mode: "subscription", line_items: [{ price: "price_1", quantity: "1" }], managed_payments: { enabled: "true" }, metadata: { compte: "a b&c" } });
  });
});

describe("Checkout et portail", () => {
  test("abonnement : session avec Managed Payments, métadonnées du compte, retour ; refus d'une offre inconnue ou sans prix", async () => {
    const s = await banc();
    const c = await s.connecter("ch@exemple.fr");
    const r = await s.post("/v1/stripe/checkout", { offre: "solo", langue: "en" }, c.session);
    expect(r.status).toBe(200);
    const q = s.faux.requetes.find((x) => x.chemin === "/v1/checkout/sessions")!.corps;
    expect(q).toMatchObject({
      mode: "subscription", managed_payments: { enabled: "true" }, client_reference_id: c.compte, customer_email: "ch@exemple.fr", locale: "en",
      line_items: [{ price: PRIX_FAUX.solo, quantity: "1" }], metadata: { compte: c.compte, offre: "solo" }, subscription_data: { metadata: { compte: c.compte, offre: "solo" } },
      success_url: "http://studio.local/?paiement=ok", cancel_url: "http://studio.local/?paiement=annule",
    });
    expect((await s.post("/v1/stripe/checkout", { offre: "decouverte" }, c.session)).status).toBe(400);
    expect((await s.post("/v1/stripe/checkout", { offre: "gratuit" }, c.session)).status).toBe(400);
    expect((await s.post("/v1/stripe/checkout", { offre: "solo" })).status).toBe(401);
    const sansPrix = await banc({ env: { STRIPE_PRIX_PRO: undefined } });
    const c2 = await sansPrix.connecter("sp@exemple.fr");
    expect((await sansPrix.post("/v1/stripe/checkout", { offre: "pro" }, c2.session)).status).toBe(503);
    const sansRetour = await banc({ env: { URL_RETOUR_PAIEMENT: undefined } });
    expect((await sansRetour.post("/v1/stripe/checkout", { offre: "solo" }, (await sansRetour.connecter("sr@exemple.fr")).session)).status).toBe(503);
  });
  test("recharge : mode paiement, création du client ; déjà abonné : un second abonnement est refusé, la recharge reste permise", async () => {
    const s = await banc();
    const c = await s.connecter("rc@exemple.fr");
    await s.post("/v1/stripe/checkout", { offre: "recharge" }, c.session);
    expect(s.faux.requetes.at(-1)!.corps).toMatchObject({ mode: "payment", customer_creation: "always", payment_intent_data: { metadata: { compte: c.compte, offre: "recharge" } } });
    await s.acheter(c, "solo");
    expect((await s.post("/v1/stripe/checkout", { offre: "pro" }, c.session)).status).toBe(409);
    expect((await s.post("/v1/stripe/checkout", { offre: "recharge" }, c.session)).status).toBe(200);
    expect(s.faux.requetes.at(-1)!.corps.customer).toMatch(/^cus_faux_/); // client déjà connu : réutilisé
  });
  test("portail : refusé avant tout achat, puis adresse du portail du client", async () => {
    const s = await banc();
    const c = await s.connecter("po@exemple.fr");
    expect((await s.post("/v1/stripe/portail", {}, c.session)).status).toBe(409);
    expect(((await (await s.lire("/v1/stripe/etat", c.session)).json()) as Obj)).toMatchObject({ abonne: false, portail: false, forfait: "decouverte", mode: "test" });
    await s.acheter(c, "solo");
    const r = await s.post("/v1/stripe/portail", { langue: "fr" }, c.session);
    expect(r.status).toBe(200);
    expect(((await r.json()) as { url: string }).url).toMatch(/\/portail\/cus_faux_/);
    expect(s.faux.requetes.at(-1)!.corps).toMatchObject({ return_url: "http://studio.local/?paiement=portail" });
    expect(((await (await s.lire("/v1/stripe/etat", c.session)).json()) as Obj)).toMatchObject({ abonne: true, portail: true, forfait: "solo" });
  });
});

for (const forme of ["basil", "ancienne"] as const) {
  describe(`les 6 cas, de bout en bout contre le faux Stripe (formes ${forme})`, () => {
    test("1. abonnement : crédits du forfait une fois, forfait posé jusqu'à la fin de période + grâce, quel que soit l'ordre des événements", async () => {
      for (const ordre of ["abonnement-facture-session", "facture-session-abonnement", "session-abonnement-facture"] as const) {
        const s = await banc({ forme });
        const c = await s.connecter(`ab-${ordre}@exemple.fr`);
        const r = await s.acheter(c, "solo", { ordre });
        expect(await s.coherent(c.compte)).toBe(100);
        const b = s.brut(c.compte);
        expect(b).toMatchObject({ forfait: "solo", source: "stripe", reference: r.abonnement });
        expect(Date.parse(b.jusqua!) - Date.now()).toBeGreaterThan((30 + GRACE_JOURS) * JOUR - 60_000);
        expect(Date.parse(b.jusqua!) - Date.now()).toBeLessThan((30 + GRACE_JOURS) * JOUR + 60_000);
        expect(s.faux.livraisons.every((l) => l.statut === 200)).toBe(true);
        expect((await forfaitDuCompte(s.db, c.compte)).forfait).toBe("solo");
        expect(((await (await s.lire("/v1/compte", c.session)).json()) as { solde: number; forfait: string })).toMatchObject({ solde: 100, forfait: "solo" });
        // L'historique n'a qu'une pose par changement, pas une par événement.
        expect((s.db.sqlite.query("SELECT COUNT(*) AS n FROM historique_forfaits WHERE compte = ?1").get(c.compte) as { n: number }).n).toBeLessThanOrEqual(2);
      }
    });

    test("2. montée (complément de crédits, forfait tout de suite) puis descente (forfait gardé jusqu'à l'échéance)", async () => {
      const s = await banc({ forme });
      const c = await s.connecter("chg@exemple.fr");
      const r = await s.acheter(c, "solo");
      expect(await s.coherent(c.compte)).toBe(100);
      // Montée Solo → Pro par la route du service : prorata payé, 300 − 100 crédits en plus, Pro tout de suite.
      const m = await s.post("/v1/stripe/changer", { forfait: "pro" }, c.session);
      expect(m.status).toBe(200);
      expect(await m.json()).toMatchObject({ sens: "montee", priseEffet: "immediate" });
      expect(s.faux.requetes.at(-1)!.corps).toMatchObject({ proration_behavior: "always_invoice", payment_behavior: "error_if_incomplete", items: [{ price: PRIX_FAUX.pro }] });
      expect(await s.coherent(c.compte)).toBe(300);
      expect(s.brut(c.compte)).toMatchObject({ forfait: "pro", reference: r.abonnement });
      // Même événement rejoué : rien de plus.
      for (const e of s.faux.evenements) await s.faux.rejouer(e.id);
      expect(await s.coherent(c.compte)).toBe(300);
      // Descente Pro → Solo : aucun prorata, aucun crédit, le forfait payé (Pro) reste jusqu'à l'échéance.
      const jusquaAvant = s.brut(c.compte).jusqua;
      const d = await s.post("/v1/stripe/changer", { forfait: "solo" }, c.session);
      expect(await d.json()).toMatchObject({ sens: "descente", priseEffet: "echeance" });
      expect(s.faux.requetes.at(-1)!.corps).toMatchObject({ proration_behavior: "none" });
      expect(s.brut(c.compte)).toMatchObject({ forfait: "pro", jusqua: jusquaAvant });
      expect(await s.coherent(c.compte)).toBe(300);
      // L'échéance suivante est facturée au tarif Solo : forfait Solo et 100 crédits.
      await s.faux.renouveler(r.abonnement!);
      expect(await s.coherent(c.compte)).toBe(400);
      expect(s.brut(c.compte)).toMatchObject({ forfait: "solo" });
      expect(Date.parse(s.brut(c.compte).jusqua!)).toBeGreaterThan(Date.parse(jusquaAvant!));
      // Changer vers le forfait courant ou sans abonnement : refusé.
      expect((await s.post("/v1/stripe/changer", { forfait: "solo" }, c.session)).status).toBe(409);
      const autre = await s.connecter("sans@exemple.fr");
      expect((await s.post("/v1/stripe/changer", { forfait: "pro" }, autre.session)).status).toBe(409);
    });

    test("2 bis. montée refusée par la carte : rien ne change", async () => {
      const s = await banc({ forme });
      const c = await s.connecter("carte@exemple.fr");
      await s.acheter(c, "solo");
      s.faux.reglages.carteRefusee = true;
      const m = await s.post("/v1/stripe/changer", { forfait: "studio" }, c.session);
      expect(m.status).toBe(400);
      expect(await s.coherent(c.compte)).toBe(100);
      expect(s.brut(c.compte).forfait).toBe("solo");
    });

    test("3. résiliation : à la fin de période le forfait court jusqu'au bout puis retombe ; immédiate : tout de suite ; les crédits restent", async () => {
      const s = await banc({ forme });
      const c = await s.connecter("res@exemple.fr");
      const r = await s.acheter(c, "pro");
      const jusqua = s.brut(c.compte).jusqua;
      await s.faux.resilier(r.abonnement!); // fin de période
      expect(s.brut(c.compte)).toMatchObject({ forfait: "pro", jusqua });
      expect((await forfaitDuCompte(s.db, c.compte)).forfait).toBe("pro");
      await s.faux.terminer(r.abonnement!); // la période est finie
      expect(s.brut(c.compte)).toMatchObject({ forfait: "decouverte", jusqua: null });
      expect((await forfaitDuCompte(s.db, c.compte)).forfait).toBe("decouverte");
      expect(await s.coherent(c.compte)).toBe(300); // crédits versés gardés
      // Résiliation immédiate d'un autre compte.
      const c2 = await s.connecter("res2@exemple.fr");
      const r2 = await s.acheter(c2, "solo");
      await s.faux.resilier(r2.abonnement!, { finDePeriode: false });
      expect(s.brut(c2.compte).forfait).toBe("decouverte");
      expect(await s.coherent(c2.compte)).toBe(100);
      // La fin d'un ancien abonnement ne coupe pas le nouveau.
      const r3 = await s.acheter(c, "solo");
      expect(s.brut(c.compte)).toMatchObject({ forfait: "solo", reference: r3.abonnement });
      await s.faux.terminer(r.abonnement!);
      expect(s.brut(c.compte)).toMatchObject({ forfait: "solo", reference: r3.abonnement });
      expect(await s.coherent(c.compte)).toBe(400);
    });

    test("4. échec de paiement : aucun crédit du mois, forfait suspendu après la grâce ; rétabli par une carte neuve : crédits et prolongation", async () => {
      const s = await banc({ forme });
      const c = await s.connecter("echec@exemple.fr");
      const r = await s.acheter(c, "solo");
      const jusqua = s.brut(c.compte).jusqua!;
      await s.faux.renouveler(r.abonnement!, { paye: false });
      expect(await s.coherent(c.compte)).toBe(100); // pas de crédits du mois
      expect(s.brut(c.compte)).toMatchObject({ forfait: "solo", jusqua }); // jamais de mois gratuit : pas de prolongation
      // Pendant la grâce, le forfait vaut encore ; la grâce passée, retour au gratuit sans autre événement.
      expect((await forfaitDuCompte(s.db, c.compte, new Date(Date.parse(jusqua) - JOUR))).forfait).toBe("solo");
      expect((await forfaitDuCompte(s.db, c.compte, new Date(Date.parse(jusqua) + JOUR))).forfait).toBe("decouverte");
      // Stripe renonce : « unpaid » coupe tout de suite.
      await s.faux.impaye(r.abonnement!);
      expect(s.brut(c.compte).forfait).toBe("decouverte");
      expect(await s.coherent(c.compte)).toBe(100);
      // Autre compte : la carte est remplacée avant la fin de la grâce.
      const c2 = await s.connecter("echec2@exemple.fr");
      const r2 = await s.acheter(c2, "solo");
      await s.faux.renouveler(r2.abonnement!, { paye: false });
      expect(await s.coherent(c2.compte)).toBe(100);
      await s.faux.retablir(r2.abonnement!);
      expect(await s.coherent(c2.compte)).toBe(200);
      expect(Date.parse(s.brut(c2.compte).jusqua!)).toBeGreaterThan(Date.now() + (55 + GRACE_JOURS - 1) * JOUR); // deux périodes + grâce
      expect((await forfaitDuCompte(s.db, c2.compte)).forfait).toBe("solo");
    });

    test("5. recharge : 50 crédits une fois par paiement, forfait inchangé", async () => {
      const s = await banc({ forme });
      const c = await s.connecter("rech@exemple.fr");
      await s.acheter(c, "recharge");
      expect(await s.coherent(c.compte)).toBe(RECHARGE.credits);
      expect(s.brut(c.compte).forfait).toBe("decouverte");
      for (const e of s.faux.evenements) await s.faux.rejouer(e.id);
      expect(await s.coherent(c.compte)).toBe(50);
      await s.acheter(c, "recharge");
      expect(await s.coherent(c.compte)).toBe(100);
      expect(s.faux.livraisons.every((l) => l.statut === 200)).toBe(true);
    });

    test("6. remboursement : crédits repris au prorata, jamais sous zéro, une seule fois par montant", async () => {
      const s = await banc({ forme });
      // Recharge remboursée en deux temps : 12 € payés, 6 € puis 12 € remboursés.
      const c = await s.connecter("remb@exemple.fr");
      const r = await s.acheter(c, "recharge");
      await s.faux.rembourser(r.charge!, 600);
      expect(await s.coherent(c.compte)).toBe(25);
      await s.faux.rejouer(s.faux.dernierEvenement("charge.refunded")!.id);
      expect(await s.coherent(c.compte)).toBe(25);
      await s.faux.rembourser(r.charge!, 600);
      expect(await s.coherent(c.compte)).toBe(0);
      expect(s.faux.livraisons.every((l) => l.statut === 200)).toBe(true);
      // Crédits déjà dépensés : la reprise s'arrête au solde.
      const c2 = await s.connecter("remb2@exemple.fr");
      const r2 = await s.acheter(c2, "recharge");
      s.db.sqlite.run("UPDATE comptes SET solde = 20 WHERE id = ?", [c2.compte]);
      s.db.sqlite.run("INSERT INTO mouvements (compte, cle, type, credits, motif, date) VALUES (?, 'dep', 'reserve', -30, 'dépensés', 'x')", [c2.compte]);
      await s.faux.rembourser(r2.charge!, 1200);
      expect(await s.coherent(c2.compte)).toBe(0);
      expect(s.db.sqlite.query("SELECT credits FROM mouvements WHERE compte = ?1 AND type = 'retrait'").all(c2.compte)).toEqual([{ credits: -20 }]);
      // Abonnement remboursé : les 100 crédits du mois sont repris, le forfait n'est pas touché (à Alexis de résilier).
      const c3 = await s.connecter("remb3@exemple.fr");
      const r3 = await s.acheter(c3, "solo");
      await s.faux.rembourser(r3.charge!, 1900);
      expect(await s.coherent(c3.compte)).toBe(0);
      expect(s.brut(c3.compte).forfait).toBe("solo");
      // Un remboursement qui ne correspond à aucun crédit (autre charge) est ignoré sans erreur.
      await s.faux.livrerBrut(...(await (async () => { const corps = JSON.stringify({ id: "evt_inconnu", type: "charge.refunded", livemode: false, data: { object: { id: "ch_x", amount: 100, amount_refunded: 100, customer: "cus_x", payment_intent: "pi_x" } } }); return [corps, await signerWebhook(corps, SECRET)] as [string, string]; })()));
      expect(await s.coherent(c3.compte)).toBe(0);
    });
  });
}

describe("idempotence et reprise", () => {
  test("un événement rejoué n'est traité qu'une fois ; deux livraisons simultanées ne créditent qu'une fois", async () => {
    const s = await banc();
    const c = await s.connecter("idem@exemple.fr");
    await s.acheter(c, "solo");
    const ev = s.faux.dernierEvenement("invoice.paid")!;
    const corps = JSON.stringify(ev);
    const livrer = async () => (await s.appeler("/v1/stripe/webhook", { method: "POST", body: corps, headers: { "stripe-signature": await signerWebhook(corps, SECRET) } }));
    const r = await livrer();
    expect(await r.json()).toMatchObject({ recu: true, deja: true });
    await Promise.all([livrer(), livrer(), livrer()]);
    expect(await s.coherent(c.compte)).toBe(100);
    expect((s.db.sqlite.query("SELECT COUNT(*) AS n FROM mouvements WHERE compte = ?1 AND type = 'ajout'").get(c.compte) as { n: number }).n).toBe(1);
  });
  test("même facture sous un autre événement : la clé de la facture protège du double crédit", async () => {
    const s = await banc();
    const c = await s.connecter("cle@exemple.fr");
    await s.acheter(c, "solo");
    const ev = { ...s.faux.dernierEvenement("invoice.paid")!, id: "evt_autre_identifiant" };
    const corps = JSON.stringify(ev);
    const r = await s.appeler("/v1/stripe/webhook", { method: "POST", body: corps, headers: { "stripe-signature": await signerWebhook(corps, SECRET) } });
    expect(r.status).toBe(200);
    expect(await s.coherent(c.compte)).toBe(100);
  });
  test("compte pas encore connu : 500 sans trace (Stripe réessaie), puis traité une fois le compte relié", async () => {
    const s = await banc();
    const c = await s.connecter("tard@exemple.fr");
    const r = await s.acheter(c, "solo", { ordre: "session-abonnement-facture" });
    // Rejeu d'une facture d'un client que personne n'a relié : refusé, aucune ligne d'événement gardée.
    const ev = JSON.parse(JSON.stringify(s.faux.dernierEvenement("invoice.paid")!));
    ev.id = "evt_orphelin";
    const f = ev.data.object;
    f.id = "in_orphelin"; f.customer = "cus_inconnu";
    (f.parent?.subscription_details ?? f.subscription_details).metadata = {};
    const corps = JSON.stringify(ev);
    const w = await s.appeler("/v1/stripe/webhook", { method: "POST", body: corps, headers: { "stripe-signature": await signerWebhook(corps, SECRET) } });
    expect(w.status).toBe(500);
    expect(s.db.sqlite.query("SELECT 1 FROM stripe_evenements WHERE id = 'evt_orphelin'").get()).toBeNull();
    expect(await s.coherent(c.compte)).toBe(100);
    expect(r.abonnement).toBeTruthy();
    // Un événement resté « en cours » trop longtemps (Worker mort) est repris ; récent, il fait attendre Stripe (409).
    s.db.sqlite.run("INSERT INTO stripe_evenements (id, type, etat, recu) VALUES ('evt_bloque', 'invoice.paid', 'en_cours', ?)", [new Date().toISOString()]);
    const bloque = JSON.stringify({ id: "evt_bloque", type: "ping", livemode: false, data: { object: {} } });
    const sig = async () => ({ "stripe-signature": await signerWebhook(bloque, SECRET) });
    expect((await s.appeler("/v1/stripe/webhook", { method: "POST", body: bloque, headers: await sig() })).status).toBe(409);
    s.db.sqlite.run("UPDATE stripe_evenements SET recu = ? WHERE id = 'evt_bloque'", [new Date(Date.now() - 10 * 60_000).toISOString()]);
    expect((await s.appeler("/v1/stripe/webhook", { method: "POST", body: bloque, headers: await sig() })).status).toBe(200);
  });
  test("événements d'un type inconnu : acceptés, sans effet", async () => {
    const s = await banc();
    const corps = JSON.stringify({ id: "evt_inconnu_type", type: "customer.created", livemode: false, data: { object: {} } });
    const r = await s.appeler("/v1/stripe/webhook", { method: "POST", body: corps, headers: { "stripe-signature": await signerWebhook(corps, SECRET) } });
    expect(await r.json()).toMatchObject({ recu: true, ignore: true });
  });
  test("migration 0008 : le grand livre accepte « retrait » et garde ses anciennes lignes", async () => {
    const s = await banc();
    const c = await s.connecter("mig@exemple.fr");
    s.db.sqlite.run("INSERT INTO mouvements (compte, cle, type, credits, motif, date) VALUES (?, 'k', 'retrait', -1, '', 'x')", [c.compte]);
    expect(() => s.db.sqlite.run("INSERT INTO mouvements (compte, cle, type, credits, motif, date) VALUES (?, 'k2', 'autre', -1, '', 'x')", [c.compte])).toThrow();
  });
  test("STRIPE_URL du faux : l'adresse de Stripe n'est jamais jointe sans clé", () => {
    expect(STRIPE).toContain("faux-stripe");
  });
});
