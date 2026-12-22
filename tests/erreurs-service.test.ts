// Finitions web : erreurs du service (plafonds, crédits, session…) dites par le studio d'après leur code, sans dollars,
// traduites en anglais ; le service envoie les détails chiffrés ; les clients du studio s'en servent.
import { describe, expect, test } from "bun:test";
import { lireErreurService, texteErreurService } from "../src/i18n/erreurs-service";
import { traduireMessage } from "../src/i18n/moteur";
import { echec } from "../service/src/claude";

const FRANCAIS = /[éèêàçù]|\b(le|la|les|des|du|une?|est|pas|crédits?|réessaie)\b/i;

describe("erreurs du service, textes du studio", () => {
  const cas: [string, Record<string, unknown>, RegExp][] = [
    ["credits", { credits: 3, solde: 1 }, /^Not enough credits: 3 needed, 1 left\.$/],
    ["credits", { credits: 1, solde: 0 }, /^Not enough credits: 1 needed, 0 left\.$/],
    ["plafond-jour", {}, /daily spending cap.*No credits were charged/],
    ["plafond-organisation", {}, /monthly Claude spending cap.*No credits were charged/],
    ["plafond-gemini", {}, /monthly Gemini cap/],
    ["plafond-replicate", {}, /monthly Replicate cap/],
    ["plafond-voix", {}, /monthly ElevenLabs cap/],
    ["session", {}, /Session expired/],
    ["expire", {}, /after the request expired/],
    ["en-cours", {}, /already in progress/],
    ["anthropic", { solde: 7 }, /^Claude didn't answer\. Credits refunded \(balance: 7\)\.$/],
    ["elevenlabs", { solde: 10 }, /^ElevenLabs didn't answer\. Credits refunded \(balance: 10\)\.$/],
    ["anthropic", { solde: 3, raison: "réponse coupée au plafond de 4000 jetons de sortie" }, /^Claude didn't answer \(.*\)\. Credits refunded \(balance: 3\)\.$/],
    ["forfait", { min: 60, max: 90, forfait: "Gratuit", dureeMax: 30 }, /^A 60 to 90 s film was requested: the Gratuit plan stops at 30 s\./],
  ];
  for (const [code, details, anglais] of cas) {
    test(`${code} : texte du studio sans dollar, traduit en anglais`, () => {
      const fr = texteErreurService({ code, message: "message du service (20 $)", details }, 400);
      expect(fr).not.toContain("$");
      expect(fr).not.toBe("message du service (20 $)");
      const en = traduireMessage(fr, "en");
      expect(en).toMatch(anglais);
      expect(FRANCAIS.test(en.replace(/"[^"]*"/g, ""))).toBe(false);
    });
  }

  test("code inconnu ou détails absents : le message du service", () => {
    expect(texteErreurService({ code: "requete", message: "JSON illisible" }, 400)).toBe("JSON illisible");
    expect(texteErreurService({ code: "credits", message: "Crédits insuffisants : 2 nécessaires, 0 restants." }, 402)).toBe("Crédits insuffisants : 2 nécessaires, 0 restants.");
    expect(texteErreurService(null, 502)).toBe("service : erreur 502");
  });

  test("lecture du corps : code, message, détails", () => {
    expect(lireErreurService({ erreur: { code: "credits", message: "m", details: { credits: 2, solde: 0 } } })).toEqual({ code: "credits", message: "m", details: { credits: 2, solde: 0 } });
    expect(lireErreurService({ erreur: "texte" })).toBeNull();
    expect(lireErreurService(null)).toBeNull();
  });

  test("le service envoie les détails chiffrés avec le code", async () => {
    const r = echec(402, "credits", "Crédits insuffisants : 2 nécessaires, 0 restants.", { credits: 2, solde: 0 });
    expect(r.status).toBe(402);
    expect(await r.json()).toEqual({ erreur: { code: "credits", message: "Crédits insuffisants : 2 nécessaires, 0 restants.", details: { credits: 2, solde: 0 } } });
    expect(await echec(400, "requete", "x").json()).toEqual({ erreur: { code: "requete", message: "x" } });
  });
});

describe("messages des voix et des médias du studio web, traduits", () => {
  test("chacun a sa règle anglaise", () => {
    for (const m of [
      "Les voix ElevenLabs demandent un service hébergé par toi : règle-le dans Réglages › Service.",
      "Cette voix gratuite demande un service hébergé par toi : règle-le dans Réglages › Service.",
      "Les images, plans et musiques générés demandent un service hébergé par toi : règle-le dans Réglages › Service.",
      "Les voix du Mac sont dans l'app de bureau seulement : choisis une voix ElevenLabs ou la voix gratuite.",
      "La voix gratuite n'est pas encore choisie (Piper ou MeloTTS, à l'écoute). En attendant : laisse le film sans voix off, ou branche un service pour les voix ElevenLabs.",
      "pas de voix gratuite en « de » : choisis une voix ElevenLabs pour cette langue",
      "synthèse refusée (500)", "transcription refusée (503)", "pas de storyboard dans ce projet", "voix off désactivée : choisis une voix d'abord",
      "génère d'abord les voix : elles fixent la durée des scènes", "candidat introuvable dans le projet : images/x.png",
      "plafond de 0.25 USD par film atteint pour « musique » (déjà 0.24, appel de 0.04)",
      "Synthèse annulée.",
      "aucune transcription possible (whisper small (WebGPU, dans le navigateur) : whisper dans le navigateur impossible (no available backend found) ; service : transcription refusée (503))",
    ]) {
      const en = traduireMessage(m, "en");
      expect(en, m).not.toBe(m);
      expect(FRANCAIS.test(en.replace(/"[^"]*"/g, "")), en).toBe(false);
      expect(en, en).not.toMatch(/\$|USD|EUR/);
    }
  });
});

describe("clients du partage et du forfait : texte écrit d'après le code (retour du checker)", () => {
  const credits = () => new Response(JSON.stringify({ erreur: { code: "credits", message: "Crédits insuffisants (20 $)", details: { credits: 2, solde: 0 } } }), { status: 402 });
  test("partage : message du studio, sans dollars", async () => {
    const { clientPartage } = await import("../src/partage/client");
    const c = clientPartage("http://s", "j", (async () => credits()) as unknown as typeof fetch);
    const e = await c.envoyer(new Uint8Array([1]), { type: "rendu" }).catch((x) => x);
    expect(e.message).toBe("partage (402) : Crédits insuffisants : 2 nécessaires, 0 restant.");
  });
  test("forfait : session expirée dite par le studio", async () => {
    const { lireForfaitDuService } = await import("../src/forfait/client");
    const { neuveCleAppareil } = await import("../src/forfait/appareil");
    const r = () => new Response(JSON.stringify({ erreur: { code: "session", message: "brut" } }), { status: 401 });
    const e = await lireForfaitDuService("http://s", "j", await neuveCleAppareil(), (async () => r()) as unknown as typeof fetch).catch((x) => x);
    expect(e.message).toBe("forfait illisible auprès du service (401) : Session expirée ou absente : reconnecte-toi par le lien reçu par mail.");
  });
});
