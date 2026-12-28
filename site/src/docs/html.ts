// Dernière passe sur le HTML d'une page de doc : typographie (jamais dans le code) et tableaux qui défilent seuls.
import { typo } from "../i18n/typo";

const HORS_TEXTE = /(<pre[\s\S]*?<\/pre>|<code[\s\S]*?<\/code>|<[^>]+>)/g;

export function finir(html: string, lang: "fr" | "en"): string {
  return html
    .split(HORS_TEXTE)
    .map((m, i) => (i % 2 ? m : typo(m.replace(/&#(39|x27);/gi, "'"), lang)))
    .join("")
    .replace(/<table>/g, '<div class="tableau" tabindex="0"><table>')
    .replace(/<\/table>/g, "</table></div>");
}
