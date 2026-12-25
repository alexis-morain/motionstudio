// Page des réglages de l'app de bureau (lot F3), chargée dans Chrome avec un faux pont `msApp` (Electron n'est pas lancé) :
// ordre et libellés des modes, abonnement ChatGPT (connexion, compte, lien d'usage, modèles), clé API par fournisseur
// (une clé par fournisseur, adresse d'un serveur local), test de connexion. Captures dans MS_CAPTURES=<dossier>.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test";
setDefaultTimeout(60_000);
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium, type Browser, type Page } from "playwright";
import { CATALOGUE, variablesCle } from "../src/claude/fournisseurs";

const page = (nom: string) => `file://${join(import.meta.dir, "..", "app", "pages", nom)}`;
let navigateur: Browser;
beforeAll(async () => { navigateur = await chromium.launch({ channel: "chrome" }); }, 60_000);
afterAll(async () => { await Promise.race([navigateur?.close(), Bun.sleep(10_000)]); });

// Le même catalogue que celui que le processus principal envoie (app/principal/main.ts › reglages:lire).
const catalogue = CATALOGUE.map((f) => ({ id: f.id, nom: f.nom, local: f.local, adresseLibre: f.local || !f.urlBase, adresseObligatoire: !f.urlBase, adresse: f.urlBase ?? "", standard: f.modeles.standard ?? "", fort: f.modeles.fort ?? "", variables: variablesCle(f) }));

async function ouvrir(etat: Record<string, unknown>, fichier = "reglages.html", suite = ""): Promise<Page> {
  const onglet = await (await navigateur.newContext({ viewport: { width: 900, height: 1100 }, locale: "fr-FR" })).newPage();
  await onglet.addInitScript((e) => {
    const appels: [string, unknown[]][] = [];
    const etatCourant = { ...e as object } as Record<string, any>;
    const tracer = (nom: string, retour: unknown) => (...a: unknown[]) => { appels.push([nom, a]); return Promise.resolve(typeof retour === "function" ? (retour as (...x: unknown[]) => unknown)(...a) : retour); };
    (window as any).__appels = appels;
    (window as any).msApp = {
      lire: () => Promise.resolve(JSON.parse(JSON.stringify(etatCourant))),
      enregistrer: tracer("enregistrer", (r: unknown) => { etatCourant.reglages = r; return true; }),
      poserCle: tracer("poserCle", (id: string, cle: string | null) => { etatCourant.cles[id] = cle !== null; return !!cle; }),
      tester: tracer("tester", (c: { mode?: string; id?: string }) => (c.mode === "chatgpt" ? { fournisseur: "Abonnement ChatGPT (compris dans l'abonnement)", modele: "gpt-a", reponse: "ok", cout: 0, connu: true, abonnement: true } : { fournisseur: "OpenAI", modele: "gpt-x", reponse: "ok", cout: 0.000012, connu: true })),
      connecterChatgpt: tracer("connecterChatgpt", () => { etatCourant.chatgpt = { ...etatCourant.chatgpt, connecte: true, email: "alexis@exemple.fr", accueil: true }; return { email: "alexis@exemple.fr", premiere: true }; }),
      accueilChatgptVu: tracer("accueilChatgptVu", true),
      deconnecterChatgpt: tracer("deconnecterChatgpt", () => { etatCourant.chatgpt = { ...etatCourant.chatgpt, connecte: false, email: "", accueil: false }; return { revoque: true, avaitCompte: true }; }),
      modelesChatgpt: tracer("modelesChatgpt", [{ slug: "gpt-a", display_name: "GPT A" }, { slug: "gpt-b", display_name: "gpt-b" }]),
      etatClaudeCode: () => Promise.resolve(etatCourant.claudeCode),
      installerClaudeCode: tracer("installerClaudeCode", async () => {
        (window as any).__progres({ quoi: "claude", part: 0.42 });
        await new Promise((r) => { (window as any).__finInstallation = r; });
        return etatCourant.claudeCode = { etat: "a-connecter" };
      }),
      connecterClaudeCode: tracer("connecterClaudeCode", (methode: string) => new Promise((r, refus) => {
        (window as any).__annuler = () => refus(new Error("Error invoking remote method 'claude:connecter': Error: connexion annulée"));
        if (methode === "abonnement") r(etatCourant.claudeCode = { etat: "pret", abonnement: "pro" });
      })),
      annulerClaudeCode: tracer("annulerClaudeCode", () => (window as any).__annuler()),
      continuer: tracer("continuer", true), reessayer: tracer("reessayer", true),
      surProgres: (f: (p: unknown) => void) => { const avant = (window as any).__progres; (window as any).__progres = (p: unknown) => { avant?.(p); f(p); }; }, surPanneau: (f: unknown) => { (window as any).__panneau = f; },
      poserCleElevenLabs: tracer("poserCleElevenLabs", (c: string | null) => { etatCourant.elevenlabs = { cle: c !== null, illisible: false }; return c !== null; }),
      testerElevenLabs: tracer("testerElevenLabs", { voix: 12 }),
      choisirDossierFilms: tracer("choisirDossierFilms", () => { etatCourant.films = { dossier: "/Volumes/Films", parDefaut: false, absent: null }; return true; }),
      dossierFilmsParDefaut: tracer("dossierFilmsParDefaut", () => { etatCourant.films = { dossier: "/app/films", parDefaut: true, absent: null }; return true; }),
      ouvrirDossierFilms: tracer("ouvrirDossierFilms", ""),
      surRelance: (f: unknown) => { (window as any).__relance = f; }, surInstallation: (f: unknown) => { (window as any).__installation = f; }, journaux: tracer("journaux", true),
    };
  }, etat);
  await onglet.goto(page(fichier) + suite);
  await onglet.waitForSelector(fichier === "reglages.html" ? "#modes" : "#claude-etat");
  return onglet;
}
const base = { catalogue, cles: Object.fromEntries(CATALOGUE.filter((f) => !f.local).map((f) => [f.id, false])), chatgpt: { connecte: false, email: "", accueil: false, illisible: null, lien: "https://chatgpt.com/settings/usage" },
  reglages: { mode: "cli-client", service: "" }, cle: false, session: false, chiffrement: true, elevenlabs: { cle: false, illisible: false }, films: { dossier: "/app/films", parDefaut: true, absent: null }, claudeCode: { etat: "pret", abonnement: "max" }, mcp: "bun scripts/mcp.ts", whisper: true, version: "0.2.0" };
