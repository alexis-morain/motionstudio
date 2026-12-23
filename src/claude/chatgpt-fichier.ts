// Abonnement ChatGPT (lot F7) : comptes rangés dans ~/.config/motionstudio/chatgpt/ pour le moteur et la CLI.
// Un fichier par compte (compte-<client>.json), un pointeur sur le compte actif, l'hôte (hote.json), un verrou.
// Écriture atomique (fichier temporaire puis renommage), 0600, dossier 0700. Jamais d'autre endroit : ni projet.json,
// ni couts.json, ni journal.
import { createHash } from "node:crypto";
import { closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { uuidHote, type Enregistrement } from "./chatgpt-commun";
import type { StockageChatgpt } from "./chatgpt-flux";
import { ErreurClaude } from "./types";

export const dossierChatgpt = (env: Record<string, string | undefined> = process.env) => env.MS_CHATGPT_DOSSIER || join(homedir(), ".config", "motionstudio", "chatgpt");

function ecrireAtomique(chemin: string, contenu: string) {
  const tmp = `${chemin}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
  writeFileSync(tmp, contenu, { mode: 0o600 });
  renameSync(tmp, chemin);
}
const lireJson = <T>(chemin: string): T | null => { try { return JSON.parse(readFileSync(chemin, "utf8")) as T; } catch { return null; } };
const pause = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

export function stockageFichier(dossier = dossierChatgpt(), o: { perimeVerrouMs?: number; attenteMaxMs?: number } = {}): StockageChatgpt {
  const f = (n: string) => join(dossier, n);
  const preparer = () => mkdirSync(dossier, { recursive: true, mode: 0o700 });
  const nomCompte = (clientId: string) => `compte-${createHash("sha256").update(clientId).digest("hex").slice(0, 16)}.json`;
  const lireCompte = (n: string) => lireJson<Enregistrement>(f(n));
  return {
    async hote() {
      preparer();
      const h = lireJson<{ ext_agent_host_id?: string }>(f("hote.json"));
      if (h?.ext_agent_host_id) return h.ext_agent_host_id;
      const id = uuidHote();
      ecrireAtomique(f("hote.json"), JSON.stringify({ ext_agent_host_id: id }, null, 2));
      return id;
    },
    async actif() {
      const a = lireJson<{ fichier?: string }>(f("actif.json"));
      return a?.fichier && /^compte-[0-9a-f]{16}\.json$/.test(a.fichier) ? lireCompte(a.fichier) : null;
    },
    async comptes() {
      if (!existsSync(dossier)) return [];
      return readdirSync(dossier).filter((n) => /^compte-[0-9a-f]{16}\.json$/.test(n)).map(lireCompte).filter((c): c is Enregistrement => !!c);
    },
    async enregistrer(e, actif) {
      preparer();
      const n = nomCompte(e.client_id);
      ecrireAtomique(f(n), JSON.stringify(e, null, 2));
      if (actif) ecrireAtomique(f("actif.json"), JSON.stringify({ fichier: n }));
    },
    async verrou(travail) {
      preparer();
      const chemin = f("verrou");
      const debut = Date.now();
      for (;;) {
        try { closeSync(openSync(chemin, "wx", 0o600)); break; } catch (e) {
          if ((e as { code?: string }).code !== "EEXIST") throw e;
          // Verrou resté d'un processus mort : périmé après un délai.
          try { if (Date.now() - statSync(chemin).mtimeMs > (o.perimeVerrouMs ?? 60_000)) { rmSync(chemin, { force: true }); continue; } } catch { continue; }
          if (Date.now() - debut > (o.attenteMaxMs ?? 90_000)) throw new ErreurClaude("renouvellement ChatGPT : un autre processus tient le verrou depuis trop longtemps", { code: "chatgpt-verrou" });
          await pause(40);
        }
      }
      try { return await travail(); } finally { rmSync(chemin, { force: true }); }
    },
  };
}

/** Un compte ChatGPT connecté (jetons présents) existe-t-il ? Lecture synchrone, pour les réglages. */
export function chatgptConnecte(dossier = dossierChatgpt()): { connecte: boolean; email?: string } {
  const a = lireJson<{ fichier?: string }>(join(dossier, "actif.json"));
  if (!a?.fichier || !/^compte-[0-9a-f]{16}\.json$/.test(a.fichier)) return { connecte: false };
  const c = lireJson<Enregistrement>(join(dossier, a.fichier));
  return c?.jetons ? { connecte: true, email: c.email } : { connecte: false };
}
