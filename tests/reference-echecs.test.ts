// Lot W8 : classement des échecs de yt-dlp (sorties réelles du conteneur, relevées le 15/12/2026) et adresse de Vimeo.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { adapterLien, classerEchec, messageEchec, sortieJournal, type ClasseEchec, type Echec } from "../src/reference/echecs";

type Reel = Echec & { url: string; classe: ClasseEchec };
const reelles = JSON.parse(readFileSync(join(import.meta.dir, "fixtures/sorties-ytdlp-reelles.json"), "utf8")) as Reel[];

describe("classement des sorties réelles de yt-dlp", () => {
  for (const r of reelles) test(`${r.url} → ${r.classe}`, () => expect(classerEchec(r)).toBe(r.classe));
  test("le corpus couvre quatre des cinq classes avec de vraies sorties (« autre » : rien de reconnu, cas ci-dessous)", () => {
    expect(new Set(reelles.map((r) => r.classe))).toEqual(new Set(["bloque", "prive", "trop-long", "introuvable"]));
  });
});

// Textes de yt-dlp qu'on n'a pas pu provoquer depuis le Mac (adresse de particulier) : d'après sa documentation et ses sources.
describe("classement des sorties documentées", () => {
  const e = (sortie: string, extra: Partial<Echec> = {}): Echec => ({ sortie, code: 1, delai: false, ...extra });
  test("YouTube demande de prouver qu'on n'est pas un robot", () => expect(classerEchec(e("ERROR: [youtube] abc: Sign in to confirm you're not a bot. Use --cookies-from-browser or --cookies for the authentication."))).toBe("bloque"));
  test("Instagram : limite de débit ou compte (vu le 15/12 au premier essai)", () => expect(classerEchec(e("ERROR: [Instagram] DLVYk-Es3jQ: Requested content is not available, rate-limit reached or login required. Use --cookies-from-browser or --cookies for the authentication."))).toBe("bloque"));
  test("vidéo privée de YouTube", () => expect(classerEchec(e("ERROR: [youtube] abc: Private video. Sign in if you've been granted access to this video"))).toBe("prive"));
  test("réservée aux membres", () => expect(classerEchec(e("ERROR: [youtube] abc: Join this channel to get access to members-only content like this video"))).toBe("prive"));
  test("trop lourd", () => expect(classerEchec(e("[download] File is larger than max-filesize (200000000 bytes > 157286400 bytes). Aborting."))).toBe("trop-long"));
  test("durée mesurée par le conteneur", () => expect(classerEchec(e("does not pass filter (duration<=180) : durée mesurée 240 s", { code: 0 }))).toBe("trop-long"));
  test("délai dépassé", () => expect(classerEchec(e("", { code: -1, delai: true }))).toBe("trop-long"));
  test("vidéo supprimée", () => expect(classerEchec(e("ERROR: [youtube] abc: Video unavailable. This video has been removed by the uploader"))).toBe("introuvable"));
  test("TikTok : réponse inattendue de la page", () => expect(classerEchec(e("ERROR: [TikTok] 6718: Unexpected response from webpage request; please report this issue"))).toBe("bloque"));
  test("rien de reconnu", () => expect(classerEchec(e("ERROR: quelque chose d'inédit"))).toBe("autre"));
});

describe("messages", () => {
  const classes: ClasseEchec[] = ["bloque", "prive", "trop-long", "introuvable", "autre"];
  test("chacun nomme le site et propose l'import d'un fichier (ou d'un extrait)", () => {
    for (const c of classes) {
      const m = messageEchec(c, "vimeo.com");
      expect(m).toContain("vimeo.com");
      expect(m).toMatch(/importe|importer/i);
    }
  });
  test("cinq messages différents", () => expect(new Set(classes.map((c) => messageEchec(c, "x.fr"))).size).toBe(5));
});

describe("adresse donnée à yt-dlp", () => {
  test("Vimeo : la page passe par le lecteur", () => expect(adapterLien("https://vimeo.com/57733101")).toBe("https://player.vimeo.com/video/57733101"));
  test("Vimeo : avec www, une chaîne et un lien non listé", () => {
    expect(adapterLien("https://www.vimeo.com/channels/staffpicks/57733101")).toBe("https://player.vimeo.com/video/57733101");
    expect(adapterLien("https://vimeo.com/57733101/abcdef0123456789")).toBe("https://player.vimeo.com/video/57733101?h=abcdef0123456789");
  });
  test("le lecteur et les autres sites sont laissés tels quels", () => {
    expect(adapterLien("https://player.vimeo.com/video/57733101")).toBe("https://player.vimeo.com/video/57733101");
    expect(adapterLien("https://www.youtube.com/watch?v=jNQXAC9IVRw")).toBe("https://www.youtube.com/watch?v=jNQXAC9IVRw");
  });
});

describe("sortie de yt-dlp gardée au journal", () => {
  test("retire les paramètres d'adresse, les IP, les mails et les jetons", () => {
    const j = sortieJournal("ERROR: [vimeo] 57733101: Unable to download JSON metadata: HTTP Error 403: Forbidden (https://player.vimeo.com/video/57733101?h=abcdef0123 from 51.12.34.56 pour a.b@exemple.fr, jeton " + "x".repeat(50) + ")");
    expect(j).toContain("https://player.vimeo.com/video/57733101");
    expect(j).not.toContain("abcdef0123");
    expect(j).not.toContain("51.12.34.56");
    expect(j).not.toContain("exemple.fr");
    expect(j).not.toContain("xxxxx");
    expect(j).toContain("HTTP Error 403");
  });
  test("bornée, en gardant la fin", () => {
    const j = sortieJournal("a ".repeat(2000) + "CAUSE", 100);
    expect(j.length).toBeLessThanOrEqual(101);
    expect(j.endsWith("CAUSE")).toBe(true);
  });
  test("les lignes ERROR passent avant la fin, même quand la sortie se termine par des lignes d'information (vu le 15/12 sur Vimeo)", () => {
    const sortie = ["ERROR: [vimeo] 76979871: Unable to download JSON metadata: HTTP Error 429: Too Many Requests", ...Array.from({ length: 60 }, (_, i) => `[vimeo] 76979871: Downloading format ${i} information`), "Aborting remaining downloads"].join("\n");
    const j = sortieJournal(sortie, 400);
    expect(j).toContain("HTTP Error 429");
    expect(j).toContain("Aborting remaining downloads");
    expect(j.length).toBeLessThanOrEqual(520);
  });
  test("vide reste vide", () => expect(sortieJournal("")).toBe(""));
});
