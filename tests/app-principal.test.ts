import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { envMoteur, lireLigneMoteur } from "../app/principal/moteur";
import { envClaude, envService, lireReglages, lireSecretChiffre, MESSAGE_CLE_ILLISIBLE, messageConnexionRefusee, MODES, SERVICE_PAR_DEFAUT } from "../app/principal/reglages";
import { cheminDeConnexion, commandeCheminDeConnexion } from "../app/principal/systeme";
import { navigationRenduAutorisee, pageDeRenduAutorisee, requeteDuRendu, requeteEcran } from "../app/principal/pont";

// Lot 0.3 : logique du processus principal d'Electron, sans Electron (les modules purs de app/principal).
describe("moteur lancé par l'app", () => {
  test("app empaquetée : Bun embarqué, moteur regroupé, dossiers de l'app, rendu web dans la fenêtre de l'app", () => {
    const e = envMoteur({ empaquetee: true, ressources: "/A/Contents/Resources", donnees: "/U/MotionStudio", plateforme: "darwin", version: "0.1.0", bureau: { url: "http://127.0.0.1:5000", jeton: "j".repeat(32) } });
    expect(e.runtime).toBe(join("/A/Contents/Resources/moteur", "bun"));
    expect(e.script).toBe(join("/A/Contents/Resources/moteur", "scripts", "ms.js"));
    expect(e.travail).toBe(join("/U/MotionStudio", "moteur"));
    expect(e.env).toMatchObject({
      MS_RACINE: join("/A/Contents/Resources", "moteur"), MS_DONNEES: "/U/MotionStudio", MS_MOTEUR: join("/A/Contents/Resources/moteur", "scripts", "ms.js"),
      MS_BINAIRES: join("/A/Contents/Resources/moteur", "binaires"), MS_TRAVAIL: join("/U/MotionStudio", "moteur"),
      MS_MOTEUR_RENDU: "web", MS_NAVIGATEUR: "electron", MS_BUREAU: "http://127.0.0.1:5000", MS_BUREAU_JETON: "j".repeat(32), MS_VERSION: "MotionStudio 0.1.0",
    });
  });

  // Sous Windows (flux windows-latest) : des chemins Windows d'un bout à l'autre, sans « / » mêlés (dossier d'installation
  // de NSIS et userData avec espaces).
  test.if(process.platform === "win32")("Windows : chemins Windows partout", () => {
    const e = envMoteur({ empaquetee: true, ressources: "C:\\Program Files\\MotionStudio\\resources", donnees: "C:\\Users\\Jean Dupont\\AppData\\Roaming\\MotionStudio", plateforme: "win32", version: "0.1.0" });
    expect(e.runtime).toBe("C:\\Program Files\\MotionStudio\\resources\\moteur\\bun.exe");
    expect(e.script).toBe("C:\\Program Files\\MotionStudio\\resources\\moteur\\scripts\\ms.js");
    expect(e.env.MS_MODELES).toBe("C:\\Users\\Jean Dupont\\AppData\\Roaming\\MotionStudio\\modeles");
    for (const k of ["MS_RACINE", "MS_DONNEES", "MS_BINAIRES", "MS_MODELES", "MS_TRAVAIL", "MS_MOTEUR", "MS_MCP"]) expect(e.env[k]).not.toContain("/");
  });

  test("Windows : bun.exe", () => {
    expect(envMoteur({ empaquetee: true, ressources: "C:/A/resources", donnees: "C:/U", plateforme: "win32", version: "0.1.0" }).runtime).toBe(join("C:/A/resources/moteur", "bun.exe"));
  });

  test("app lancée depuis le dépôt (développement) : bun du système, scripts/ms.ts, données de l'app", () => {
    const e = envMoteur({ empaquetee: false, depot: "/depot", donnees: "/U/MotionStudio", plateforme: "darwin", version: "0.1.0", bun: "/opt/bun" });
    expect(e.runtime).toBe("/opt/bun");
    expect(e.script).toBe(join("/depot", "scripts", "ms.ts"));
    expect(e.env.MS_RACINE).toBe("/depot");
    expect(e.env.MS_MOTEUR).toBe(join("/depot", "scripts", "ms.ts"));
    expect(e.env.MS_DONNEES).toBe("/U/MotionStudio");
    // L'app est toujours publique (bac à sable, essais refusés) : MS_APP_PUBLIQUE=1, que le moteur des sources écoute.
    // Plus de clé de forfait : le rendu est libre (sans filigrane ni limite).
    expect(e.env.MS_APP_PUBLIQUE).toBe("1");
    expect(Object.keys(e.env).filter((k) => /FORFAIT|JETON_FORFAIT/.test(k))).toEqual([]);
  });

  test("lignes du moteur lues par l'app : adresse du studio, progression, Chrome installé", () => {
    expect(lireLigneMoteur("MS_STUDIO=http://127.0.0.1:61234")).toEqual({ studio: "http://127.0.0.1:61234" });
    expect(lireLigneMoteur("PROGRES chrome 0.42")).toEqual({ progres: { quoi: "chrome", part: 0.42 } });
    expect(lireLigneMoteur("CHROME=/U/moteur/.remotion/chrome-headless-shell")).toEqual({ chrome: "/U/moteur/.remotion/chrome-headless-shell" });
    expect(lireLigneMoteur("construction de l'interface…")).toEqual({});
    // Adresse du studio : la boucle locale seulement.
    expect(lireLigneMoteur("MS_STUDIO=http://exemple.com:80")).toEqual({});
  });
});

