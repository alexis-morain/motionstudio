// Erreurs du service Motion Studio vues par le studio (finitions web) : le service répond par un code et des détails
// chiffrés (`{ erreur: { code, message, details } }`) ; le texte montré est choisi ici, côté studio, d'après le code,
// sans montant en dollars (l'utilisateur ne voit que des crédits), puis traduit par les règles de src/i18n/moteur.ts.
// Code inconnu ou détails absents (ancien service) : le message du service, tel quel. Pur.

export type ErreurDuService = { code?: string; message?: string; details?: Record<string, unknown> };

const NOMS_FOURNISSEURS: Record<string, string> = { gemini: "Gemini", replicate: "Replicate", voix: "ElevenLabs", elevenlabs: "ElevenLabs" };
const entier = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) ? Math.round(x) : null);
const pluriel = (n: number) => (n > 1 ? "s" : "");

export function texteErreurService(e: ErreurDuService | null | undefined, statut: number): string {
  const code = e?.code ?? "";
  const d = e?.details ?? {};
  const repli = e?.message ?? `service : erreur ${statut}`;
  const solde = entier(d.solde);
  const rendus = solde === null ? "Crédits rendus." : `Crédits rendus (solde : ${solde}).`;
  switch (code) {
    case "credits": {
      const n = entier(d.credits);
      if (n === null || solde === null) return repli;
      return `Crédits insuffisants : ${n} nécessaire${pluriel(n)}, ${solde} restant${pluriel(solde)}.`;
    }
    case "plafond-jour":
      return "Plafond de dépense du jour atteint pour ce compte. Aucun crédit n'a été débité. Réessaie demain.";
    case "plafond-organisation":
      return "Le service a atteint son plafond de dépense Claude du mois. Aucun crédit n'a été débité. Réessaie le mois prochain, ou passe en mode « clé API personnelle » dans les réglages.";
    case "session":
      return "Session expirée ou absente : reconnecte-toi par le lien reçu par mail.";
    case "expire":
      return "La réponse est arrivée après l'expiration de l'appel. Aucun crédit n'a été débité ; relance la demande.";
    case "en-cours":
      return "Cette demande est déjà en cours : attends sa fin ou relance-la dans un instant.";
    case "anthropic":
    case "elevenlabs": {
      // La raison (souvent celle du fournisseur) reste dite : utile au journal et à l'assistance.
      const raison = typeof d.raison === "string" && d.raison.trim() ? ` (${d.raison.trim().slice(0, 200)})` : "";
      return `${code === "anthropic" ? "Claude" : "ElevenLabs"} n'a pas répondu${raison}. ${rendus}`;
    }
    case "forfait": {
      const [min, max, fin] = [entier(d.min), entier(d.max), entier(d.dureeMax)];
      if (min === null || max === null || fin === null || typeof d.forfait !== "string") return repli;
      return `Film de ${min} à ${max} s demandé : le forfait ${d.forfait} s'arrête à ${fin} s. Choisis une durée plus courte ou change de forfait. Aucun crédit n'a été débité.`;
    }
  }
  if (code.startsWith("plafond-")) {
    const nom = NOMS_FOURNISSEURS[code.slice("plafond-".length)];
    if (nom) return `Le service a atteint son plafond mensuel ${nom}. Aucun crédit n'a été débité. Réessaie le mois prochain.`;
  }
  return repli;
}

/** Corps d'une réponse d'erreur du service, quelle qu'en soit la forme : `{ erreur: { code, message, details } }`. */
export function lireErreurService(corps: unknown): ErreurDuService | null {
  const e = (corps as { erreur?: unknown } | null)?.erreur;
  if (!e || typeof e !== "object") return null;
  const x = e as Record<string, unknown>;
  return {
    code: typeof x.code === "string" ? x.code : undefined,
    message: typeof x.message === "string" ? x.message : undefined,
    details: x.details && typeof x.details === "object" ? (x.details as Record<string, unknown>) : undefined,
  };
}

/** Message à montrer pour une réponse d'erreur du service : texte du studio d'après le code, sinon `defaut`. */
export function messageService(corps: unknown, statut: number, defaut: string): string {
  const e = lireErreurService(corps);
  return e ? texteErreurService({ ...e, message: e.message ?? defaut }, statut) : defaut;
}
