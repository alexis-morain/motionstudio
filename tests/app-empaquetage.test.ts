import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { constantesApp, dependancesDuMoteur, fichiersDeLaComposition, liensRelatifs, RETIRES_APRES_INSTALLATION } from "../app/empaquetage";

const RACINE = join(import.meta.dir, "..");

// Lot 0.3 : ce que l'app livre du moteur. Le moteur est regroupé et minifié (scripts/ms.js) ; seules les sources de la
// composition partent en clair, parce que le moteur serveur (secours) les assemble par webpack au rendu.
describe("empaquetage du moteur", () => {
  test("sources de la composition : le film et ses scènes, ni les prompts, ni Claude, ni le serveur", () => {
    const f = fichiersDeLaComposition(RACINE);
    expect(f).toContain("src/index.ts");
    expect(f).toContain("src/film/Film.tsx");
    expect(f.some((x) => x.startsWith("src/scenes/"))).toBe(true);
    expect(f.filter((x) => /^src\/(prompts|claude|serveur)\//.test(x))).toEqual([]);
    expect(f.every((x) => !x.includes(".."))).toBe(true);
  });

  test("dépendances de production du moteur : sans ce qui ne sert qu'à construire l'interface", () => {
    const d = dependancesDuMoteur({ "@remotion/renderer": "4.0.549", "@remotion/player": "4.0.549", "@remotion/cli": "^4", "@remotion/web-renderer": "4.0.549", "@remotion/google-fonts": "^4", "@remotion/whisper-webgpu": "4.0.549", playwright: "1.61.1", zod: "^4" });
    expect(d).toEqual({ "@remotion/renderer": "4.0.549", playwright: "1.61.1", zod: "^4" });
  });

  // 23/12 : le binaire Claude Code n'est jamais redistribué ; l'app le télécharge chez Anthropic, sur un clic.
  test("Claude Agent SDK livré sans le binaire Claude Code ni @anthropic-ai/sdk, que sdk.mjs n'importe pas", () => {
    for (const n of ["claude-agent-sdk-darwin-arm64", "claude-agent-sdk-win32-x64", "claude-agent-sdk-linux-x64-musl", "sdk"]) expect(`@anthropic-ai/${n}`).toMatch(RETIRES_APRES_INSTALLATION);
    for (const n of ["@anthropic-ai/claude-agent-sdk", "@modelcontextprotocol/sdk"]) expect(n).not.toMatch(RETIRES_APRES_INSTALLATION);
    const imports = new Bun.Transpiler({ loader: "js" }).scanImports(readFileSync(join(RACINE, "node_modules/@anthropic-ai/claude-agent-sdk/sdk.mjs"), "utf8").replace(/^#!.*/, "")).map((i) => i.path);
    expect(imports.length).toBeGreaterThan(0);
    expect(imports.filter((p) => p.startsWith("@anthropic-ai/sdk"))).toEqual([]);
  });
});

// L'app est TOUJOURS une version publique (bac à sable des scènes libres, essais refusés) et ne demande plus aucune clé :
// le rendu est libre, sans filigrane ni limite.
describe("constantes de construction de l'app", () => {
  test("version publique sans clé : la constante et le drapeau d'essai, rien d'autre", () => {
    const c = constantesApp({});
    expect(c.define).toEqual({ __MS_APP_PUBLIQUE__: "true", __MS_ESSAIS__: "false" });
    expect(c.env).toEqual({ MS_VERSION_PUBLIQUE: "1" });
  });
  test("une ancienne variable de clé n'est plus lue ; le drapeau d'essai est refusé", () => {
    expect(constantesApp({ MS_FORFAIT_CLE_PRODUCTION: "pas-une-cle" }).env).toEqual({ MS_VERSION_PUBLIQUE: "1" });
    expect(() => constantesApp({ MS_ESSAIS: "1" })).toThrow(/MS_ESSAIS/);
  });
});

// Régression du 13/12 : sous le runtime renforcé, dyld refuse les bibliothèques chargées par chemin relatif ; le ffmpeg du
// compositeur de Remotion (moteur serveur, secours) les lie ainsi et s'arrêtait (SIGABRT, « relative path not allowed
// in hardened program »). construire.ts les relie à @loader_path avant la signature.
describe("liens des bibliothèques du moteur (Mac)", () => {
  test("seuls les noms relatifs sont repris, vers @loader_path", () => {
    const otool = `/x/ffmpeg:
\tlibavdevice.dylib (compatibility version 61.0.0, current version 61.3.100)
\tlibavutil.dylib (compatibility version 59.0.0, current version 59.39.100)
\t/System/Library/Frameworks/Foundation.framework/Versions/C/Foundation (compatibility version 300.0.0)
\t@rpath/libdeja.dylib (compatibility version 1.0.0)
\t/usr/lib/libSystem.B.dylib (compatibility version 1.0.0)`;
    expect(liensRelatifs(otool)).toEqual(["libavdevice.dylib", "libavutil.dylib"]);
  });
});
