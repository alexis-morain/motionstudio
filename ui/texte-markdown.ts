// KIT.md importé comme texte par src/prompts/libre.ts (`with { type: "text" }`, compris par Bun) : le studio construit
// les prompts dans la page en mode « clé du client » (lot W7). Greffon commun aux constructions du studio local et web.
import { readFileSync } from "node:fs";
import type { Plugin } from "vite";

export function texteMarkdown(): Plugin {
  return {
    name: "markdown-en-texte",
    load(id) {
      if (!id.split("?")[0].endsWith(".md")) return null;
      return `export default ${JSON.stringify(readFileSync(id.split("?")[0], "utf8"))};`;
    },
  };
}
