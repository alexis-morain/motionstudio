// Plan du site de la documentation, tiré de src/docs/plan.ts (celui des autres pages est écrit à la main dans public/).
import { adresse, PAGES, RELUE, SITE, type Langue } from "../docs/plan";

export const GET = () => {
  const urls = PAGES.flatMap((p) => (["fr", "en"] as Langue[]).map((l) => `  <url>
    <loc>${SITE}${adresse(p, l)}</loc>
    <lastmod>${RELUE}</lastmod>
    <xhtml:link rel="alternate" hreflang="fr" href="${SITE}${adresse(p, "fr")}"/>
    <xhtml:link rel="alternate" hreflang="en" href="${SITE}${adresse(p, "en")}"/>
  </url>`));
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls.join("\n")}
</urlset>
`, { headers: { "content-type": "application/xml; charset=utf-8" } });
};
