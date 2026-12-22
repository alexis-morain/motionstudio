import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { texteMarkdown } from "../texte-markdown.ts";
import { CHEMIN_CADRE, PAGE_CADRE, politiqueCadre } from "../../src/libre/protocole-cadre.ts";
import { CHEMIN_RENDU_ISOLE, POLITIQUE_STUDIO, politiqueRenduIsole } from "../../src/web/protocole-rendu.ts";
import { defineDuBuild } from "../../scripts/constantes-publiques.ts";

// Studio web (lot W3) : le studio de ui/src, sans serveur applicatif. Construit dans ui/web/dist par
// `bun scripts/studio-web.ts` (avec le service worker, le cadre des scènes libres et les bruitages), servi en fichiers
// statiques par `vite preview` (port 4320). Les pages des deux cadres (scène libre de l'aperçu, rendu isolé) demandent
// un en-tête (leur CSP).
function cadre(): Plugin {
  const servir = (req: { url?: string; headers: Record<string, string | string[] | undefined> }, res: { setHeader: (k: string, v: string) => void; end: (b: string) => void }, suite: () => void) => {
    const chemin = req.url?.split("?")[0];
    // Cadre du rendu isolé (retour du checker) : la page de rendu, sans origine, avec sa CSP.
    if (chemin === CHEMIN_RENDU_ISOLE || chemin === `${CHEMIN_RENDU_ISOLE}index.html`) {
      res.setHeader("content-type", "text/html; charset=utf-8");
      res.setHeader("content-security-policy", politiqueRenduIsole(`http://${req.headers.host}`));
      res.setHeader("x-content-type-options", "nosniff");
      res.setHeader("referrer-policy", "no-referrer");
      res.setHeader("cache-control", "no-cache");
      return res.end(readFileSync(join(import.meta.dirname, "dist/rendu/index.html"), "utf8"));
    }
    // Page du studio (lot W6, retour du checker) : pas d'encadrement par un autre site, pas de <base> ni de formulaire
    // vers ailleurs. Rien d'autre n'est restreint ici (scripts, connexions : le service peut être d'une autre origine).
    if (chemin === "/" || chemin === "/index.html") {
      res.setHeader("content-security-policy", POLITIQUE_STUDIO);
      return suite();
    }
    if (chemin !== CHEMIN_CADRE) return suite();
    const origine = `http://${req.headers.host}`;
    res.setHeader("content-type", "text/html; charset=utf-8");
    res.setHeader("content-security-policy", politiqueCadre(origine));
    res.setHeader("x-content-type-options", "nosniff");
    res.setHeader("referrer-policy", "no-referrer");
    res.end(PAGE_CADRE);
  };
  return {
    name: "cadre-scenes-libres",
    configureServer: (s) => { s.middlewares.use(servir as never); },
    configurePreviewServer: (s) => { s.middlewares.use(servir as never); },
  };
}

export default defineConfig({
  // Drapeau d'essai (MS_ESSAIS=1, lot W7 : faux Anthropic sur la boucle locale) et, en version publique
  // (MS_VERSION_PUBLIQUE=1), constante publique : échec avec MS_ESSAIS=1.
  define: defineDuBuild(),
  root: import.meta.dirname,
  // Police de l'interface (Figtree), la même que le studio local.
  publicDir: join(import.meta.dirname, "../public"),
  plugins: [texteMarkdown(), cadre(), react()],
  logLevel: "warn",
  cacheDir: join(import.meta.dirname, "../../node_modules/.vite-studio-web"),
  build: { outDir: join(import.meta.dirname, "dist"), emptyOutDir: true, chunkSizeWarningLimit: 8000, target: "es2022" },
  // Fichiers lisibles par le cadre du rendu isolé (origine opaque : ses scripts de module sont des requêtes CORS).
  preview: { port: 4320, strictPort: true, host: "127.0.0.1", headers: { "access-control-allow-origin": "*" } },
  server: { port: 4321, strictPort: true, host: "127.0.0.1", fs: { allow: [join(import.meta.dirname, "../..")] } },
});
