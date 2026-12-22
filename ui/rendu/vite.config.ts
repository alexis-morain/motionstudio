import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { join } from "node:path";
import { defineDuBuild } from "../../scripts/constantes-publiques.ts";

// Page de rendu dans le navigateur (lot W2) : construite dans ui/rendu/dist (hors git) par src/rendu/rendre-web.ts,
// servie avec le dossier du film par un serveur local, pilotée par Playwright.
export default defineConfig({
  root: import.meta.dirname,
  base: "./",
  plugins: [react()],
  define: defineDuBuild(), // version publique : constante publique (scripts/constantes-publiques.ts)
  logLevel: "warn",
  cacheDir: join(import.meta.dirname, "../../node_modules/.vite-rendu"),
  build: { outDir: join(import.meta.dirname, "dist"), emptyOutDir: true, chunkSizeWarningLimit: 8000, target: "es2022" },
});
