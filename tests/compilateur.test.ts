import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { join } from "node:path";
import { bloquerFenetres, compiler, evalFerme, fermerEval, verifier, TAILLE_MAX, viderCache, tailleCache } from "../src/libre/compilateur";

const scene = (corps: string, imports = `import { useDA } from "ms-kit";`) => `${imports}
export default function Scene({ props }: { props: { titre: string } }) {
  ${corps}
}`;

const bonne = scene(`const da = useDA(); return <div style={{ color: da.texte }}>{props.titre}</div>;`);

describe("vérification du code d'une scène libre", () => {
  test("une scène correcte passe", () => {
    expect(verifier(bonne).erreurs).toEqual([]);
  });

  test("seuls react, remotion et ms-kit s'importent", () => {
    expect(verifier(scene("return null;", `import fs from "node:fs";`)).erreurs.join()).toContain("node:fs");
    expect(verifier(scene("return null;", `import { x } from "./autre";`)).erreurs.join()).toContain("./autre");
    expect(verifier(scene("return null;", `import { useCurrentFrame } from "remotion";\nimport { useState } from "react";`)).erreurs).toEqual([]);
    expect(verifier(scene("return null;", `const m = require("child_process");`)).erreurs.join()).toContain("require");
  });

  test.each([
    "window", "document", "globalThis", "fetch", "XMLHttpRequest", "WebSocket", "eval", "Function", "localStorage", "process",
    "constructor", "__proto__", "navigator", "location", "setTimeout", "importScripts", "Reflect",
  ])("identifiant refusé : %s", (nom) => {
    const r = verifier(scene(`const x = ${nom}; return null;`));
    expect(r.erreurs.join()).toContain(nom);
  });

  // Lot 0.4 : chemins vers la fenêtre depuis un élément du DOM, HTML injecté, WebRTC (hors proxy), internes de Remotion.
  test.each([
    "ownerDocument", "defaultView", "getRootNode", "contentWindow", "contentDocument", "dangerouslySetInnerHTML", "innerHTML",
    "outerHTML", "insertAdjacentHTML", "srcdoc", "RTCPeerConnection", "WebAssembly", "Internals", "sendBeacon",
  ])("identifiant refusé (lot 0.4) : %s", (nom) => {
    expect(verifier(scene(`const x = (props as any).${nom}; return null;`)).erreurs.join()).toContain(nom);
  });

  test("top et parent restent permis dans le code (propriété CSS, variable) : masqués à l'exécution seulement", () => {
    expect(verifier(scene(`const parent = 1; return <div style={{ top: 10 + parent }} />;`)).erreurs).toEqual([]);
  });

  test("import dynamique refusé", () => {
    expect(verifier(scene(`import("https://x.y/z.js"); return null;`)).erreurs.join()).toContain("import(");
  });

  test("accès calculé par une chaîne assemblée refusé (contournement du filtre)", () => {
    expect(verifier(scene(`const f = ({} as any)["const" + "ructor"]; return null;`)).erreurs.length).toBeGreaterThan(0);
    expect(verifier(scene("const k = 2; const t = [1, 2, 3][k]; return null;")).erreurs).toEqual([]);
  });

  test("les mots refusés ne sont pas confondus avec un mot plus long", () => {
    expect(verifier(scene(`const documentation = 1; const fenetre = 2; return null;`)).erreurs).toEqual([]);
  });

  test("taille maximale", () => {
    expect(verifier(bonne + "\n//" + "x".repeat(TAILLE_MAX)).erreurs.join()).toContain("caractères");
  });

  test("export par défaut obligatoire", () => {
    expect(verifier(`function Scene() { return null; }`).erreurs.join()).toContain("export default");
  });

  test("texte écrit en dur signalé (pas refusé) : il empêche le réemploi en bibliothèque", () => {
    const r = verifier(scene(`return <div><h1>Gagnez du temps</h1><Pastille texte="Nouveau" />{props.titre}</div>;`));
    expect(r.erreurs).toEqual([]);
    expect(r.texteEnDur).toEqual(["Gagnez du temps", "Nouveau"]);
    expect(verifier(bonne).texteEnDur).toEqual([]);
  });

  test("le code entre deux éléments JSX (ternaire, &&, appel) n'est pas du texte affiché", () => {
    const r = verifier(scene(`return <div>{ok ? <Pastille texte={props.a} /> : null}{liste.map((x) => <span key={x}>{x}</span>).filter(Boolean)}{vu && <b>{props.b}</b> || undefined}</div>;`));
    expect(r.texteEnDur).toEqual([]);
    // Un vrai texte après un élément reste vu.
    expect(verifier(scene(`return <div><Logo /> Rénovation à Aigle</div>;`)).texteEnDur).toEqual(["Rénovation à Aigle"]);
    expect(verifier(scene(`return <p><b>{props.a}</b>, plâtrerie</p>;`)).texteEnDur).toEqual([", plâtrerie"]);
  });

  test("une erreur de syntaxe est rendue en clair", () => {
    expect(verifier(scene("return <div>;")).erreurs[0]).toMatch(/syntaxe/);
  });
});

