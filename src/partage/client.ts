// Client du partage par R2 (lot 1.5) : envoi volontaire d'un film (lien de partage, 90 jours) ou d'un dossier de
// travail en zip (30 jours, jamais public), liste, retrait, relecture. Navigateur et Bun ; `ms partager` s'en sert.
import { messageService } from "../i18n/erreurs-service";
export type Envoi = { id: string; type: "rendu" | "dossier"; titre: string; octets: number; cree: string; expire: string; url: string | null };

async function sha256(o: Uint8Array): Promise<string> {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", o.buffer.slice(o.byteOffset, o.byteOffset + o.byteLength) as ArrayBuffer))].map((x) => x.toString(16).padStart(2, "0")).join("");
}

export function clientPartage(service: string, session: string, f: typeof fetch = fetch) {
  const base = `${service.replace(/\/$/, "")}/v1/partages`;
  const auth = { authorization: `Bearer ${session}` };
  const verifier = async (r: Response) => {
    if (r.ok) return r;
    // Texte écrit d'après le code (sans dollars, traduisible : src/i18n/erreurs-service.ts), sinon celui du service.
    throw new Error(`partage (${r.status}) : ${messageService(await r.json().catch(() => null), r.status, r.statusText || `erreur ${r.status}`)}`);
  };
  return {
    async envoyer(octets: Uint8Array, o: { type: "rendu" | "dossier"; titre?: string }): Promise<Envoi> {
      const q = new URLSearchParams({ type: o.type, ...(o.titre ? { titre: o.titre } : {}) });
      return (await verifier(await f(`${base}?${q}`, { method: "POST", body: octets, headers: { ...auth, "x-empreinte": await sha256(octets), "content-type": "application/octet-stream", "content-length": String(octets.byteLength) } }))).json();
    },
    async lister(): Promise<Envoi[]> {
      return ((await (await verifier(await f(base, { headers: auth }))).json()) as { envois: Envoi[] }).envois;
    },
    async retirer(id: string): Promise<void> {
      await verifier(await f(`${base}/${encodeURIComponent(id)}`, { method: "DELETE", headers: auth }));
    },
    async telecharger(id: string): Promise<ArrayBuffer> {
      return (await verifier(await f(`${base}/${encodeURIComponent(id)}/fichier`, { headers: auth }))).arrayBuffer();
    },
  };
}
