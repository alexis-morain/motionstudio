// Premier usage sans compte : le studio dit, là où l'on crée un film, qu'aucun Claude n'est utilisable (au lieu d'échouer
// plus tard), et la page « À propos » porte la licence, le code source et la mention de Remotion. Pur, sans navigateur.
import { describe, expect, test } from "bun:test";
import { etatClaude } from "../src/serveur/listes";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import * as libre from "../src/libre";
import { DEPOT_SOURCE, LICENCE } from "../src/libre";
import * as claudeWeb from "../ui/src/claude-web";
import { fr } from "../ui/src/i18n/fr";
import { en } from "../ui/src/i18n/en";
import siteFr from "../site/src/i18n/fr";
import siteEn from "../site/src/i18n/en";

describe("Claude utilisable ? (app et moteur)", () => {
  test("clé API : prêt seulement avec la clé saisie", () => {
    expect(etatClaude({ MS_CLAUDE: "cle" }, true)).toEqual({ pret: false, branche: "cle" });
    expect(etatClaude({ MS_CLAUDE: "cle", MS_CLE_ANTHROPIC: "sk-ant-x" }, false)).toEqual({ pret: true, branche: "cle" });
  });
  test("Claude Code (cli-client ou moteur des sources) : prêt seulement s'il est détecté", () => {
    expect(etatClaude({ MS_CLAUDE: "cli-client" }, false).pret).toBe(false);
    expect(etatClaude({ MS_CLAUDE: "cli-client" }, true).pret).toBe(true);
    expect(etatClaude({}, false)).toEqual({ pret: false, branche: "local" });
    expect(etatClaude({}, true).pret).toBe(true);
  });
  test("MCP : toujours prêt (le Claude de l'utilisateur répond) ; service : adresse et session nécessaires", () => {
    expect(etatClaude({ MS_CLAUDE: "mcp" }, false).pret).toBe(true);
    expect(etatClaude({ MS_CLAUDE: "worker", MS_WORKER_URL: "https://s.example" }, true).pret).toBe(false);
    expect(etatClaude({ MS_CLAUDE: "worker", MS_WORKER_URL: "https://s.example", MS_WORKER_JETON: "j" }, false).pret).toBe(true);
  });
});

describe("À propos : licence, source, Remotion", () => {
  test("constantes uniques", () => {
    expect(LICENCE).toBe("AGPL-3.0-or-later");
    expect(DEPOT_SOURCE).toBe("https://github.com/alexis-morain/motionstudio");
  });
  test.each([["fr", fr], ["en", en]] as const)("textes %s", (_l, t) => {
    const a = t.reglages.aPropos;
    expect(a.licence(LICENCE)).toContain(LICENCE);
    expect(a.remotion).toContain("Remotion");
    expect(a.remotion).toContain("remotion.dev/license");
    expect(a.version("1.2.3")).toContain("1.2.3");
  });
  test("la mention de Remotion dit les trois personnes (FR)", () => {
    expect(fr.reglages.aPropos.remotion).toBe("Le rendu utilise Remotion, qui n’est pas un logiciel libre : gratuit pour les particuliers, les associations et les entreprises de trois personnes au plus ; au-delà, licence Remotion à prendre (remotion.dev/license).");
  });
});

const plat = (o: unknown, chemin = ""): [string, string][] => {
  if (typeof o === "string") return [[chemin, o]];
  if (typeof o === "function") { try { return plat((o as (...a: unknown[]) => unknown)(1, 1, 1), `${chemin}()`); } catch { return []; } }
  if (o && typeof o === "object") return Object.entries(o).flatMap(([k, v]) => plat(v, `${chemin}.${k}`));
  return [];
};

describe("textes du studio : plus de forfait, abonnement, crédit monnaie, filigrane, invitation, bêta", () => {
  const MOTS = /forfait|abonnement|filigrane|invit|bêta|beta|gratuit : 720p|crédits? (offert|du service|motion)|subscription|watermark|invited|credits?\b/i;
  test.each([["fr", fr], ["en", en]] as const)("%s", (_l, t) => {
    // Les abonnements du modèle d'IA (ChatGPT Plus ou Pro, Claude Pro ou Max) sont permis depuis le lot F3 : ils ne sont pas une offre MotionStudio.
    const sansAbonnementIA = (v: string) => v.replace(/abonnement (ChatGPT|Claude)|(ChatGPT|Claude) subscription/gi, "");
    const trouves = plat(t).filter(([, v]) => MOTS.test(sansAbonnementIA(v))).map(([c, v]) => `${c} : ${v}`);
    expect(trouves).toEqual([]);
  });
});