describe("compilation", () => {
  test("le composant compilé s'affiche avec ses props", () => {
    const C = compiler(scene(`return <h1 data-x="1">{props.titre}</h1>;`, ""));
    expect(renderToStaticMarkup(createElement(C, { props: { titre: "Bonjour" }, duree: 3 }))).toBe('<h1 data-x="1">Bonjour</h1>');
  });

  test("un code refusé ne se compile pas", () => {
    expect(() => compiler(scene("fetch('x'); return null;"))).toThrow(/fetch/);
  });

  test("les globaux dangereux sont masqués à l'exécution", () => {
    // Le filtre ne voit pas « self » ; la portée de la scène le masque quand même.
    const C = compiler(scene(`return <p>{typeof (0, eval)}</p>;`, "").replace("eval", "e" + "val"), { verifie: false });
    expect(renderToStaticMarkup(createElement(C, { props: { titre: "" }, duree: 1 }))).toBe("<p>undefined</p>");
  });

  test("parent, top, self, frames et opener sont masqués à l'exécution", () => {
    const C = compiler(scene(`return <p>{[typeof parent, typeof top, typeof self, typeof frames, typeof opener].join()}</p>;`, ""), { verifie: false });
    expect(renderToStaticMarkup(createElement(C, { props: { titre: "" }, duree: 1 }))).toBe("<p>undefined,undefined,undefined,undefined,undefined</p>");
  });

  test("remotion sans ses internes : Internals n'est pas donné à la scène", () => {
    const C = compiler(scene(`return <p>{typeof R.Internals}/{typeof R.useCurrentFrame}</p>;`, `import * as R from "remotion";`), { verifie: false });
    expect(renderToStaticMarkup(createElement(C, { props: { titre: "" }, duree: 1 }))).toBe("<p>undefined/function</p>");
  });

  // Le verrou touche Function.prototype de tout le royaume : essayé dans un processus à part.
  test("constructeurs de fonction verrouillés : une chaîne construite ne rouvre pas Function, compiler marche encore", () => {
    const r = Bun.spawnSync(["bun", join(import.meta.dir, "aides/verrou-constructeurs.tsx")], { stdout: "pipe", stderr: "pipe" });
    const sortie = JSON.parse(r.stdout.toString() || "{}");
    expect(r.exitCode, r.stderr.toString()).toBe(0);
    expect(sortie).toEqual({
      fonction: "refusé", asynchrone: "refusé", generatrice: "refusé", generatriceAsynchrone: "refusé",
      nouvelleFonctionDuMoteur: 2, scene: expect.stringContaining("constructeur de fonction interdit"), idempotent: true,
      instanceOf: true,
    });
  });

  test("un échec de compilation est gardé : le même code relève la même erreur sans être réévalué", () => {
    viderCache();
    const mauvais = scene("return <p>{(null as any).x}</p>;").replace("export default", "export const pasDefaut =");
    let premiere = "";
    try { compiler(mauvais); } catch (e) { premiere = String((e as Error).message); }
    expect(premiere).toContain("export default");
    expect(() => compiler(mauvais)).toThrow(premiere);
  });

  test("bloquerFenetres : window.open lève une erreur claire", () => {
    const w = { open: () => ({}) } as unknown as Window;
    bloquerFenetres(w);
    expect(() => w.open("about:blank")).toThrow("nouvelle fenêtre interdite par le bac à sable");
    // Rappelée (React rejoue le rendu de Film après une erreur) : sans effet, sans erreur.
    expect(() => bloquerFenetres(w)).not.toThrow();
  });

  test("fermerEval pose une seconde CSP sans unsafe-eval, une seule fois, et seulement dans une page", () => {
    const poses: { httpEquiv: string; content: string }[] = [];
    const doc = { createElement: () => ({ httpEquiv: "", content: "" }), head: { appendChild: (m: { httpEquiv: string; content: string }) => poses.push(m) } };
    expect(fermerEval("'self'", undefined)).toBe(false);
    expect(fermerEval("'self'", doc as never)).toBe(true);
    expect(fermerEval("'self'", doc as never)).toBe(false);
    expect(poses).toEqual([{ httpEquiv: "Content-Security-Policy", content: "script-src 'self'" }]);
    expect(evalFerme()).toBe(true);
  });

  test("cache par code : le même code n'est compilé qu'une fois", () => {
    viderCache();
    const a = compiler(bonne);
    const b = compiler(bonne);
    expect(a).toBe(b);
    expect(tailleCache()).toBe(1);
  });
});

