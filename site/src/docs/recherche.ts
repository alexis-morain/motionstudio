// Index de recherche : une entrée par section (titre de page, titre de section, texte), lu par la page au premier usage.
import { getEntry, render } from "astro:content";
import { typo } from "../i18n/typo";
import { adresse, PAGES, type Langue } from "./plan";

// Un tableau se lit ligne par ligne, sans son en-tête : « MS_LINT : 0 éteint le contrôle, actif. »
const enPhrases = (md: string) => md
  .replace(/^\|.*\|\n(?=\|[\s:|-]+\|$)/gm, "").replace(/^\|[\s:|-]+\|$/gm, "")
  .replace(/^\|(.*)\|$/gm, (_, l: string) => {
    const [tete, ...suite] = l.split("|").map((c) => c.trim()).filter(Boolean);
    return `${tete}${suite.length ? ` : ${suite.join(", ")}` : ""}.`.replace(/\.\.$/, ".");
  });
const enTexte = (md: string) => enPhrases(md).replace(/^```\w*$/gm, " ")
  .replace(/<[^>]+>/g, " ").replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
  .replace(/`/g, "").replace(/[*|>#]/g, " ").replace(/\s+/g, " ").trim();

export async function indexer(l: Langue): Promise<Response> {
  const entrees: { p: string; s: string; u: string; t: string }[] = [];
  for (const page of PAGES) {
    const e = (await getEntry("docs", `${l}/${page.id}`))!;
    const { headings } = await render(e);
    // Un « # » dans un bloc de code n'est pas un titre : les blocs sont neutralisés avant de couper.
    const corps = (e.body ?? "").replace(/^```[\s\S]*?^```/gm, (b) => b.replace(/^#/gm, " "));
    const [intro, ...sections] = corps.split(/^#{2,3} .*$/m);
    const titres = headings.filter((h) => h.depth === 2 || h.depth === 3);
    if (titres.length !== sections.length) throw new Error(`index de recherche : ${e.id}, ${titres.length} titres pour ${sections.length} sections`);
    const p = typo(e.data.titre, l), u = adresse(page, l);
    entrees.push({ p, s: "", u, t: `${e.data.description} ${enTexte(intro)}` });
    sections.forEach((s, i) => entrees.push({ p, s: typo(titres[i].text, l), u: `${u}#${titres[i].slug}`, t: enTexte(s) }));
  }
  return new Response(JSON.stringify(entrees), { headers: { "content-type": "application/json; charset=utf-8" } });
}
