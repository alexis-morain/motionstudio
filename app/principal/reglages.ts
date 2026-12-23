// Réglages du modèle dans l'app, quatre modes :
// - cli-client : « Abonnement Claude (Pro, Max) par Claude Code » : le moteur lance Claude Code (celui de la machine, ou
//                celui que l'app installe sur un clic), connecté par l'utilisateur (« Fonctionne avec Claude Code »).
// - chatgpt    : « Abonnement ChatGPT (Plus, Pro) » : connexion officielle « Sign in with ChatGPT », jetons chiffrés par
//                safeStorage dans le processus principal, que le moteur lui demande par le pont local (jamais le refresh token).
// - cle        : « Clé API » d'un fournisseur du catalogue (Anthropic par défaut), une clé par fournisseur chiffrée par
//                safeStorage (Trousseau macOS, DPAPI Windows), passée au seul moteur local (MS_CLE_<ID>), jamais à un service.
// - mcp        : le Claude Code (ou Claude Desktop) de l'utilisateur pilote l'app par le serveur MCP du moteur.
// Le mode par défaut est cli-client si Claude Code est trouvé (machine ou app), sinon cle. Aucun compte n'est nécessaire.
// Service facultatif : pour qui héberge le sien (service/), une adresse et une session (lien de connexion par mail). La
// session sort vers le moteur dans tous les modes (envService) : sauvegarde, partage, étude en ligne, médias générés ; le
// moteur la retire de l'environnement du Claude Code de l'utilisateur. Sans service réglé, rien ne part nulle part.
import { contientCle } from "../../src/claude/garde-cle";
import { CATALOGUE, fournisseurDe, origineAutorisee } from "../../src/claude/fournisseurs";
/** Aucun service par défaut : l'utilisateur en règle un lui-même s'il en héberge un. */
export const SERVICE_PAR_DEFAUT = "";
export const MODES = ["cli-client", "chatgpt", "cle", "mcp"] as const;
export type Mode = (typeof MODES)[number];
// Fournisseur de la clé API : identifiant du catalogue, adresse (compatible, Ollama, LM Studio), modèles des deux niveaux.
export type ReglageFournisseur = { id: string; url?: string; standard?: string; fort?: string };
export type ReglageChatgpt = { standard?: string; fort?: string };
export type Reglages = { mode: Mode; service: string; fournisseur?: ReglageFournisseur; chatgpt?: ReglageChatgpt };
// cle : la clé Anthropic (fichier historique) ; cles : une clé par fournisseur ; chatgptConnecte : un compte ChatGPT est connecté.
export type Secrets = { cle?: string; cles?: Record<string, string>; session?: string; chatgptConnecte?: boolean };

const texteCourt = (x: unknown) => (typeof x === "string" && x.trim() && x.length <= 160 && !/\s/.test(x.trim()) && !contientCle(x) ? x.trim() : undefined);
// Une adresse de serveur : https, ou http vers la machine ou le réseau local ; celle des fournisseurs fixes est refusée.
function adresseValide(id: string, url: unknown): string | undefined {
  const f = fournisseurDe(id);
  if (!f || typeof url !== "string" || !url.trim()) return undefined;
  const u = url.trim().replace(/\/$/, "");
  if (f.urlBase && !f.local) return undefined;
  return origineAutorisee(f, `${u}/chat/completions`, f.local ? undefined : u) ? u : undefined;
}
function lireFournisseur(brut: unknown): ReglageFournisseur | undefined {
  const b = (brut && typeof brut === "object" ? brut : null) as Record<string, unknown> | null;
  const id = typeof b?.id === "string" ? b.id : "";
  if (!b || !CATALOGUE.some((f) => f.id === id)) return undefined;
  const url = adresseValide(id, b.url);
  const standard = texteCourt(b.standard);
  const fort = texteCourt(b.fort);
  return { id, ...(url ? { url } : {}), ...(standard ? { standard } : {}), ...(fort ? { fort } : {}) };
}

