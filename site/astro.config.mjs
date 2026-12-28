// Page publique de MotionStudio : sortie statique dans dist/, servie par le Worker de fichiers (wrangler.jsonc).
import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://motionstudio.morain.fr",
  output: "static",
  trailingSlash: "always",
  build: { format: "directory", inlineStylesheets: "auto" },
  devToolbar: { enabled: false },
  compressHTML: true,
  markdown: { shikiConfig: { theme: "vesper" } }, // code de la documentation (src/content/docs)
});