describe("réglages de Claude dans l'app", () => {
  test("trois modes ; aucun service par défaut ; mode par défaut selon Claude Code détecté", () => {
    expect(MODES).toEqual(["cle", "mcp", "cli-client"]);
    expect(SERVICE_PAR_DEFAUT).toBe("");
    expect(lireReglages(null, { claudeCode: true })).toEqual({ mode: "cli-client", service: "" });
    expect(lireReglages(null, { claudeCode: false })).toEqual({ mode: "cle", service: "" });
    expect(lireReglages(null)).toEqual({ mode: "cle", service: "" });
    expect(lireReglages({ mode: "bidon", service: 3 }, { claudeCode: true })).toEqual({ mode: "cli-client", service: "" });
    expect(lireReglages({ mode: "cle", service: "https://api.exemple.fr/" }, { claudeCode: true })).toEqual({ mode: "cle", service: "https://api.exemple.fr" });
  });

  test("un ancien mode « credits » retombe sur le défaut", () => {
    expect(lireReglages({ mode: "credits", service: "https://studio.motionstudio.morain.fr" }, { claudeCode: false })).toMatchObject({ mode: "cle" });
    expect(lireReglages({ mode: "credits" }, { claudeCode: true })).toMatchObject({ mode: "cli-client" });
  });

  test("environnement du moteur par mode ; les secrets ne passent que dans leur mode", () => {
    const secrets = { cle: "sk-ant-xyz", session: "sess-123" };
    expect(envClaude({ mode: "cle", service: "" }, secrets)).toEqual({ MS_CLAUDE: "cle", MS_CLE_ANTHROPIC: "sk-ant-xyz" });
    expect(envClaude({ mode: "mcp", service: "" }, secrets)).toEqual({ MS_CLAUDE: "mcp" });
    expect(envClaude({ mode: "cli-client", service: "" }, secrets)).toEqual({ MS_CLAUDE: "cli-client" });
    expect(envClaude({ mode: "cle", service: "" }, {})).toEqual({ MS_CLAUDE: "cle" });
    // La session d'un service facultatif va au moteur dans tous les modes (médias générés), jamais la clé.
    expect(envService({ mode: "cle", service: "https://s.example" }, secrets)).toEqual({ MS_WORKER_URL: "https://s.example", MS_WORKER_JETON: "sess-123" });
    expect(envService({ mode: "cli-client", service: "https://s.example" }, {})).toEqual({});
    expect(envService({ mode: "mcp", service: "" }, secrets)).toEqual({});
  });
});

describe("système", () => {
  test("PATH de l'utilisateur lu dans son shell de connexion (une app graphique n'en a qu'un minimal)", () => {
    expect(commandeCheminDeConnexion("/bin/zsh")).toEqual(["/bin/zsh", "-ilc", 'printf "__MS_PATH__%s__MS_PATH__" "$PATH"']);
    expect(cheminDeConnexion("bienvenue\n__MS_PATH__/Users/a/.local/bin:/opt/homebrew/bin:/usr/bin__MS_PATH__", "/usr/bin:/bin")).toBe("/Users/a/.local/bin:/opt/homebrew/bin:/usr/bin:/bin");
    expect(cheminDeConnexion("rien", "/usr/bin:/bin")).toBe("/usr/bin:/bin");
  });
});