/** `claudeCode` : Claude Code est détecté sur la machine (mode par défaut cli-client, sinon cle). Un ancien mode inconnu (« credits ») retombe sur le défaut. */
export function lireReglages(brut: unknown, o: { claudeCode?: boolean } = {}): Reglages {
  const b = (brut && typeof brut === "object" ? brut : {}) as Record<string, unknown>;
  const mode = (MODES as readonly string[]).includes(String(b.mode)) ? (b.mode as Mode) : o.claudeCode ? "cli-client" : "cle";
  const service = typeof b.service === "string" && /^https?:\/\/\S+$/.test(b.service) ? b.service.replace(/\/$/, "") : SERVICE_PAR_DEFAUT;
  const fournisseur = lireFournisseur(b.fournisseur);
  const c = (b.chatgpt && typeof b.chatgpt === "object" ? b.chatgpt : null) as Record<string, unknown> | null;
  const standard = texteCourt(c?.standard);
  const fort = texteCourt(c?.fort);
  const chatgpt = standard || fort ? { ...(standard ? { standard } : {}), ...(fort ? { fort } : {}) } : undefined;
  return { mode, service, ...(fournisseur ? { fournisseur } : {}), ...(chatgpt ? { chatgpt } : {}) };
}

export function envClaude(r: Reglages, s: Secrets): Record<string, string> {
  switch (r.mode) {
    case "cle": {
      const f = r.fournisseur ?? { id: "anthropic" };
      const cle = f.id === "anthropic" ? s.cles?.anthropic ?? s.cle : s.cles?.[f.id];
      // Anthropic sans modèle choisi : la branche « cle » d'avant, inchangée. Sinon la branche « fournisseur ».
      if (f.id === "anthropic" && !f.standard && !f.fort) return { MS_CLAUDE: "cle", ...(cle ? { MS_CLE_ANTHROPIC: cle } : {}) };
      // Seule la clé du fournisseur choisi part au moteur, sous son nom MS_CLE_<ID>.
      return {
        MS_CLAUDE: "fournisseur", MS_FOURNISSEUR: f.id, ...(cle ? { [`MS_CLE_${f.id.toUpperCase()}`]: cle } : {}),
        ...(f.url ? { MS_FOURNISSEUR_URL: f.url } : {}), ...(f.standard ? { MS_MODELE_STANDARD: f.standard } : {}), ...(f.fort ? { MS_MODELE_FORT: f.fort } : {}),
      };
    }
    case "chatgpt": return {
      MS_CLAUDE: "chatgpt", ...(s.chatgptConnecte ? { MS_CHATGPT_PONT: "1" } : {}),
      ...(r.chatgpt?.standard ? { MS_MODELE_STANDARD: r.chatgpt.standard } : {}), ...(r.chatgpt?.fort ? { MS_MODELE_FORT: r.chatgpt.fort } : {}),
    };
    case "mcp": return { MS_CLAUDE: "mcp" };
    case "cli-client": return { MS_CLAUDE: "cli-client" };
  }
}

/** Service facultatif (médias générés, sauvegarde, partage, étude en ligne) : adresse et session, dans tous les modes, si l'app est connectée. */
export function envService(r: Reglages, s: Secrets): Record<string, string> {
  return r.service && s.session ? { MS_WORKER_URL: r.service, MS_WORKER_JETON: s.session } : {};
}

// Secret chiffré par safeStorage (Trousseau macOS, DPAPI Windows). Une app reconstruite avec une autre signature (ad
// hoc, tant qu'il n'y a pas de Developer ID) n'a plus accès à l'élément du Trousseau : le secret est alors illisible et
// l'utilisateur doit le ressaisir ; on le lui dit au lieu d'échouer sans un mot.
export type EtatSecret = { valeur?: string; illisible?: boolean };
export function lireSecretChiffre(contenu: Buffer | null, dechiffrer: (b: Buffer) => string, chiffrementDisponible: boolean): EtatSecret {
  if (!contenu) return {};
  if (!chiffrementDisponible) return { illisible: true };
  try { return { valeur: dechiffrer(contenu) }; } catch { return { illisible: true }; }
}
export const MESSAGE_CLE_ILLISIBLE = "Une clé est enregistrée mais n'est plus lisible depuis la mise à jour de l'app (le Trousseau ne la lui rend plus) : elle est à ressaisir.";

/** Texte montré quand le service refuse une demande de connexion : le sien (trop de demandes, adresse invalide…), sinon le code HTTP. */
export function messageConnexionRefusee(statut: number, corps: unknown): string {
  const m = (corps as { erreur?: { message?: unknown } } | null)?.erreur?.message;
  return typeof m === "string" && m.trim() ? m.trim().slice(0, 300) : `connexion refusée (${statut})`;
}
