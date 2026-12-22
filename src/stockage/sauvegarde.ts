// Sauvegarde automatique des projets web en R2 (lot W3, décision W-3, plan 11.6) : à chaque enregistrement, les
// fichiers changés (repérés par leur empreinte SHA-256) partent au service, ceux supprimés en local sont retirés ;
// au lancement sur un autre appareil, ou après un effacement par Safari, le projet revient de R2. Pur : la page web
// (OPFS) comme Bun (tests) ; le transport est un `ClientSauvegarde` (HTTP vers le Worker, ou simulé).
import type { Stockage } from "./stockage";
import { fichierAvecCle } from "../claude/garde-cle";
import { messageService } from "../i18n/erreurs-service";

export type EntreeManifeste = { empreinte: string; taille: number };
export type Manifeste = Record<string, EntreeManifeste>;

export interface ClientSauvegarde {
  projets(): Promise<string[]>;
  manifeste(projet: string): Promise<Manifeste>;
  envoyer(projet: string, chemin: string, donnees: Blob, empreinte: string): Promise<void>;
  recuperer(projet: string, chemin: string): Promise<Blob>;
  retirer(projet: string, chemin: string): Promise<void>;
  /** Le projet est marqué supprimé ; le service le purge 30 jours plus tard (plan 11.6). */
  supprimerProjet(projet: string): Promise<void>;
}

// Fichiers jamais sauvegardés : journaux de travail, fichiers temporaires, dossiers cachés.
export const exclu = (chemin: string) => chemin === "travail.log" || /\.(tmp|part)$/.test(chemin) || chemin.split("/").some((s) => s.startsWith("."));

