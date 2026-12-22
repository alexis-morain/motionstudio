// Compilateur protégé des scènes libres (lot 1.2). Le texte du site étudié entre dans le prompt qui fait écrire
// le code : une injection pourrait faire écrire du code réseau. Trois barrières :
// 1. `verifier` : imports limités à react, remotion et ms-kit ; identifiants dangereux refusés (dans le code et ses
//    chaînes) ; pas d'accès calculé par une chaîne assemblée (contournement du filtre) ; taille bornée.
// 2. `compiler` : sucrase (TS + JSX → CommonJS), puis exécution dans une fonction dont les paramètres masquent les
//    globaux dangereux ; `require` ne connaît que les modules permis.
// 3. Le code ne s'exécute que dans la page de rendu ou l'aperçu du studio, jamais dans le processus Bun.
// Risque résiduel connu : un filtre textuel ne voit pas tout ; il s'ajoute au masquage, il ne le remplace pas.
import { transform } from "sucrase";
import type { ComponentType } from "react";
import * as React from "react";
import * as JsxRuntime from "react/jsx-runtime";
import * as Remotion from "remotion";
import * as Kit from "./kit";

export const TAILLE_MAX = 60_000;
export const IMPORTS_PERMIS = ["react", "remotion", "ms-kit"] as const;

// Refusés partout dans le code (identifiants comme chaînes). `constructor` et `__proto__` ouvrent la voie au
// constructeur Function par la chaîne des prototypes ; les minuteurs acceptent une chaîne à évaluer.
export const IDENTIFIANTS_REFUSES = [
  "window", "document", "globalThis", "fetch", "XMLHttpRequest", "WebSocket", "EventSource", "eval", "Function", "localStorage",
  "sessionStorage", "indexedDB", "process", "require", "constructor", "__proto__", "prototype", "navigator", "location",
  "setTimeout", "setInterval", "importScripts", "Reflect", "Proxy", "Worker", "SharedWorker", "postMessage", "caches", "cookie",
  // Lot 0.4 : de l'élément du DOM à la fenêtre, HTML injecté (gestionnaires en ligne), WebRTC (passe à côté du
  // proxy), WebAssembly, internes de Remotion (ils rendent des éléments du DOM), balise d'envoi.
  "ownerDocument", "defaultView", "getRootNode", "contentWindow", "contentDocument", "dangerouslySetInnerHTML", "innerHTML",
  "outerHTML", "insertAdjacentHTML", "srcdoc", "RTCPeerConnection", "WebAssembly", "Internals", "sendBeacon",
  // Lot 1.3 (retour du checker) : feuilles de style globales, et l'image du rendu web (canevas, VideoFrame) où le
  // filigrane du forfait gratuit est posé.
  "CSSStyleSheet", "adoptedStyleSheets", "styleSheets", "insertRule", "OffscreenCanvas", "OffscreenCanvasRenderingContext2D",
  "CanvasRenderingContext2D", "VideoFrame", "transferControlToOffscreen",
  // Retour du checker (8/12, scène « prototype-call ») : pas d'accès aux prototypes ni de redéfinition de propriétés.
  "getPrototypeOf", "setPrototypeOf", "defineProperty", "defineProperties", "getOwnPropertyDescriptor", "getOwnPropertyDescriptors",
] as const;

// Masqués à l'exécution en plus des refusés (des noms trop courants pour être refusés dans le texte : `top` est
// aussi une propriété CSS, `parent` un nom de variable).
const MASQUES = [...IDENTIFIANTS_REFUSES.filter((n) => n !== "require"), "self", "frames", "opener", "parent", "top"];

// Verrou des constructeurs de fonction (lot 0.4). Le filtre textuel ne voit pas une clé construite
// (`(() => 0)[["con", "structor"].join("")]`) ; ce verrou ferme la porte à l'exécution : la propriété `constructor`
// des quatre prototypes de fonction renvoie une fonction qui lève une erreur claire. `new Function` du moteur passe
// par le global `Function`, pas par le prototype : il marche encore. Posé dans la page (rendu, aperçu, bac à sable
// du studio) avant la première scène, une fois.
export const MESSAGE_CONSTRUCTEUR = "constructeur de fonction interdit dans une scène libre";
let verrouille = false;
export function verrouillerConstructeurs() {
  if (verrouille) return;
  const refus = function () { throw new Error(MESSAGE_CONSTRUCTEUR); };
  for (const f of [function () { /* */ }, async function () { /* */ }, function* () { /* */ }, async function* () { /* */ }]) {
    Object.defineProperty(Object.getPrototypeOf(f), "constructor", { value: refus, writable: false, configurable: false, enumerable: false });
  }
  verrouille = true;
}

