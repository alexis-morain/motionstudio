// Valeurs de départ de « Nouveau film » : pures, d'après l'adresse de la page (lanceur de l'accueil) et la possibilité
// d'étudier un site. Sans étude possible (studio web sans service), « Un brief » remplace « Un site », et l'adresse
// saisie sur l'accueil est reprise dans le brief au lieu d'être perdue.
export type Source = "site" | "brief" | "article" | "marque";

export function departNouveau(depart: URLSearchParams | undefined, etudePossible: boolean): { source: Source; url: string; brief: string } {
  const voulue = depart?.get("source") ?? (depart?.get("marque") ? "marque" : "site");
  const source: Source = voulue === "brief" || voulue === "article" || voulue === "marque" || voulue === "site" ? voulue : "site";
  const url = depart?.get("url") ?? "";
  const brief = depart?.get("brief") ?? "";
  if (source === "site" && !etudePossible) {
    return { source: "brief", url: "", brief: url ? `Site : ${url}${brief ? `\n\n${brief}` : ""}` : brief };
  }
  return { source, url, brief };
}

// Galerie d'exemples (23/12) : « Créer un film comme celui-ci » pose aussi le format, la durée, la voix et le brief
// guidé. Une valeur hors des choix de la page est ignorée (la page garde son défaut).
const FORMATS = ["16:9", "4:5", "1:1", "9:16"];
const DUREES = ["auto", "15", "30", "45", "60", "90", "120"];
type Guide = { histoire: string; rythme: string; look: string; fin: string };

export function reglagesDepart(depart: URLSearchParams | undefined): { format: string | null; duree: string | null; voix: string | null; guide: Guide | null } {
  const f = depart?.get("format") ?? "", d = depart?.get("duree") ?? "", v = depart?.get("voix") ?? "";
  const guide: Guide = { histoire: depart?.get("histoire") ?? "", rythme: depart?.get("rythme") ?? "", look: depart?.get("look") ?? "", fin: depart?.get("fin") ?? "" };
  return {
    format: FORMATS.includes(f) ? f : null,
    duree: DUREES.includes(d) ? d : null,
    voix: /^(mac|gratuite|elevenlabs):\S/.test(v) ? v : null,
    guide: Object.values(guide).some((x) => x.trim()) ? guide : null,
  };
}