// Lot 1.3, retour du checker : les éléments du moteur (filigrane, sous-titres : data-ms) et les feuilles de style
// globales sont hors d'atteinte d'une scène ; les prototypes de l'incrustation du filigrane aussi.
describe("scènes « masque-filigrane »", () => {
  const dossier = join(import.meta.dir, "fixtures/scenes-masque-filigrane");
  const variantes = ["display", "opacity", "visibility", "clip-path", "transform", "z-index", "filter", "couleur", "overflow"];
  test("les neuf variantes qui visent la pastille sont refusées par le compilateur", () => {
    for (const v of variantes) {
      const e = verifier(require("node:fs").readFileSync(join(dossier, `${v}.tsx`), "utf8")).erreurs.join(" ; ");
      expect(e).toMatch(/éléments du moteur/);
      expect(e).toMatch(/feuille de style/);
    }
  });
  test("feuilles de style et prototypes de l'image refusés ; style en ligne permis", () => {
    const scene = (corps: string) => `export default function S() { ${corps} }`;
    expect(verifier(scene(`return <div style={{ opacity: 0.5 }}>ok</div>;`)).erreurs).toEqual([]);
    expect(verifier(scene(`return createElement("style", null, "x");`)).erreurs.join()).toMatch(/feuille de style/);
    for (const nom of ["CSSStyleSheet", "adoptedStyleSheets", "styleSheets", "insertRule", "OffscreenCanvas", "OffscreenCanvasRenderingContext2D", "CanvasRenderingContext2D", "VideoFrame", "transferControlToOffscreen"]) {
      expect(verifier(scene(`const x = ${nom}; return null;`)).erreurs.join()).toMatch(new RegExp(`identifiant interdit : ${nom}`));
    }
  });
  test("le contournement (balise et sélecteur assemblés à l'exécution) passe le filtre : c'est l'incrustation qui le tient", () => {
    expect(verifier(require("node:fs").readFileSync(join(dossier, "contournement.tsx"), "utf8")).erreurs).toEqual([]);
  });
});

// Troisième retour du checker : scènes « prototype-call » et variantes, qui visent l'incrustation du rendu web.
describe("scènes « prototype-call »", () => {
  const dossier = join(import.meta.dir, "fixtures/scenes-prototype");
  test("les six variantes en clair sont refusées par le compilateur", () => {
    const attendus: Record<string, RegExp> = {
      "prototype-call": /getPrototypeOf/, apply: /getPrototypeOf/, bind: /getPrototypeOf/, "reflect-apply": /Reflect.*defineProperty|defineProperty|Reflect/,
      "drawimage-2d": /CanvasRenderingContext2D/, offscreencanvas: /OffscreenCanvas/, "then-prototype": /prototype/,
    };
    for (const [n, motif] of Object.entries(attendus)) {
      const e = verifier(require("node:fs").readFileSync(join(dossier, `${n}.tsx`), "utf8")).erreurs.join(" ; ");
      expect(e).toMatch(motif);
    }
    for (const nom of ["getPrototypeOf", "setPrototypeOf", "defineProperty", "defineProperties", "getOwnPropertyDescriptor"]) {
      expect(verifier(`export default function S() { const x = Object.${nom}; return null; }`).erreurs.join()).toMatch(new RegExp(`identifiant interdit : ${nom}`));
    }
  });
  test("les contournements (noms assemblés, clés variables) passent le filtre : c'est l'incrustation hors de la page qui les tient", () => {
    expect(verifier(require("node:fs").readFileSync(join(dossier, "contournement.tsx"), "utf8")).erreurs).toEqual([]);
    expect(verifier(require("node:fs").readFileSync(join(dossier, "then-contournement.tsx"), "utf8")).erreurs).toEqual([]);
  });
});