// Attributs JSX qui portent du texte affiché (pour signaler le texte en dur) ; les autres sont des réglages.
const ATTRIBUTS_REGLAGES = new Set([
  "style", "className", "key", "src", "href", "id", "ton", "cote", "icone", "fill", "stroke", "d", "viewBox", "strokeLinecap",
  "strokeLinejoin", "transform", "direction", "mode", "role", "type", "aria-hidden", "layout", "objectFit", "image", "capture",
]);

export type Verification = { erreurs: string[]; texteEnDur: string[] };

const echapper = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const sansCommentaires = (code: string) => code.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");

function transpiler(code: string): string {
  return transform(code, { transforms: ["typescript", "jsx", "imports"], jsxRuntime: "automatic", production: true }).code;
}

// Texte affiché écrit dans le code : texte entre balises JSX et attributs textuels (`texte="…"`). Une scène qui
// en contient ne peut pas être rhabillée pour une autre marque (bibliothèque, lot 1.5).
function texteEnDur(code: string): string[] {
  const trouves: string[] = [];
  const balises = /(<[A-Za-z][\w.]*(?:\s[^<>]*?)?>|<\/[\w.]*>|\/>)([^<>{}]*)/g;
  for (const m of code.matchAll(balises)) {
    const t = m[2].trim();
    // Après un élément dans une expression (`ok ? <A /> : null`, `<A />).filter(…)`, `&& <A /> || x`) : du code.
    if (/^[:?)\];&|]/.test(t)) continue;
    if (/\p{L}/u.test(t) && !m[1].startsWith("<svg")) trouves.push(t.replace(/\s+/g, " "));
  }
  for (const m of code.matchAll(/\s([a-zA-Z][\w-]*)=(["'])([^"'\n]*)\2/g)) {
    const [, nom, , valeur] = m;
    if (ATTRIBUTS_REGLAGES.has(nom) || nom.startsWith("data-") || !/\p{L}/u.test(valeur)) continue;
    if (nom === "nom" && (Kit.ICONES as readonly string[]).includes(valeur)) continue;
    trouves.push(valeur.trim());
  }
  return trouves;
}

export function verifier(code: string): Verification {
  const erreurs: string[] = [];
  if (code.length > TAILLE_MAX) erreurs.push(`code trop long : ${code.length} caractères, ${TAILLE_MAX} au plus`);
  try {
    transpiler(code);
  } catch (e) {
    erreurs.push(`erreur de syntaxe : ${String((e as Error).message ?? e).split("\n")[0]}`);
  }
  const net = sansCommentaires(code);
  for (const m of net.matchAll(/\bimport\s+(?:[^"'`;]*?\s+from\s+)?["']([^"']+)["']/g)) {
    if (!(IMPORTS_PERMIS as readonly string[]).includes(m[1])) erreurs.push(`import interdit : « ${m[1]} » (seuls ${IMPORTS_PERMIS.join(", ")})`);
  }
  if (/\bimport\s*\(/.test(net)) erreurs.push("import( dynamique interdit");
  for (const nom of IDENTIFIANTS_REFUSES) {
    if (new RegExp(`(^|[^\\w$])${echapper(nom)}(?![\\w$])`).test(net)) erreurs.push(`identifiant interdit : ${nom}`);
  }
  if (/\[\s*(["'`])[^\]]*?\1\s*\+/.test(net) || /\[\s*`[^`\]]*\$\{/.test(net)) {
    erreurs.push("accès calculé par une chaîne assemblée interdit (écris la propriété en clair)");
  }
  // Éléments du moteur (filigrane, pastille des sous-titres) : une scène ne les vise pas, ni par sélecteur ni par attribut.
  if (/data-ms/i.test(net)) erreurs.push("éléments du moteur (data-ms) hors d'atteinte des scènes");
  // Feuille de style globale (balise style) : elle viserait tout le film ; une scène se met en forme par style en ligne.
  if (/<\s*style[\s>]/i.test(net) || /createElement\s*\(\s*["'`]style["'`]/i.test(net)) erreurs.push("feuille de style globale interdite (balise style) : style en ligne seulement");
  if (!/\bexport\s+default\b/.test(net)) erreurs.push("export default manquant : la scène est le composant exporté par défaut");
  return { erreurs, texteEnDur: texteEnDur(net) };
}

// Fermeture de l'évaluation (lot 0.4, retour du checker). Le compilateur a besoin de `new Function` (la CSP de la
// page porte 'unsafe-eval') ; une fois les scènes du film compilées, une seconde CSP sans 'unsafe-eval' est posée dans
// la page : eval, Function et minuteurs à chaîne ne servent plus, ni ceux de la fenêtre atteinte par le DOM, ni ceux
// d'une iframe créée ensuite (elle hérite des deux politiques, qui se cumulent). `scripts` : la source des scripts
// encore permis (« 'self' » au rendu, l'adresse du script du cadre dans le studio).
let ferme = false;
export const evalFerme = () => ferme;
export function fermerEval(scripts: string, doc: Pick<Document, "createElement" | "head"> | undefined = typeof document === "undefined" ? undefined : document): boolean {
  if (ferme || !doc) return false;
  const m = doc.createElement("meta");
  m.httpEquiv = "Content-Security-Policy";
  m.content = `script-src ${scripts}`;
  doc.head.appendChild(m);
  ferme = true;
  return true;
}

// window.open de la page lève une erreur claire (rapportée à la boucle d'écriture) ; Chrome de rendu bloque en plus
// toute nouvelle fenêtre (--block-new-web-contents, src/rendu/bac-a-sable.ts), y compris depuis une iframe neuve.
export const MESSAGE_FENETRE = "nouvelle fenêtre interdite par le bac à sable";
const FENETRES_BLOQUEES = Symbol("ms-fenetres-bloquees");
export function bloquerFenetres(w: Window | undefined = typeof window === "undefined" ? undefined : window) {
  // Une fois par fenêtre : React peut rejouer le rendu de Film (après une erreur de scène) et rappeler ceci.
  if (!w || (w as unknown as Record<symbol, boolean>)[FENETRES_BLOQUEES]) return;
  Object.defineProperty(w, FENETRES_BLOQUEES, { value: true });
  Object.defineProperty(w, "open", { value: () => { throw new Error(MESSAGE_FENETRE); }, writable: false, configurable: false });
}

export type Modules = Record<string, unknown>;
// Remotion sans `Internals` : ses fonctions internes rendent des éléments du DOM, donc la fenêtre.
const { Internals: _internes, ...RemotionPublic } = Remotion;
const MODULES: Modules = { react: React, "react/jsx-runtime": JsxRuntime, remotion: RemotionPublic, "ms-kit": Kit };

export type SceneCompilee = ComponentType<{ duree: number; props: Record<string, unknown> }>;
const cache = new Map<string, SceneCompilee>();
// Échecs gardés aussi : après fermerEval, recompiler un code refusé ne doit pas tenter une nouvelle évaluation.
const echecs = new Map<string, Error>();
export const viderCache = () => { cache.clear(); echecs.clear(); };
export const tailleCache = () => cache.size;

export function compiler(code: string, options: { verifie?: boolean; modules?: Modules } = {}): SceneCompilee {
  const dejaFait = cache.get(code);
  if (dejaFait) return dejaFait;
  const echec = echecs.get(code);
  if (echec) throw echec;
  try {
    return compilerNeuf(code, options);
  } catch (e) {
    echecs.set(code, e instanceof Error ? e : new Error(String(e)));
    throw e;
  }
}

function compilerNeuf(code: string, options: { verifie?: boolean; modules?: Modules }): SceneCompilee {
  if (options.verifie !== false) {
    const v = verifier(code);
    if (v.erreurs.length) throw new Error(`scène libre refusée : ${v.erreurs.join(" ; ")}`);
  }
  const modules = options.modules ?? MODULES;
  // Dans une page (rendu, aperçu, bac à sable), jamais dans le processus Bun (les tests le posent à part).
  if (typeof document !== "undefined") verrouillerConstructeurs();
  const js = transpiler(code);
  const module = { exports: {} as Record<string, unknown> };
  const requis = (nom: string) => {
    if (!(nom in modules)) throw new Error(`module interdit : ${nom}`);
    return modules[nom];
  };
  // Fonction externe non stricte (ses paramètres peuvent s'appeler eval), code de la scène strict à l'intérieur.
  const executer = new Function("require", "module", "exports", ...MASQUES, `return (function () {\n${js}\n})();`);
  executer(requis, module, module.exports, ...MASQUES.map(() => undefined));
  const composant = module.exports.default;
  if (typeof composant !== "function") throw new Error("scène libre : l'export par défaut n'est pas un composant");
  cache.set(code, composant as SceneCompilee);
  return composant as SceneCompilee;
}
