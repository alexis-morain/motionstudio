import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { join } from "node:path";
import { texteMarkdown } from "./texte-markdown.ts";
import { defineDuBuild } from "../scripts/constantes-publiques.ts";

// Interface du studio : construite dans ui/dist, servie par scripts/serveur.ts (bun scripts/ms.ts ui).
export default defineConfig({
  // Drapeau d'essai (MS_ESSAIS=1, lot W7 : faux Anthropic sur la boucle locale) et, en version publique
  // (MS_VERSION_PUBLIQUE=1), constante publique : échec avec MS_ESSAIS=1.
  define: defineDuBuild(),
  root: join(import.meta.dirname, "."),
  plugins: [texteMarkdown(), react()],
  build: { outDir: join(import.meta.dirname, "dist"), emptyOutDir: true, chunkSizeWarningLimit: 4000 },
  server: { fs: { allow: [join(import.meta.dirname, "..")] }, proxy: { "/api": "http://localhost:4317", "/media": "http://localhost:4317" } },
});
