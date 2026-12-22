// Réglages de Claude dans l'app, trois modes :
// - cle        : la clé API Anthropic de l'utilisateur, gardée chiffrée par safeStorage (Trousseau macOS, DPAPI Windows),
//                passée au seul moteur local, jamais à un service.
// - cli-client : le moteur lance le Claude Code que l'utilisateur a installé et connecté (« Fonctionne avec Claude Code »).
// - mcp        : le Claude Code (ou Claude Desktop) de l'utilisateur pilote l'app par le serveur MCP du moteur.
// Le mode par défaut est cli-client si Claude Code est détecté sur la machine, sinon cle. Aucun compte n'est nécessaire.
// Service facultatif : pour qui héberge le sien (service/), une adresse et une session (lien de connexion par mail). La
// session sort vers le moteur dans tous les modes (envService) : sauvegarde, partage, étude en ligne, médias générés ; le
// moteur la retire de l'environnement du Claude Code de l'utilisateur. Sans service réglé, rien ne part nulle part.
/** Aucun service par défaut : l'utilisateur en règle un lui-même s'il en héberge un. */
export const SERVICE_PAR_DEFAUT = "";
export const MODES = ["cle", "mcp", "cli-client"] as const;
export type Mode = (typeof MODES)[number];
export type Reglages = { mode: Mode; service: string };
export type Secrets = { cle?: string; session?: string };

/** `claudeCode` : Claude Code est détecté sur la machine (mode par défaut cli-client, sinon cle). Un ancien mode inconnu (« credits ») retombe sur le défaut. */
export function lireReglages(brut: unknown, o: { claudeCode?: boolean } = {}): Reglages {
  const b = (brut && typeof brut === "object" ? brut : {}) as Record<string, unknown>;
  const mode = (MODES as readonly string[]).includes(String(b.mode)) ? (b.mode as Mode) : o.claudeCode ? "cli-client" : "cle";
  const service = typeof b.service === "string" && /^https?:\/\/\S+$/.test(b.service) ? b.service.replace(/\/$/, "") : SERVICE_PAR_DEFAUT;
  return { mode, service };
}

export function envClaude(r: Reglages, s: Secrets): Record<string, string> {
  switch (r.mode) {
    case "cle": return { MS_CLAUDE: "cle", ...(s.cle ? { MS_CLE_ANTHROPIC: s.cle } : {}) };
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