const visible = (p: Page, id: string) => p.locator(`#${id}`).isVisible();
const appels = (p: Page) => p.evaluate(() => (window as any).__appels as [string, unknown[]][]);
const dossier = process.env.MS_CAPTURES;
if (dossier) mkdirSync(dossier, { recursive: true });

describe("réglages de l'app : modèle d'IA", () => {
  test("réglage enregistré pendant un rendu : la page dit que le studio attend la fin, puis retire le message", async () => {
    const p = await ouvrir({ ...base, relanceEnAttente: true });
    await p.click("#enregistrer");
    await p.waitForSelector("#message.ok");
    expect(await p.locator("#relance").innerText()).toContain("Un travail est en cours");
    if (dossier) await p.screenshot({ path: `${dossier}/app-reglages-relance.png`, fullPage: true });
    await p.evaluate(() => (window as any).__relance(false));
    expect(await visible(p, "relance")).toBe(false);
    const q = await ouvrir(base);
    expect(await visible(q, "relance")).toBe(false);
  });

  test("quatre modes dans l'ordre, Claude Code d'abord avec sa mention", async () => {
    const p = await ouvrir(base);
    const libelles = await p.locator("#modes .mode strong").allInnerTexts();
    expect(libelles).toEqual(["Abonnement Claude (Pro, Max) par Claude Code", "Abonnement ChatGPT (Plus, Pro)", "Clé API", "Piloter depuis mon assistant (MCP)"]);
    expect(await visible(p, "bloc-cli-client")).toBe(true);
    expect(await p.locator("#bloc-cli-client").innerText()).toContain("Fonctionne avec Claude Code");
    if (dossier) await p.screenshot({ path: `${dossier}/app-reglages-claude-code.png`, fullPage: true });
  });

  test("abonnement ChatGPT : bouton, connexion, compte, message d'usage, lien, modèles, test, déconnexion", async () => {
    const p = await ouvrir(base);
    await p.check('input[value="chatgpt"]');
    expect(await visible(p, "bloc-chatgpt")).toBe(true);
    expect(await p.locator("#chatgpt-connecter").innerText()).toBe("Continuer avec ChatGPT");
    expect(await visible(p, "chatgpt-usage")).toBe(false);
    await p.click("#chatgpt-connecter");
    await p.waitForSelector("#chatgpt-etat:has-text(\"Connecté à ChatGPT : alexis@exemple.fr\")");
    expect((await appels(p)).some(([n]) => n === "connecterChatgpt")).toBe(true);
    // première connexion : le message « Abonnement ChatGPT utilisé », une fois
    expect(await visible(p, "accueil-chatgpt")).toBe(true);
    expect(await p.locator("#accueil-chatgpt").innerText()).toContain("Tu utilises ton abonnement ChatGPT");
    expect(await p.locator("#chatgpt-usage").innerText()).toContain("Abonnement ChatGPT utilisé");
    expect(await p.locator("#chatgpt-usage a").getAttribute("href")).toBe("https://chatgpt.com/settings/usage");
    expect(await p.locator("#chatgpt-standard option").allInnerTexts()).toEqual(["Le premier de la liste", "GPT A (gpt-a)", "gpt-b"]);
    if (dossier) await p.screenshot({ path: `${dossier}/app-reglages-chatgpt.png`, fullPage: true });
    await p.click("#accueil-compris");
    expect(await visible(p, "accueil-chatgpt")).toBe(false);
    await p.selectOption("#chatgpt-fort", "gpt-b");
    await p.click("#chatgpt-tester");
    await p.waitForSelector("text=/Ça marche : Abonnement ChatGPT.*compris dans l'abonnement/");
    // Enregistrer le mode : les modèles choisis partent avec.
    await p.click("#enregistrer");
    const enregistre = (await appels(p)).filter(([n]) => n === "enregistrer").at(-1);
    expect(enregistre?.[1][0]).toMatchObject({ mode: "chatgpt", chatgpt: { fort: "gpt-b" } });
    await p.click("#chatgpt-deconnecter");
    await p.waitForSelector("text=Déconnecté de ChatGPT : session révoquée.");
    expect(await visible(p, "chatgpt-usage")).toBe(false);
  });

  test("clé API : une clé par fournisseur, serveur local sans clé mais avec adresse, test de connexion", async () => {
    const p = await ouvrir({ ...base, reglages: { mode: "cle", service: "" } });
    expect(await visible(p, "bloc-cle")).toBe(true);
    const noms = await p.locator("#fournisseur option").allInnerTexts();
    expect(noms).toContain("OpenAI");
    expect(noms).toContain("Ollama (sur cet ordinateur)");
    expect(noms).toContain("Serveur compatible OpenAI");
    await p.selectOption("#fournisseur", "openai");
    expect(await visible(p, "bloc-adresse")).toBe(false);
    await p.fill("#cle", "sk-proj-" + "k".repeat(60));
    await p.click("#poser-cle");
    await p.waitForSelector("text=Clé enregistrée.");
    expect((await appels(p)).find(([n]) => n === "poserCle")?.[1][0]).toBe("openai");
    // la clé saisie ne reste pas dans la page
    expect(await p.locator("#cle").inputValue()).toBe("");
    await p.click("#tester");
    await p.waitForSelector("text=/Ça marche : OpenAI, modèle gpt-x.*0\\.000012 \\$/");
    // Ollama : pas de clé, adresse proposée ; compatible : adresse obligatoire, aucun modèle par défaut
    await p.selectOption("#fournisseur", "ollama");
    expect(await visible(p, "bloc-cle-saisie")).toBe(false);
    expect(await visible(p, "bloc-adresse")).toBe(true);
    await p.selectOption("#fournisseur", "compatible");
    expect(await visible(p, "bloc-adresse")).toBe(true);
    expect(await p.locator("#modeles-aide").innerText()).toContain("pas de modèle par défaut");
    await p.fill("#adresse", "https://mon.serveur.exemple/v1");
    await p.fill("#modele-standard", "mon-modele");
    if (dossier) await p.screenshot({ path: `${dossier}/app-reglages-cle.png`, fullPage: true });
    await p.click("#enregistrer");
    const e = (await appels(p)).filter(([n]) => n === "enregistrer").at(-1)![1][0] as { fournisseur: Record<string, string> };
    expect(e.fournisseur).toEqual({ id: "compatible", url: "https://mon.serveur.exemple/v1", standard: "mon-modele" });
  });
});