export async function empreinte(b: Blob): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", await b.arrayBuffer());
  return [...new Uint8Array(h)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

// Empreintes déjà calculées, par chemin, taille et date : un fichier inchangé n'est pas relu.
export type CacheEmpreintes = Map<string, { taille: number; modifie: number; empreinte: string }>;

// refuses : fichiers gardés en local seulement, parce qu'ils contiennent une clé Anthropic (plan 11.5).
export type BilanSauvegarde = { envoyes: string[]; retires: string[]; inchanges: number; octets: number; refuses: string[] };

export class ErreurCleSauvegarde extends Error {
  constructor(readonly projet: string, readonly chemins: string[]) {
    super(`sauvegarde : ${chemins.map((c) => `« ${projet}/${c} »`).join(", ")} contient une clé API Anthropic ; ce fichier n'est pas parti au service, retire la clé du projet`);
  }
}

export async function sauvegarder(s: Stockage, projet: string, client: ClientSauvegarde, cache: CacheEmpreintes = new Map()): Promise<BilanSauvegarde> {
  const [locaux, distant] = await Promise.all([s.lister(projet), client.manifeste(projet)]);
  const bilan: BilanSauvegarde = { envoyes: [], retires: [], inchanges: 0, octets: 0, refuses: [] };
  const presents = new Set<string>();
  for (const f of locaux) {
    if (exclu(f.chemin)) continue;
    presents.add(f.chemin);
    const cle = `${projet}/${f.chemin}`;
    const c = cache.get(cle);
    let e = c && c.taille === f.taille && c.modifie === f.modifie ? c.empreinte : null;
    let blob: Blob | null = null;
    if (!e) {
      blob = await s.lire(projet, f.chemin);
      if (!blob) continue; // supprimé entre-temps
      e = await empreinte(blob);
      cache.set(cle, { taille: f.taille, modifie: f.modifie, empreinte: e });
    }
    if (distant[f.chemin]?.empreinte === e) { bilan.inchanges++; continue; }
    blob ??= await s.lire(projet, f.chemin);
    if (!blob) continue;
    // Une clé Anthropic (collée dans un brief, un texte) ne part jamais au service : le fichier reste en local.
    if (await fichierAvecCle(f.chemin, blob)) { bilan.refuses.push(f.chemin); cache.delete(cle); continue; }
    await client.envoyer(projet, f.chemin, blob, e);
    bilan.envoyes.push(f.chemin);
    bilan.octets += blob.size;
  }
  for (const chemin of Object.keys(distant)) {
    if (presents.has(chemin) || exclu(chemin)) continue;
    await client.retirer(projet, chemin);
    bilan.retires.push(chemin);
  }
  if (bilan.refuses.length) throw Object.assign(new ErreurCleSauvegarde(projet, bilan.refuses), { bilan });
  return bilan;
}

// Rapatrie un projet : fichiers absents ou différents en local. Ne supprime rien en local (un fichier local plus récent
// que la sauvegarde partira au prochain enregistrement).
export async function restaurer(s: Stockage, projet: string, client: ClientSauvegarde): Promise<{ recuperes: string[] }> {
  const [distant, locaux] = await Promise.all([client.manifeste(projet), s.lister(projet)]);
  const tailles = new Map(locaux.map((f) => [f.chemin, f.taille]));
  const recuperes: string[] = [];
  for (const [chemin, m] of Object.entries(distant)) {
    if (exclu(chemin)) continue;
    if (tailles.get(chemin) === m.taille) {
      const b = await s.lire(projet, chemin);
      if (b && (await empreinte(b)) === m.empreinte) continue;
    }
    const b = await client.recuperer(projet, chemin);
    if ((await empreinte(b)) !== m.empreinte) throw new Error(`sauvegarde abîmée : « ${projet}/${chemin} » (empreinte différente)`);
    await s.ecrire(projet, chemin, b);
    recuperes.push(chemin);
  }
  return { recuperes };
}

// Au lancement : chaque projet sauvegardé absent en local revient (autre appareil, données effacées par Safari).
export async function restaurerAbsents(s: Stockage, client: ClientSauvegarde): Promise<string[]> {
  const locaux = new Set(await s.projets());
  const revenus: string[] = [];
  for (const p of await client.projets()) {
    if (locaux.has(p)) continue;
    await restaurer(s, p, client);
    revenus.push(p);
  }
  return revenus;
}

// Client HTTP du service (routes /v1/projets, service/src/projets.ts). `f` : le fetch à utiliser (tests : le Worker
// appelé directement). La session est celle de la connexion par lien (lot 0.2) ; aucune clé Anthropic ne passe ici.
export function clientHttp(base: string, session: string, f: typeof fetch = (...a) => fetch(...a)): ClientSauvegarde {
  const url = (projet?: string, chemin?: string) => `${base}/v1/projets${projet ? `/${encodeURIComponent(projet)}` : ""}${chemin ? `/fichiers/${chemin.split("/").map(encodeURIComponent).join("/")}` : ""}`;
  const appel = async (u: string, init: RequestInit = {}) => {
    const r = await f(u, { ...init, headers: { ...(init.headers as Record<string, string>), authorization: `Bearer ${session}` } });
    if (!r.ok) {
      const j = await r.json().catch(() => ({})) as { erreur?: { message?: string } };
      throw new Error(`sauvegarde : ${messageService(j, r.status, `erreur ${r.status}`)}`);
    }
    return r;
  };
  return {
    projets: async () => ((await (await appel(url())).json()) as { projets: string[] }).projets,
    manifeste: async (p) => ((await (await appel(`${url(p)}/manifeste`)).json()) as { fichiers: Manifeste }).fichiers,
    envoyer: async (p, c, d, e) => {
      if (await fichierAvecCle(c, d)) throw new ErreurCleSauvegarde(p, [c]);
      await appel(url(p, c), { method: "PUT", body: d, headers: { "x-empreinte": e, "content-type": "application/octet-stream" } });
    },
    recuperer: async (p, c) => (await appel(url(p, c))).blob(),
    retirer: async (p, c) => { await appel(url(p, c), { method: "DELETE" }); },
    supprimerProjet: async (p) => { await appel(url(p), { method: "DELETE" }); },
  };
}
