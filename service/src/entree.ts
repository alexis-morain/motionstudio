// Point d'entrée du Worker : le service (index.ts) et la classe du conteneur de référence (lot W8), que Cloudflare
// attend exportée par le module principal. Les tests importent index.ts, qui ne dépend pas de cloudflare:workers.
export { ReferenceContainer } from "./conteneur";
export { default } from "./index";
