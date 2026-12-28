// Documentation : un fichier Markdown par page et par langue (src/content/docs/<langue>/<page>.md).
// L'ordre, les groupes et les adresses sont dans src/docs/plan.ts.
import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";

export const collections = {
  docs: defineCollection({
    loader: glob({ pattern: "**/*.md", base: "./src/content/docs", generateId: ({ entry }) => entry.replace(/\.md$/, "") }),
    schema: z.object({
      titre: z.string().max(70),
      court: z.string().max(34).optional(), // libellé du menu, si le titre est trop long
      description: z.string().min(50).max(170),
    }),
  }),
};