// 23/12 : Claude Code absent, à connecter, prêt ; dans les réglages et au premier lancement.
describe("Claude Code dans l'app", () => {
  const boutons = (p: Page) => p.locator("[id^=claude-]:is(button):visible").allInnerTexts();

  test("absent : installer avec sa progression, puis se connecter, puis prêt", async () => {
    const p = await ouvrir({ ...base, claudeCode: { etat: "absent" } });
    expect(await p.locator("#claude-etat").innerText()).toContain("n'est pas sur cet ordinateur");
    expect(await boutons(p)).toEqual(["Installer Claude Code"]);
    if (dossier) await p.screenshot({ path: `${dossier}/app-claude-absent.png`, fullPage: true });
    await p.click("#claude-installer");
    await p.waitForSelector("text=Claude Code : 42 % téléchargés");
    expect(await boutons(p)).toEqual([]);
    await p.evaluate(() => (window as any).__finInstallation());
    await p.waitForSelector("text=Il reste à te connecter");
    expect(await boutons(p)).toEqual(["Se connecter (abonnement Claude)", "Se connecter (compte Console)"]);
    if (dossier) await p.screenshot({ path: `${dossier}/app-claude-a-connecter.png`, fullPage: true });
    await p.click("#claude-abonnement");
    await p.waitForSelector("text=Claude Code est prêt : connecté, abonnement pro.");
    expect(await boutons(p)).toEqual([]);
    expect((await appels(p)).map(([n, a]) => [n, ...a])).toEqual([["installerClaudeCode"], ["connecterClaudeCode", "abonnement"]]);
  });

  test("connexion Console annulée : message, et les boutons reviennent", async () => {
    const p = await ouvrir({ ...base, claudeCode: { etat: "a-connecter" } });
    await p.click("#claude-console");
    expect(await boutons(p)).toEqual(["Annuler"]);
    await p.click("#claude-annuler");
    await p.waitForSelector("#claude-erreur:has-text(\"connexion annulée\")");
    expect(await p.locator("#claude-erreur").innerText()).toBe("connexion annulée");
    expect(await boutons(p)).toHaveLength(2);
  });

  test("premier lancement : Claude Code prêt, le studio s'ouvre dès que Chrome l'est", async () => {
    const p = await ouvrir(base, "premier-lancement.html");
    await p.waitForSelector("text=Claude Code est prêt");
    expect(await appels(p)).toEqual([]);
    await p.evaluate(() => (window as any).__installation("ok"));
    await p.waitForFunction(() => (window as any).__appels.length === 1);
    expect((await appels(p))[0][0]).toBe("continuer");
  });

  test("premier lancement : sans Claude Code, l'app attend un choix", async () => {
    const p = await ouvrir({ ...base, claudeCode: { etat: "absent" } }, "premier-lancement.html");
    await p.waitForSelector("text=n'est pas sur cet ordinateur");
    expect(await visible(p, "sans-claude")).toBe(false);
    await p.evaluate(() => (window as any).__installation("ok"));
    expect(await visible(p, "sans-claude")).toBe(true);
    expect(await appels(p)).toEqual([]);
    if (dossier) await p.screenshot({ path: `${dossier}/app-premier-lancement.png`, fullPage: true });
    await p.click("#sans-claude");
    expect((await appels(p)).map(([n]) => n)).toEqual(["continuer"]);
  });
});

