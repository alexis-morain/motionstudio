// Une app graphique macOS reçoit un PATH minimal (/usr/bin:/bin:/usr/sbin:/sbin) : ni Homebrew, ni ~/.local/bin où
// s'installe Claude Code. L'app lit le PATH du shell de connexion de l'utilisateur, une fois, pour les modes
// « Claude Code de l'utilisateur » et MCP (Windows : le PATH de la session suffit).
const MARQUE = "__MS_PATH__";

export const commandeCheminDeConnexion = (shell: string) => [shell, "-ilc", `printf "${MARQUE}%s${MARQUE}" "$PATH"`];

export function cheminDeConnexion(sortie: string, actuel: string): string {
  const m = sortie.match(new RegExp(`${MARQUE}(.*?)${MARQUE}`, "s"));
  if (!m || !m[1].trim()) return actuel;
  const vus = new Set<string>();
  return [...m[1].split(":"), ...actuel.split(":")].filter((d) => d && !vus.has(d) && vus.add(d)).join(":");
}