// F4 (23/12) : le studio et le site parlent du modèle de l'utilisateur, pas de Claude seul. « Claude » reste quand
// c'est bien Claude (Claude Code, abonnement Claude, Anthropic dans une liste de fournisseurs).
const CLAUDE_SEUL = /\b(ton|ta|your) Claude\b(?! (Code|or ChatGPT|subscription))|Claude utilisable|usable Claude|avec Claude\b(?! Code)|with Claude\b(?! Code)|par Claude\b(?! Code)|by Claude\b(?! Code)|Claude (écrit|writes|réécrit|rewrites|studies|étudie)/i;
describe("textes : le modèle d'IA de l'utilisateur, pas « ton Claude »", () => {
  test.each([["studio fr", fr], ["studio en", en], ["site fr", siteFr], ["site en", siteEn]] as const)("%s", (_l, t) => {
    const trouves = plat(t).filter(([, v]) => CLAUDE_SEUL.test(v)).map(([c, v]) => `${c} : ${v}`);
    expect(trouves).toEqual([]);
  });
});

// Le studio tutoie (comme le site). Tout texte français montré à l'utilisateur : ni vouvoiement, ni impératif en -ez.
const VOUVOIEMENT = /\b(vous|votre|vos)\b|\b(réessayez|vérifiez|choisissez|collez|importez|relancez|créez|saisissez|installez|connectez|reconnectez|ajoutez|utilisez|laissez|branchez|réglez|partez|coupez|supprimez|retirez|ouvrez|demandez|regardez|recevez)\b/i;
const BANNIS_PAGES = /forfait|filigrane|invit|bêta|beta|crédits?\b|\bwatermark|subscription plan/i; // « ton abonnement » (Claude Code) reste permis

const pagesDeLApp = () => {
  const dossier = join(import.meta.dir, "../app/pages");
  return readdirSync(dossier).filter((f) => /\.(html|js)$/.test(f)).map((f): [string, string] => [`app/pages/${f}`, readFileSync(join(dossier, f), "utf8")]);
};
const constantesTexte = (m: Record<string, unknown>, quoi: string): [string, string][] => Object.entries(m).filter(([, v]) => typeof v === "string").map(([k, v]) => [`${quoi}.${k}`, v as string]);

describe("pages de l'app et textes hors i18n du studio : mêmes règles", () => {
  test("pages de l'app (app/pages) : ni forfait, crédit, invitation, bêta, filigrane ; tutoiement", () => {
    expect(pagesDeLApp().length).toBeGreaterThan(2);
    const trouves = pagesDeLApp().flatMap(([f, t]) => t.split("\n").flatMap((l, i) => (BANNIS_PAGES.test(l) || VOUVOIEMENT.test(l) ? [`${f}:${i + 1} : ${l.trim().slice(0, 120)}`] : [])));
    expect(trouves).toEqual([]);
  });
  test("constantes de src/libre.ts et de ui/src/claude-web.ts : mêmes règles", () => {
    const toutes = [...constantesTexte(libre, "libre"), ...constantesTexte(claudeWeb, "claude-web")];
    expect(toutes.some(([k]) => k === "libre.SANS_SERVICE_ETUDE")).toBe(true);
    const trouves = toutes.filter(([k, v]) => !k.endsWith("DEPOT_SOURCE") && (BANNIS_PAGES.test(v) || VOUVOIEMENT.test(v))).map(([k, v]) => `${k} : ${v}`);
    expect(trouves).toEqual([]);
  });
  test("studio (fr) : tutoiement partout", () => {
    const trouves = plat(fr).filter(([, v]) => VOUVOIEMENT.test(v)).map(([c, v]) => `${c} : ${v}`);
    expect(trouves).toEqual([]);
  });
});

describe("données embarquées (src/**/*.json) : pas de note interne", () => {
  const jsons = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? jsons(join(d, e.name)) : e.name.endsWith(".json") ? [join(d, e.name)] : []));
  test("ni consigne interne (À FAIRE, BLOQUANT, avant la bêta), ni nom ou chemin personnel", () => {
    const fichiers = jsons(join(import.meta.dir, "../src"));
    expect(fichiers.length).toBeGreaterThan(2);
    const interdit = /À FAIRE|BLOQUANT|TRANCHER|avant la bêta|pendant la bêta|Alexis|alex-pack|alexis@/; // majuscules : « bloquante » reste permis
    const trouves = fichiers.filter((f) => interdit.test(readFileSync(f, "utf8"))).map((f) => f.replace(/^.*\/src\//, "src/"));
    expect(trouves).toEqual([]);
  });
});