describe("réglages de l'app : ElevenLabs, dossier des films, langue", () => {
  test("clé ElevenLabs : saisie puis testée aussitôt, jamais remontrée, puis retirée", async () => {
    const p = await ouvrir(base);
    expect(await p.locator("#elevenlabs-tester").isDisabled()).toBe(true);
    await p.fill("#elevenlabs-cle", "sk_0123456789abcdef");
    await p.click("#elevenlabs-poser");
    await p.waitForSelector("#elevenlabs-message.ok");
    expect(await p.locator("#elevenlabs-message").innerText()).toContain("12 voix");
    expect(await p.inputValue("#elevenlabs-cle")).toBe("");
    if (dossier) await p.screenshot({ path: `${dossier}/app-reglages-elevenlabs.png`, fullPage: true });
    await p.click("#elevenlabs-retirer");
    await p.waitForSelector("#elevenlabs-message:has-text(\"Clé oubliée\")");
    expect((await appels(p)).filter(([n]) => n === "poserCleElevenLabs").map(([, a]) => a[0])).toEqual(["sk_0123456789abcdef", null]);
  });
  test("dossier des films : choisi, puis remis à celui de l'app ; un disque débranché est signalé", async () => {
    const p = await ouvrir(base);
    expect(await visible(p, "films-defaut")).toBe(false);
    await p.click("#films-choisir");
    await p.waitForSelector("#films-message.ok");
    expect(await p.locator("#films-dossier").innerText()).toBe("/Volumes/Films");
    await p.click("#films-defaut");
    await p.waitForSelector("#films-defaut", { state: "hidden" });
    const q = await ouvrir({ ...base, films: { dossier: "/app/films", parDefaut: true, absent: "/Volumes/Parti" } });
    expect(await q.locator("#films-absent").innerText()).toContain("/Volumes/Parti");
  });
  test("lien du studio vers un panneau : amené à l'écran, à l'ouverture ou fenêtre déjà ouverte", async () => {
    const p = await ouvrir(base, "reglages.html", "#films");
    await p.waitForFunction(() => scrollY > 0);
    const haut = await p.evaluate(() => scrollY);
    await p.evaluate(() => { scrollTo(0, 0); (window as any).__panneau("inconnu"); });
    expect(await p.evaluate(() => scrollY)).toBe(0);
    await p.evaluate(() => (window as any).__panneau("films"));
    await p.waitForFunction((h) => Math.abs(scrollY - h) < 5, haut);
  });
  test("en anglais : aucun texte français ne reste, dans chaque mode et au premier lancement", async () => {
    const p = await ouvrir({ ...base, reglages: { mode: "cle", service: "" }, films: { dossier: "/app/films", parDefaut: false, absent: "/x" } }, "reglages.html", "?langue=en");
    for (const mode of ["cli-client", "chatgpt", "cle", "mcp"]) await p.check(`input[value="${mode}"]`);
    if (dossier) await p.screenshot({ path: `${dossier}/app-reglages-anglais.png`, fullPage: true });
    expect(await p.evaluate(() => [document.documentElement.lang, document.title])).toEqual(["en", "MotionStudio settings"]);
    const noms = CATALOGUE.map((f) => f.nom);
    expect((await p.evaluate(() => (window as any).sansTraduction as string[])).filter((x) => !noms.includes(x) && !/^(MotionStudio|MCP|Claude Code)$/.test(x))).toEqual([]);
    const q = await ouvrir({ ...base, claudeCode: { etat: "absent" } }, "premier-lancement.html", "?langue=en");
    await q.waitForSelector("#claude-installer:not(.cache)");
    expect((await q.evaluate(() => (window as any).sansTraduction as string[])).filter((x) => x !== "MotionStudio")).toEqual([]);
  });
});