describe("pont de rendu (moteur → fenêtre de l'app)", () => {
  test("seule la page de rendu du moteur, sur la boucle locale, en mode automatique", () => {
    expect(pageDeRenduAutorisee("http://127.0.0.1:6000/?auto=1&qualite=1080p")).toBe(true);
    expect(pageDeRenduAutorisee("http://127.0.0.1:6000/?qualite=1080p")).toBe(false);
    expect(pageDeRenduAutorisee("https://exemple.com/?auto=1")).toBe(false);
    expect(pageDeRenduAutorisee("http://127.0.0.1/?auto=1")).toBe(false);
    expect(pageDeRenduAutorisee("file:///etc/passwd?auto=1")).toBe(false);
    expect(pageDeRenduAutorisee("pas une adresse")).toBe(false);
    // Lot 1.3 : page neuve de référence du filigrane, permise aussi ; rien d'autre.
    expect(pageDeRenduAutorisee("http://127.0.0.1:6000/?reference=1&qualite=720p")).toBe(true);
    expect(pageDeRenduAutorisee("http://127.0.0.1:6000/entree?reference=1")).toBe(false);
  });

  test("requête du moteur : jeton exigé (comparaison à temps constant), corps lu", async () => {
    const jeton = "k".repeat(32);
    const bon = new Request("http://127.0.0.1:5000/rendu", { method: "POST", headers: { "x-ms-bureau": jeton }, body: JSON.stringify({ page: "http://127.0.0.1:6000/?auto=1" }) });
    expect(await requeteDuRendu(bon, jeton)).toEqual({ page: "http://127.0.0.1:6000/?auto=1" });
    // Lot 1.3 : témoin du serveur de rendu, à la forme attendue seulement.
    const avecTemoin = (t: string) => new Request("http://127.0.0.1:5000/rendu", { method: "POST", headers: { "x-ms-bureau": jeton }, body: JSON.stringify({ page: "http://127.0.0.1:6000/?auto=1", temoin: t }) });
    expect(await requeteDuRendu(avecTemoin("b".repeat(48)), jeton)).toEqual({ page: "http://127.0.0.1:6000/?auto=1", temoin: "b".repeat(48) });
    expect(await requeteDuRendu(avecTemoin("x; Path=/"), jeton)).toEqual({ erreur: 400 });
    const sansJeton = new Request("http://127.0.0.1:5000/rendu", { method: "POST", body: "{}" });
    expect(await requeteDuRendu(sansJeton, jeton)).toEqual({ erreur: 401 });
    const autreRoute = new Request("http://127.0.0.1:5000/autre", { method: "POST", headers: { "x-ms-bureau": jeton }, body: "{}" });
    expect(await requeteDuRendu(autreRoute, jeton)).toEqual({ erreur: 404 });
    const mauvaisePage = new Request("http://127.0.0.1:5000/rendu", { method: "POST", headers: { "x-ms-bureau": jeton }, body: JSON.stringify({ page: "https://exemple.com/?auto=1" }) });
    expect(await requeteDuRendu(mauvaisePage, jeton)).toEqual({ erreur: 400 });
  });
});

describe("secret gardé par safeStorage", () => {
  // Retour du checker : une app reconstruite (signature ad hoc nouvelle) ne déchiffre plus la clé du Trousseau ;
  // l'app doit le dire (« à ressaisir ») au lieu d'échouer sans un mot.
  test("absent, lisible, ou illisible à ressaisir", () => {
    expect(lireSecretChiffre(null, () => "x", true)).toEqual({});
    expect(lireSecretChiffre(Buffer.from("chiffre"), () => "sk-ant-abc", true)).toEqual({ valeur: "sk-ant-abc" });
    expect(lireSecretChiffre(Buffer.from("chiffre"), () => { throw new Error("Error while decrypting the ciphertext provided to safeStorage.decryptString"); }, true)).toEqual({ illisible: true });
    expect(lireSecretChiffre(Buffer.from("chiffre"), () => "x", false)).toEqual({ illisible: true });
  });
  test("message montré dans les réglages", () => {
    expect(MESSAGE_CLE_ILLISIBLE).toMatch(/à ressaisir/);
  });
});

