// Abonnement ChatGPT dans l'app de bureau (lot F7/F3) : les comptes sont rangés dans un seul enregistrement chiffré par
// safeStorage (Trousseau macOS, DPAPI Windows), dans le processus principal. Le moteur n'a jamais le refresh token : il
// demande l'access token à jour par le pont local (GET /chatgpt/jeton, jeton du pont). Sans Electron, pour les tests :
// le coffre (lecture, écriture, chiffrement) est donné.
import { uuidHote, type Enregistrement } from "../../src/claude/chatgpt-commun";
import type { StockageChatgpt } from "../../src/claude/chatgpt-flux";

export type CoffreChatgpt = {
  lire(): Buffer | null; ecrire(b: Buffer | null): void;
  chiffrer(t: string): Buffer; dechiffrer(b: Buffer): string; disponible(): boolean;
};
type Contenu = { hote?: string; actif?: string; comptes: Enregistrement[] };
export const MESSAGE_CHATGPT_ILLISIBLE = "La connexion à ChatGPT n'est plus lisible depuis la mise à jour de l'app (le Trousseau ne la lui rend plus) : reconnecte-toi.";

export function stockageApp(coffre: CoffreChatgpt): StockageChatgpt & { illisible(): boolean } {
  let illisible = false;
  const lire = (): Contenu => {
    const b = coffre.lire();
    if (!b) return { comptes: [] };
    if (!coffre.disponible()) { illisible = true; return { comptes: [] }; }
    try { illisible = false; return JSON.parse(coffre.dechiffrer(b)) as Contenu; } catch { illisible = true; return { comptes: [] }; }
  };
  const ecrire = (c: Contenu) => {
    if (!coffre.disponible()) throw new Error("chiffrement du système indisponible : la connexion à ChatGPT ne peut pas être gardée");
    coffre.ecrire(coffre.chiffrer(JSON.stringify(c)));
  };
  let file: Promise<unknown> = Promise.resolve();
  return {
    illisible: () => illisible,
    async hote() {
      const c = lire();
      if (c.hote) return c.hote;
      const hote = uuidHote();
      ecrire({ ...c, hote });
      return hote;
    },
    async actif() { const c = lire(); return c.comptes.find((x) => x.client_id === c.actif) ?? null; },
    async comptes() { return lire().comptes; },
    async enregistrer(e, actif) {
      const c = lire();
      ecrire({ ...c, comptes: [...c.comptes.filter((x) => x.client_id !== e.client_id), e], ...(actif ? { actif: e.client_id } : {}) });
    },
    // Un seul processus (le principal) tient les jetons : une file en mémoire suffit.
    verrou<T>(f: () => Promise<T>): Promise<T> {
      const suite = file.then(f, f);
      file = suite.catch(() => {});
      return suite;
    },
  };
}
