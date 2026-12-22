// Fusibles d'Electron de l'app construite (retour du checker sur le lot 0.3) : l'app installée ne sert plus de Node
// (ELECTRON_RUN_AS_NODE, NODE_OPTIONS, --inspect), ne charge que son app.asar vérifiée, chiffre ses cookies.
// Lit l'app de app/sortie (après `bunx electron-builder`), ou MS_APP (chemin d'un MotionStudio.app) ; sauté sinon.
import { describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const APP = process.env.MS_APP ?? join(import.meta.dir, "../app/sortie/mac-arm64/MotionStudio.app");
const EXE = join(APP, "Contents/MacOS/MotionStudio");
const construite = process.platform === "darwin" && existsSync(EXE);

describe.skipIf(!construite)("fusibles de l'app construite", () => {
  test("RunAsNode, NODE_OPTIONS et --inspect coupés ; asar seul et vérifié ; cookies chiffrés", async () => {
    const { getCurrentFuseWire, FuseV1Options, FuseState } = await import("../app/node_modules/@electron/fuses/dist/index.js");
    const f = await getCurrentFuseWire(EXE) as Record<number, number>;
    expect(f[FuseV1Options.RunAsNode]).toBe(FuseState.DISABLE);
    expect(f[FuseV1Options.EnableNodeOptionsEnvironmentVariable]).toBe(FuseState.DISABLE);
    expect(f[FuseV1Options.EnableNodeCliInspectArguments]).toBe(FuseState.DISABLE);
    expect(f[FuseV1Options.EnableEmbeddedAsarIntegrityValidation]).toBe(FuseState.ENABLE);
    expect(f[FuseV1Options.OnlyLoadAppFromAsar]).toBe(FuseState.ENABLE);
    expect(f[FuseV1Options.EnableCookieEncryption]).toBe(FuseState.ENABLE);
  });

  test("ELECTRON_RUN_AS_NODE=1 n'exécute pas de JavaScript arbitraire : l'app démarre comme une app", async () => {
    const donnees = mkdtempSync(join(tmpdir(), "ms-fusibles-"));
    writeFileSync(join(donnees, "chrome.txt"), "/inexistant");
    try {
      const p = Bun.spawn([EXE, "-e", "console.log('NODE_' + 'ACTIF'); process.exit(0)"], {
        env: { ...process.env, ELECTRON_RUN_AS_NODE: "1", MS_DONNEES_APP: donnees }, stdout: "pipe", stderr: "pipe",
      });
      // Sortie lue au fil de l'eau : les processus de l'app gardent le tube ouvert après l'arrêt de l'app.
      let sortie = "";
      const decodeur = new TextDecoder();
      (async () => { for await (const m of p.stdout as unknown as AsyncIterable<Uint8Array>) sortie += decodeur.decode(m); })().catch(() => {});
      const fin = await Promise.race([p.exited.then(() => "sorti"), new Promise((r) => setTimeout(() => r("toujours lancée"), 6000))]);
      p.kill();
      await p.exited;
      expect(sortie).not.toContain("NODE_ACTIF");
      expect(fin).toBe("toujours lancée");
    } finally {
      rmSync(donnees, { recursive: true, force: true });
    }
  }, 20_000);
});
