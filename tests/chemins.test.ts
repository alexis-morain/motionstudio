import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { donneesApp, environnementApp, optionsChromium, commandeMoteur, commandeOuvrir, dossierDonnees, dossierTravail, modeleWhisper, programme, programmePresent, racineMoteur } from "../src/chemins";

// Lot 0.3 : le moteur tourne dans le dépôt (bun scripts/ms.ts) ou dans l'app de bureau, où l'app lui passe ses
// dossiers par l'environnement (ressources en lecture seule, données dans userData, programmes embarqués).
describe("chemins du moteur", () => {
  test("racine : MS_RACINE dans l'app, sinon le dépôt", () => {
    expect(racineMoteur({ MS_RACINE: "/App/Resources/moteur" }, "/depot")).toBe("/App/Resources/moteur");
    expect(racineMoteur({}, "/depot")).toBe("/depot");
    expect(racineMoteur({ MS_RACINE: "" }, "/depot")).toBe("/depot");
  });

  test("données (films, marques, bibliothèque) : MS_DONNEES, sinon la racine", () => {
    expect(dossierDonnees({ MS_DONNEES: "/Users/a/Library/Application Support/MotionStudio" }, "/depot")).toBe("/Users/a/Library/Application Support/MotionStudio");
    expect(dossierDonnees({}, "/depot")).toBe("/depot");
  });

  test("programme embarqué s'il existe dans MS_BINAIRES, sinon le nom cherché dans le PATH", () => {
    const existe = (f: string) => f === join("/bin-app", "ffmpeg");
    expect(programme("ffmpeg", { MS_BINAIRES: "/bin-app" }, existe, "darwin")).toBe(join("/bin-app", "ffmpeg"));
    expect(programme("ffprobe", { MS_BINAIRES: "/bin-app" }, existe, "darwin")).toBe("ffprobe");
    expect(programme("ffmpeg", {}, existe, "darwin")).toBe("ffmpeg");
  });

  test("Windows : programmes en .exe", () => {
    const existe = (f: string) => f === join("C:/app", "yt-dlp.exe");
    expect(programme("yt-dlp", { MS_BINAIRES: "C:/app" }, existe, "win32")).toBe(join("C:/app", "yt-dlp.exe"));
  });

  test("présence d'un programme sans `which` : embarqué, ou trouvé dans le PATH", () => {
    expect(programmePresent("ffmpeg", { MS_BINAIRES: "/bin-app" }, (f) => f === join("/bin-app", "ffmpeg"), () => null, "darwin")).toBe(true);
    expect(programmePresent("whisper-cli", { MS_BINAIRES: "/bin-app" }, () => false, (n) => (n === "whisper-cli" ? "/opt/homebrew/bin/whisper-cli" : null), "darwin")).toBe(true);
    expect(programmePresent("treg", {}, () => false, () => null, "darwin")).toBe(false);
  });

  test("commande du moteur : le runtime courant, le moteur regroupé de l'app ou scripts/ms.ts", () => {
    // Moteur regroupé de l'app : jamais d'auto-installation de paquets par Bun (ni réseau, ni cache global).
    expect(commandeMoteur({ MS_MOTEUR: "/App/moteur/ms.js" }, "/depot", "/App/moteur/bun")).toEqual(["/App/moteur/bun", "--no-install", "/App/moteur/ms.js"]);
    expect(commandeMoteur({}, "/depot", "/usr/local/bin/bun")).toEqual(["/usr/local/bin/bun", join("/depot", "scripts/ms.ts")]);
  });

  test("modèle whisper : MS_MODELES dans l'app, sinon ~/.cache/whisper (sans HOME)", () => {
    expect(modeleWhisper({ MS_MODELES: "/donnees/modeles" }, "/Users/a")).toBe(join("/donnees/modeles", "ggml-small.bin"));
    expect(modeleWhisper({}, "/Users/a")).toBe(join("/Users/a", ".cache/whisper/ggml-small.bin"));
  });
});

describe("système", () => {
  test("ouvrir une adresse dans le navigateur du système, sans `open` hors du Mac", () => {
    expect(commandeOuvrir("http://127.0.0.1:4317", "darwin")).toEqual(["open", "http://127.0.0.1:4317"]);
    expect(commandeOuvrir("http://127.0.0.1:4317", "win32")).toEqual(["cmd", "/c", "start", "", "http://127.0.0.1:4317"]);
    expect(commandeOuvrir("http://127.0.0.1:4317", "linux")).toEqual(["xdg-open", "http://127.0.0.1:4317"]);
  });

  test("dossier de travail des processus du moteur : MS_TRAVAIL (inscriptible, Chrome de Remotion et cache webpack), sinon la racine", () => {
    expect(dossierTravail({ MS_TRAVAIL: "/donnees/moteur" }, "/App/moteur")).toBe("/donnees/moteur");
    expect(dossierTravail({}, "/depot")).toBe("/depot");
  });
});

describe("Chrome de l'étude", () => {
  test("app : le chrome-headless-shell de Remotion (MS_CHROME), pas un second Chrome pour Playwright", () => {
    expect(optionsChromium({ MS_CHROME: "/donnees/chrome-headless-shell" })).toEqual({ executablePath: "/donnees/chrome-headless-shell" });
    expect(optionsChromium({})).toEqual({});
  });
});

describe("environnement de l'app", () => {
  test("dossiers de l'app depuis ses ressources et son dossier de données (même calcul pour l'app et le MCP)", () => {
    const env = environnementApp("/Applications/MotionStudio.app/Contents/Resources/moteur", "/Users/a/Library/Application Support/MotionStudio");
    expect(env).toEqual({
      MS_RACINE: "/Applications/MotionStudio.app/Contents/Resources/moteur",
      MS_DONNEES: "/Users/a/Library/Application Support/MotionStudio",
      MS_BINAIRES: join("/Applications/MotionStudio.app/Contents/Resources/moteur", "binaires"),
      MS_MODELES: join("/Users/a/Library/Application Support/MotionStudio", "modeles"),
      MS_TRAVAIL: join("/Users/a/Library/Application Support/MotionStudio", "moteur"),
      MS_MOTEUR: join("/Applications/MotionStudio.app/Contents/Resources/moteur", "scripts", "ms.js"),
      MS_MCP: join("/Applications/MotionStudio.app/Contents/Resources/moteur", "scripts", "mcp.js"),
    });
  });

  test("dossier de données de l'app comme Electron le calcule (userData = appData + nom), pour le MCP lancé hors de l'app", () => {
    expect(donneesApp("darwin", "/Users/a", {})).toBe(join("/Users/a", "Library/Application Support", "MotionStudio"));
    expect(donneesApp("win32", "C:/Users/a", { APPDATA: "C:/Users/a/AppData/Roaming" })).toBe(join("C:/Users/a/AppData/Roaming", "MotionStudio"));
    expect(donneesApp("linux", "/home/a", {})).toBe(join("/home/a", ".config", "MotionStudio"));
  });
});