describe("fenêtre cachée de rendu", () => {
  // Retour du checker : mêmes gardes que la fenêtre du studio (navigation de la page et des cadres, permissions).
  const page = "http://127.0.0.1:6000/?auto=1&qualite=1080p";
  test("la page ne charge qu'elle-même ; un cadre reste sur la page de rendu ou about:blank", () => {
    expect(navigationRenduAutorisee(page, page, true)).toBe(true);
    expect(navigationRenduAutorisee("http://exfil.example/nav?d=secret", page, true)).toBe(false);
    expect(navigationRenduAutorisee("http://127.0.0.1:6000/nav-exfil", page, true)).toBe(false);
    expect(navigationRenduAutorisee("about:blank", page, false)).toBe(true);
    expect(navigationRenduAutorisee("http://127.0.0.1:6000/film/x.png", page, false)).toBe(true);
    expect(navigationRenduAutorisee("http://127.0.0.1:7000/", page, false)).toBe(false);
    expect(navigationRenduAutorisee("javascript:alert(1)", page, false)).toBe(false);
  });
});

describe("pont : enregistrement de l'écran sous Windows (lot 0.6)", () => {
  const jeton = "k".repeat(32);
  const demande = (corps: unknown, o: { jeton?: string | null; chemin?: string; methode?: string } = {}) => new Request(`http://127.0.0.1:5000${o.chemin ?? "/ecran"}`,
    { method: o.methode ?? "POST", headers: o.jeton === null ? {} : { "x-ms-bureau": o.jeton ?? jeton }, body: JSON.stringify(corps) });
  test("film, nom et durée valides : chemins décidés par l'app, dans le dossier des films", async () => {
    expect(await requeteEcran(demande({ film: "demo", nom: "ecran-1700", secondes: 15 }), jeton, join("/U", "films"))).toEqual({
      secondes: 15, video: join("/U", "films", "demo", "videos", ".ecran-1700.webm"), clics: join("/U", "films", "demo", "videos", ".ecran-1700.clics.jsonl"),
    });
  });
  test("jeton absent ou faux, autre route ou méthode : refusés", async () => {
    expect(await requeteEcran(demande({}, { jeton: null }), jeton, "/F")).toEqual({ erreur: 401 });
    expect(await requeteEcran(demande({}, { jeton: "x".repeat(32) }), jeton, "/F")).toEqual({ erreur: 401 });
    expect(await requeteEcran(demande({ film: "d", nom: "n", secondes: 5 }, { chemin: "/rendu" }), jeton, "/F")).toEqual({ erreur: 404 });
    expect(await requeteEcran(new Request("http://127.0.0.1:5000/ecran", { method: "GET", headers: { "x-ms-bureau": jeton } }), jeton, "/F")).toEqual({ erreur: 404 });
  });
  test("nom de film ou de fichier qui sort du dossier, durée absurde : refusés", async () => {
    for (const corps of [
      { film: "../autre", nom: "n", secondes: 5 }, { film: "d/e", nom: "n", secondes: 5 }, { film: "d", nom: "../../x", secondes: 5 },
      { film: "d", nom: "n", secondes: 0 }, { film: "d", nom: "n", secondes: 121 }, { film: "d", nom: "n", secondes: 1.5 }, { film: "d", nom: "n" }, {},
    ]) expect(await requeteEcran(demande(corps), jeton, "/F")).toEqual({ erreur: 400 });
  });
});

describe("connexion refusée : le texte du service", () => {
  test("le message du service quand il y en a un, sinon le code HTTP", () => {
    expect(messageConnexionRefusee(429, { erreur: { code: "trop-de-demandes", message: "Trop de demandes de lien : attendez un quart d'heure." } })).toBe("Trop de demandes de lien : attendez un quart d'heure.");
    expect(messageConnexionRefusee(400, { erreur: { message: "adresse mail invalide" } })).toBe("adresse mail invalide");
    expect(messageConnexionRefusee(502, null)).toBe("connexion refusée (502)");
    expect(messageConnexionRefusee(500, { erreur: { message: 12 } })).toBe("connexion refusée (500)");
  });
});
