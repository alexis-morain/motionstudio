// Dernière passe sur le HTML d'une page de doc : typographie (jamais dans le code) et tableaux qui défilent seuls,
// lien vers chaque titre.
import { typo } from "../i18n/typo";

const HORS_TEXTE = /(<pre[\s\S]*?<\/pre>|<code[\s\S]*?<\/code>|<[^>]+>)/g;

export function finir(html: string, lang: "fr" | "en"): string {
  return html
    .split(HORS_TEXTE)
    .map((m, i) => (i % 2 ? m : typo(m.replace(/&#(39|x27);/gi, "'"), lang)))
    .join("")
    .replace(/<(h[23]) id="([^"]+)">([\s\S]*?)<\/\1>/g, '<$1 id="$2">$3<a class="ancre" href="#$2" aria-hidden="true" tabindex="-1">#</a></$1>')
    .replace(/<table>/g, '<div class="tableau" tabindex="0"><table>')
    .replace(/<\/table>/g, "</table></div>");
}
