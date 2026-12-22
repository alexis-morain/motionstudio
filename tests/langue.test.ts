import { describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { film as schemaFilm, type Film } from "../src/film/schema";
import {
  formaterNombre, langueDepuis, lireVoixsMacDetail, localiserNombres, nombresDe, normaliserNombre, typographier,
  voixPourLangue, LANGUES,
} from "../src/langue/langue";
import {
  appliquerTraduction, controlerTraduction, doublerFilm, extraireTextes, messageRefus, promptTraduction, traduireFilm,
} from "../src/langue/doubler";

const base = {
  da: { fond: "#101010", texte: "#ffffff", accent: "#ff5b2e", police: null, logo: null },
  voixOff: { moteur: "mac", voix: "Thomas" },
};

function filmDeTest(): Film {
  return schemaFilm.parse({
    ...base,
    scenes: [
      { type: "accroche", duree: 3, lignes: ["Gérez vos 1 200 clients", "sans tableur"], motCle: "sans tableur",
        voix: { texte: "Vos 1 200 clients au même endroit.", fichier: "voix/abc.wav", duree: 2.4 } },
      { type: "points", duree: 4, points: [{ titre: "Factures", detail: "Envoyées en deux clics" }, { titre: "Relances", detail: "Automatiques chaque semaine" }] },
      { type: "libre", duree: 3, intention: "Un tableau de bord avec trois indicateurs",
        props: { titre: "Tableau de bord", couleur: "#ff5b2e", icone: "chart", items: [{ nom: "Ventes", valeur: "2 500" }], image: "images/a.png" } },
      { type: "fin", duree: 3, marque: "Acme", phrase: "Moins de tableurs, plus de temps", cta: "Essayez sur acme.fr" },
    ],
  });
}

describe("nombres", () => {
  test("format local", () => {
    expect(formaterNombre(1200, "fr")).toBe("1 200");
    expect(formaterNombre(1200, "en")).toBe("1,200");
    expect(formaterNombre(1200, "de")).toBe("1.200");
    expect(formaterNombre(1200, "es")).toBe("1200");
    expect(formaterNombre(12000, "es")).toBe("12.000");
    expect(formaterNombre(1234567.5, "en")).toBe("1,234,567.5");
    expect(formaterNombre(1234567.5, "fr")).toBe("1 234 567,5");
    expect(formaterNombre(-4500, "de")).toBe("-4.500");
    expect(formaterNombre(98, "fr")).toBe("98");
  });
  test("1 200, 1,200 et 1.200 désignent la même valeur, selon la langue", () => {
    expect(normaliserNombre("1 200", "fr")).toBe("1200");
    expect(normaliserNombre("1 200", "fr")).toBe("1200");
    expect(normaliserNombre("1,200", "en")).toBe("1200");
    expect(normaliserNombre("1.200", "de")).toBe("1200");
    expect(normaliserNombre("1.200", "fr")).toBe("1200");
    expect(normaliserNombre("1,200", "fr")).toBe("1.2");
    expect(normaliserNombre("1.200", "en")).toBe("1.2");
    expect(normaliserNombre("1,5", "fr")).toBe("1.5");
    expect(normaliserNombre("1.50", "en")).toBe("1.5");
    expect(normaliserNombre("1,234,567.5", "en")).toBe("1234567.5");
    expect(normaliserNombre("1.234.567,5", "de")).toBe("1234567.5");
    expect(normaliserNombre("1,200")).toBe("1200"); // sans langue : séparateur suivi de 3 chiffres = milliers
  });
  test("extraction dans un texte", () => {
    expect(nombresDe("Plus de 1 200 clients en 2024, soit 4,5 % de plus", "fr")).toEqual(["1200", "2024", "4.5"]);
    expect(nombresDe("Over 1,200 clients in 2024, up 4.5%", "en")).toEqual(["1200", "2024", "4.5"]);
    expect(nombresDe("Aucun nombre ici", "fr")).toEqual([]);
  });
  test("localiser reformate sans changer la valeur", () => {
    expect(localiserNombres("Over 1 200 clients in 2024", "en")).toBe("Over 1,200 clients in 2024");
    expect(localiserNombres("Mehr als 1,200 Kunden", "de")).toBe("Mehr als 1,200 Kunden"); // en allemand c'est une décimale : on ne devine pas
    expect(localiserNombres("Plus de 1 200,50 €", "fr")).toBe("Plus de 1 200,50 €");
    expect(localiserNombres("En 2024", "en")).toBe("En 2024");
  });
});

describe("langues et typographie", () => {
  test("langues prises en charge", () => {
    expect(Object.keys(LANGUES)).toEqual(expect.arrayContaining(["fr", "en", "es", "de", "it"]));
    expect(LANGUES.en.nom).toBe("anglais");
    expect(langueDepuis("en_US")).toBe("en");
    expect(langueDepuis("FR-fr")).toBe("fr");
    expect(langueDepuis("zz")).toBeNull();
  });
  test("guillemets et apostrophes par langue", () => {
    expect(typographier(`Il dit "bonjour" à l'équipe`, "fr")).toBe("Il dit « bonjour » à l’équipe");
    expect(typographier(`He said "hello" to the team's lead`, "en")).toBe("He said “hello” to the team’s lead");
    expect(typographier(`Er sagte "Hallo"`, "de")).toBe("Er sagte „Hallo“");
    expect(typographier(`Dijo "hola"`, "es")).toBe("Dijo «hola»");
    expect(typographier(`Ha detto «ciao» all'amico`, "it")).toBe("Ha detto «ciao» all’amico");
    expect(typographier("Il dit « bonjour »", "en")).toBe("Il dit “bonjour”");
  });
});

describe("voix", () => {
  const sortie = [
    "Thomas (Français (France)) fr_FR    # Bonjour, je m’appelle Thomas.",
    "Amélie (Français (Canada)) fr_CA    # Bonjour!",
    "Samantha            en_US    # Hello!",
    "Ava (Premium)       en_US    # Hello!",
    "Daniel              en_GB    # Hello!",
    "Eddy (Anglais (É.-U.)) en_US    # Hello! My name is Eddy.",
    "Bells               en_US    # Hello!",
    "Anna                de_DE    # Hallo!",
    "Anna (Enhanced)     de_DE    # Hallo!",
    "Alice               it_IT    # Ciao!",
  ].join("\n");
  const voix = lireVoixsMacDetail(sortie);

  test("lecture détaillée garde la qualité", () => {
    expect(voix.find((v) => v.nom === "Ava (Premium)")?.qualite).toBe("premium");
    expect(voix.find((v) => v.nom === "Anna (Enhanced)")?.qualite).toBe("enhanced");
    expect(voix.find((v) => v.nom === "Thomas")?.langue).toBe("fr_FR");
  });
  test("préfère Premium, puis Enhanced, puis la voix usuelle", () => {
    expect(voixPourLangue("en", voix)).toEqual({ moteur: "mac", voix: "Ava (Premium)" });
    expect(voixPourLangue("de", voix)).toEqual({ moteur: "mac", voix: "Anna (Enhanced)" });
    expect(voixPourLangue("fr", voix)).toEqual({ moteur: "mac", voix: "Thomas" });
    expect(voixPourLangue("it", voix)).toEqual({ moteur: "mac", voix: "Alice" });
  });
  test("écarte les voix fantaisie et d'éloquence", () => {
    const seules = voix.filter((v) => v.langue === "en_US" && !v.qualite);
    expect(voixPourLangue("en", seules)?.voix).toBe("Samantha");
  });
  test("garde la voix du réglage si elle parle déjà la langue", () => {
    expect(voixPourLangue("en", voix.filter((v) => v.qualite !== "premium"), { moteur: "mac", voix: "Daniel" })).toEqual({ moteur: "mac", voix: "Daniel" });
  });
  test("aucune voix disponible : null", () => {
    expect(voixPourLangue("es", voix)).toBeNull();
  });
  test("ElevenLabs : même voix, modèle multilingue", () => {
    expect(voixPourLangue("en", voix, { moteur: "elevenlabs", voix: "abc123" })).toEqual({ moteur: "elevenlabs", voix: "abc123", modele: "eleven_multilingual_v2" });
  });
});

describe("extraction et application", () => {
  test("textes de chaque type, voix et props libres comprises, sans chemins ni couleurs", () => {
    const t = extraireTextes(filmDeTest());
    expect(t[0].map((s) => s.chemin)).toEqual(["lignes.0", "lignes.1", "motCle", "voix.texte"]);
    expect(t[1].map((s) => s.chemin)).toEqual(["points.0.titre", "points.0.detail", "points.1.titre", "points.1.detail"]);
    expect(t[2].map((s) => s.chemin)).toEqual(["props.titre", "props.items.0.nom", "props.items.0.valeur"]);
    expect(t[3].map((s) => s.chemin)).toEqual(["marque", "phrase", "cta"]);
  });
  test("application : textes remplacés, durées et chemins intacts, voix à resynthétiser", () => {
    const f = filmDeTest();
    const r = appliquerTraduction(f, [
      { "lignes.0": "Manage your 1 200 clients", "lignes.1": "without spreadsheets", motCle: "without spreadsheets", "voix.texte": "Your 1,200 clients in one place." },
      {}, { "props.titre": "Your dashboard", "props.items.0.nom": "Sales", "props.items.0.valeur": "2 500" }, { cta: "Try it at acme.fr" },
    ], "en");
    expect(r.scenes[0]).toMatchObject({ type: "accroche", duree: 3, lignes: ["Manage your 1,200 clients", "without spreadsheets"], motCle: "without spreadsheets" });
    const voix = (r.scenes[0] as { voix?: { texte: string; fichier?: string; duree?: number } }).voix!;
    expect(voix.texte).toBe("Your 1,200 clients in one place.");
    expect(voix.fichier).toBeUndefined();
    expect(voix.duree).toBeUndefined();
    const libre = r.scenes[2] as { props: Record<string, unknown> };
    expect(libre.props).toEqual({ titre: "Your dashboard", couleur: "#ff5b2e", icone: "chart", items: [{ nom: "Sales", valeur: "2,500" }], image: "images/a.png" });
    expect(r.scenes[1]).toEqual(f.scenes[1]);
    expect(r.scenes[3]).toMatchObject({ marque: "Acme", cta: "Try it at acme.fr" });
    expect(r.da).toEqual(f.da);
    // l'original n'est pas modifié
    expect((f.scenes[0] as { lignes: string[] }).lignes[0]).toBe("Gérez vos 1 200 clients");
  });
});

describe("prompt", () => {
  test("donne les textes, la langue, les bornes de longueur et les règles", () => {
    const p = promptTraduction(filmDeTest(), "fr", "en");
    expect(p).toContain("français");
    expect(p).toContain("anglais");
    expect(p).toContain("Gérez vos 1 200 clients");
    expect(p).toContain("lignes.0");
    expect(p).toContain("15 %");
    expect(p).not.toContain("voix/abc.wav");
    expect(p).not.toContain("#ff5b2e");
    expect(p).toContain("“ ”");
  });
  test("le refus précédent est joint", () => {
    expect(promptTraduction(filmDeTest(), "fr", "en", "texte trop long")).toContain("texte trop long");
  });
});

describe("contrôles", () => {
  const f = filmDeTest();
  const bonne = () => ({
    scenes: [
      { textes: { "lignes.0": "Manage your 1,200 clients", "lignes.1": "no spreadsheet", motCle: "no spreadsheet", "voix.texte": "Your 1,200 clients in one place." } },
      { textes: { "points.0.titre": "Invoices", "points.0.detail": "Sent in just two clicks", "points.1.titre": "Reminders", "points.1.detail": "Automatic, every single week" } },
      { textes: { "props.titre": "Your dashboard", "props.items.0.nom": "Sales", "props.items.0.valeur": "2,500" } },
      { textes: { marque: "Acme", phrase: "Fewer spreadsheets, more time", cta: "Try it on acme.fr" } },
    ],
  });
  test("une bonne traduction passe", () => {
    expect(controlerTraduction(f, bonne(), "fr", "en").problemes).toEqual([]);
  });
  test("scène manquante", () => {
    const r = bonne(); r.scenes.pop();
    expect(controlerTraduction(f, r, "fr", "en").problemes.join(" ")).toContain("4 scènes attendues, 3 reçues");
  });
  test("texte manquant", () => {
    const r = bonne(); delete (r.scenes[1].textes as Record<string, string>)["points.1.detail"];
    expect(controlerTraduction(f, r, "fr", "en").problemes.join(" ")).toContain("scène 2");
  });
  test("réponse sans structure", () => {
    expect(controlerTraduction(f, { foo: 1 }, "fr", "en").problemes.length).toBeGreaterThan(0);
  });
  test("longueur à 15 % près", () => {
    const r = bonne();
    r.scenes[3].textes.phrase = "Fewer spreadsheets, so much more free time for you";
    const p = controlerTraduction(f, r, "fr", "en").problemes.join(" ");
    expect(p).toContain("trop long");
    expect(p).toContain("Moins de tableurs");
    // À l'écran, plus court est permis : le doublage ne doit pas délayer (« Recherche rapide » → « Search in seconds »).
    const c = bonne(); c.scenes[3].textes.phrase = "Fewer sheets";
    expect(controlerTraduction(f, c, "fr", "en").problemes).toEqual([]);
    // Une voix nettement plus courte laisserait un blanc : refusée.
    const v = bonne(); v.scenes[0].textes["voix.texte"] = "1,200 clients.";
    expect(controlerTraduction(f, v, "fr", "en").problemes.join(" ")).toContain("trop court");
  });
  test("le prompt : à l'écran une longueur maximale et rien pour remplir ; la voix à 15 % près", () => {
    const p = promptTraduction(filmDeTest(), "fr", "en");
    expect(p).toContain("n'ajoute rien pour remplir");
    expect(p).not.toContain("trop court : développe un peu");
  });
  test("textes très courts : marge de deux caractères", () => {
    const r = bonne(); r.scenes[2].textes["props.items.0.valeur"] = "2,500";
    expect(controlerTraduction(f, r, "fr", "en").problemes).toEqual([]);
  });
  test("nombres conservés, valeur et non écriture", () => {
    const r = bonne(); r.scenes[0].textes["lignes.0"] = "Manage your 1,300 clients";
    expect(controlerTraduction(f, r, "fr", "en").problemes.join(" ")).toContain("1200");
    const m = bonne(); m.scenes[0].textes["lignes.0"] = "Manage your 1.200 clients"; // 1,2 en anglais
    expect(controlerTraduction(f, m, "fr", "en").problemes.join(" ")).toContain("1,200");
    const ok = bonne(); ok.scenes[0].textes["lignes.0"] = "Manage your 1 200 clients"; // reformaté ensuite
    expect(controlerTraduction(f, ok, "fr", "en").problemes).toEqual([]);
  });
  test("nombre inventé ou perdu", () => {
    const r = bonne(); r.scenes[3].textes.cta = "Try it on acme.fr in 30 days";
    expect(controlerTraduction(f, r, "fr", "en").problemes.join(" ")).toContain("30");
  });
  test("mot-clé absent des lignes", () => {
    const r = bonne(); r.scenes[0].textes.motCle = "spreadsheet tool";
    expect(controlerTraduction(f, r, "fr", "en").problemes.join(" ")).toContain("mot-clé");
  });
  test("film invalide après application (texte plus long que le schéma)", () => {
    const r = bonne(); r.scenes[3].textes.marque = "Acme";
    r.scenes[3].textes.cta = "Try it on acme.fr right now, today";
    // 34 caractères contre 20 : refusé par la longueur, avant même le schéma
    expect(controlerTraduction(f, r, "fr", "en").problemes.length).toBeGreaterThan(0);
  });
  test("message de refus en clair", () => {
    const m = messageRefus(["scène 1 : trop long", "scène 2 : nombre perdu"]);
    expect(m).toContain("scène 1 : trop long");
    expect(m).toContain("scène 2 : nombre perdu");
  });
});

describe("traduireFilm : boucle de refus", () => {
  const bonne = {
    scenes: [
      { textes: { "lignes.0": "Manage your 1,200 clients", "lignes.1": "no spreadsheet", motCle: "no spreadsheet", "voix.texte": "Your 1,200 clients in one place." } },
      { textes: { "points.0.titre": "Invoices", "points.0.detail": "Sent in just two clicks", "points.1.titre": "Reminders", "points.1.detail": "Automatic, every single week" } },
      { textes: { "props.titre": "Your dashboard", "props.items.0.nom": "Sales", "props.items.0.valeur": "2 500" } },
      { textes: { marque: "Acme", phrase: "Fewer spreadsheets, more time", cta: "Try it on acme.fr" } },
    ],
  };
  test("refus puis succès, le refus est renvoyé au modèle", async () => {
    const prompts: string[] = [];
    const reponses = [JSON.stringify({ scenes: [] }), "Voici : " + JSON.stringify(bonne)];
    const r = await traduireFilm(filmDeTest(), "fr", "en", (p) => { prompts.push(p); return reponses.shift()!; });
    expect(prompts.length).toBe(2);
    expect(prompts[1]).toContain("refusée");
    expect(prompts[1]).toContain("4 scènes attendues");
    expect((r.scenes[3] as { cta: string }).cta).toBe("Try it on acme.fr");
    expect((r.scenes[2] as { props: { items: { valeur: string }[] } }).props.items[0].valeur).toBe("2,500");
  });
  test("trois refus : erreur", async () => {
    let n = 0;
    await expect(traduireFilm(filmDeTest(), "fr", "en", () => { n++; return "pas du json"; })).rejects.toThrow(/3 essais/);
    expect(n).toBe(3);
  });
  test("appel asynchrone accepté", async () => {
    const r = await traduireFilm(filmDeTest(), "fr", "en", async () => JSON.stringify(bonne));
    expect(r.scenes.length).toBe(4);
  });
});

describe("doublerFilm", () => {
  test("copie le dossier sans rendus ni voix, traduit, écrit projet.langue", async () => {
    const racine = mkdtempSync(join(tmpdir(), "langue-"));
    const src = join(racine, "source");
    const cible = join(racine, "cible");
    mkdirSync(join(src, "voix"), { recursive: true });
    mkdirSync(join(src, "images"), { recursive: true });
    writeFileSync(join(src, "voix", "abc.wav"), "x");
    writeFileSync(join(src, "images", "a.png"), "x");
    writeFileSync(join(src, "film.mp4"), "x");
    writeFileSync(join(src, "vignette.jpg"), "x");
    writeFileSync(join(src, "rendu.json"), "{}");
    writeFileSync(join(src, "storyboard.json"), JSON.stringify(filmDeTest()));
    writeFileSync(join(src, "projet.json"), JSON.stringify({ url: "https://acme.fr", langue: "fr" }));
    const bonne = {
      scenes: [
        { textes: { "lignes.0": "Manage your 1,200 clients", "lignes.1": "no spreadsheet", motCle: "no spreadsheet", "voix.texte": "Your 1,200 clients in one place." } },
        { textes: { "points.0.titre": "Invoices", "points.0.detail": "Sent in just two clicks", "points.1.titre": "Reminders", "points.1.detail": "Automatic, every single week" } },
        { textes: { "props.titre": "Your dashboard", "props.items.0.nom": "Sales", "props.items.0.valeur": "2,500" } },
        { textes: { marque: "Acme", phrase: "Fewer spreadsheets, more time", cta: "Try it on acme.fr" } },
      ],
    };
    const f = await doublerFilm(src, cible, "en", () => JSON.stringify(bonne));
    expect(f.scenes.length).toBe(4);
    expect(existsSync(join(cible, "images", "a.png"))).toBe(true);
    expect(existsSync(join(cible, "film.mp4"))).toBe(false);
    expect(existsSync(join(cible, "voix"))).toBe(false);
    expect(existsSync(join(cible, "vignette.jpg"))).toBe(false);
    expect(existsSync(join(cible, "rendu.json"))).toBe(false);
    expect(existsSync(join(src, "film.mp4"))).toBe(true);
    expect(JSON.parse(readFileSync(join(cible, "projet.json"), "utf8"))).toMatchObject({ url: "https://acme.fr", langue: "en" });
    const sb = JSON.parse(readFileSync(join(cible, "storyboard.json"), "utf8"));
    expect(sb.scenes[0].lignes[0]).toBe("Manage your 1,200 clients");
    expect(sb.scenes[0].duree).toBe(3);
    expect(sb.scenes[0].voix.fichier).toBeUndefined();
    expect(readFileSync(join(cible, "STORYBOARD.md"), "utf8")).toContain("Manage your");
    // la source est intacte
    expect(JSON.parse(readFileSync(join(src, "storyboard.json"), "utf8")).scenes[0].lignes[0]).toBe("Gérez vos 1 200 clients");
  });
  test("refuse une cible qui existe déjà", async () => {
    const racine = mkdtempSync(join(tmpdir(), "langue-"));
    mkdirSync(join(racine, "a"));
    mkdirSync(join(racine, "b"));
    writeFileSync(join(racine, "a", "storyboard.json"), JSON.stringify(filmDeTest()));
    await expect(doublerFilm(join(racine, "a"), join(racine, "b"), "en", () => "{}")).rejects.toThrow(/existe déjà/);
  });
});
