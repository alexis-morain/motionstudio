// Lot 1.4, retour du checker : les messages que le moteur envoie au studio sont relevés dans le code source (littéraux
// des appels qui les produisent) et chacun doit avoir sa règle dans src/i18n/moteur.ts. Un message changé ou ajouté côté
// moteur sans sa règle fait échouer ce test : ajouter la règle (et son cas dans tests/i18n-moteur.test.ts), ou, s'il
// n'arrive jamais à l'utilisateur, l'inscrire dans HORS_STUDIO avec la raison.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { decrireDefaut } from "../src/film/mise-en-page";
import { traduireMessage } from "../src/i18n/moteur";

const RACINE = join(import.meta.dir, "..");
// Fichiers et appels qui produisent un message montré dans le studio (erreur de l'API, problème du rendu, ajustement).
const SOURCES: [string, RegExp][] = [
  ["src/serveur/api.ts", /\berreur\(/g],
  ["src/stockage/api-web.ts", /\berreur\(/g],
  ["src/stockage/projets.ts", /\bErreurProjet\(/g],
  ["src/stockage/zip.ts", /\bnew Error\(/g],
  ["src/modeles.ts", /\bnew Error\(/g],
  ["src/rendu/preparer.ts", /\bproblemes(?:Libres)?\.push\(/g],
  ["src/controle.ts", /\bproblemes\.push\(/g],
  ["src/rendu/son.ts", /\bp\.push\(/g],
  ["src/rendu/rendre.ts", /\bproblemes\.push\(/g],
  ["src/storyboard/controles.ts", /\bajustements\.push\(/g],
  ["ui/src/rendu-web.ts", /\b(?:new Error|arreter)\(/g],
  ["ui/rendu/main.ts", /\bnew Error\(/g],
  // Lot W7 : Claude dans le studio web.
  ["src/web/projet-web.ts", /\bnew Error\(/g],
  ["src/web/claude-projet.ts", /\bnew Error\(/g],
  ["src/claude/cle-commun.ts", /\bnew (?:Error|ErreurClaude)\(/g],
  ["src/claude/worker-commun.ts", /\bnew ErreurClaude\(/g],
  ["src/web/cle-anthropic.ts", /\bnew Error\(/g],
  ["src/claude/garde-cle.ts", /\bsuper\(/g],
  ["src/stockage/sauvegarde.ts", /\bsuper\(/g],
  // Lot W5 : étude d'un site par le service (messages du service montrés tels quels, et ceux de la page).
  ["src/etude/blocage.ts", /\bnew ErreurEtude\("[a-z-]+",/g],
  ["src/web/etude-web.ts", /\bnew ErreurEtudeWeb\("[a-z-]+",/g],
  ["src/web/visite-web.ts", /\b(?:new ErreurEtudeWeb\("[a-z-]+",|new Error\()/g],
  ["service/src/etude.ts", /\b(?:echec\(\d+, "[a-z-]+",|new ErreurEtude\("[a-z-]+",)/g],
];
// Littéraux relevés qui n'arrivent pas à l'utilisateur du studio, avec la raison.
// Vide aujourd'hui : les 87 messages relevés (8/12) arrivent tous à l'utilisateur.
const HORS_STUDIO: Record<string, string> = {};

// Premier argument littéral de l'appel ouvert à `debut` ("…" ou `…`), sinon null (message dynamique, d'une autre source).
function litteral(src: string, debut: number): string | null {
  let i = debut;
  while (/\s/.test(src[i])) i++;
  const q = src[i];
  if (q !== '"' && q !== "`") return null;
  let out = "";
  for (i++; i < src.length && src[i] !== q; i++) {
    if (src[i] === "\\") { out += src[++i]; continue; }
    if (q === "`" && src[i] === "$" && src[i + 1] === "{") {
      let n = 1, j = i + 2;
      for (; n > 0; j++) n += src[j] === "{" ? 1 : src[j] === "}" ? -1 : 0;
      out += exemple(src.slice(i + 2, j - 1));
      i = j - 1;
      continue;
    }
    out += src[i];
  }
  return out;
}

// Valeur d'essai d'une expression interpolée : la première chaîne d'un ternaire, une constante du fichier, sinon 12.
let constantes: Record<string, string> = {};
function exemple(expr: string): string {
  const t = expr.match(/\?\s*"([^"]*)"\s*:/);
  if (t) return t[1];
  if (constantes[expr.trim()] !== undefined) return constantes[expr.trim()];
  return "12";
}

function messages(): { fichier: string; message: string }[] {
  const vus: { fichier: string; message: string }[] = [];
  for (const [f, appel] of SOURCES) {
    const src = readFileSync(join(RACINE, f), "utf8");
    constantes = Object.fromEntries([...src.matchAll(/^const ([A-Z_]+) = "([^"]*)";/gm)].map((m) => [m[1], m[2]]));
    for (const m of src.matchAll(appel)) {
      const l = litteral(src, m.index! + m[0].length);
      if (l !== null) vus.push({ fichier: f, message: l });
    }
  }
  return vus;
}

const FRANCAIS = /[éèêàùçœ«»]|\b(le|la|les|des|du|une|et|est|pour|avec|sans|dans|sur|au|aux|ou|ce|cette|pas|déjà)\b/i;

describe("messages du moteur figés contre les règles de traduction", () => {
  const tous = messages();

  test("le relevé trouve les messages (garde contre un relevé cassé)", () => {
    expect(tous.length).toBeGreaterThanOrEqual(60);
    for (const [f] of SOURCES) expect([f, tous.some((x) => x.fichier === f)]).toEqual([f, true]);
  });

  test("chaque message envoyé au studio a sa règle : traduit, sans français hors citations", () => {
    const sans = tous.filter((x) => !HORS_STUDIO[x.message]).flatMap(({ fichier, message }) => {
      const en = traduireMessage(message, "en");
      const reste = en.replace(/"[^"]*"/g, "");
      return en === message || FRANCAIS.test(reste) ? [`${fichier} : ${message} → ${en}`] : [];
    });
    expect(sans).toEqual([]);
  });

  test("défauts de mise en page : chaque règle et chaque côté", () => {
    const defauts = [
      { regle: "chevauchement", texte: "a", autre: "b" }, { regle: "mot-coupe", mot: "a", texte: "b" }, { regle: "sous-titres", texte: "a", depassement: 3 },
      ...["gauche", "droite", "haut", "bas"].flatMap((cote) => [{ regle: "hors-cadre", texte: "a", cote, depassement: 3 }, { regle: "coupe", texte: "a", cote, depassement: 3 }]),
    ];
    for (const d of defauts) {
      const fr = decrireDefaut(2, d as never);
      const en = traduireMessage(fr, "en");
      expect([fr, FRANCAIS.test(en.replace(/"[^"]*"/g, ""))]).toEqual([fr, false]);
    }
  });
});
