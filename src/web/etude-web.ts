// Étude d'un site depuis le studio web (lot W5) : le service l'a faite par Browser Run et gardé ses fichiers 24 h en R2 ;
// ici, ils sont copiés dans le projet (OPFS), puis etude.json est écrit. Police de repli : la Figtree du studio. Pur
// (stockage et fetch passés en paramètre) : se teste sous Bun sur un stockage mémoire.
import type { Etude } from "../etude/etudier";
import { verifierSansCle } from "../claude/garde-cle";
import type { Stockage } from "../stockage/stockage";
import { CHEMIN_FIGTREE, ecrireJson, type Journal } from "./projet-web";
import { messageService } from "../i18n/erreurs-service";

export type ContexteEtudeWeb = {
  s: Stockage; nom: string; service: string; session: string; journal: Journal;
  /** Figtree du studio (/polices/figtree-variable.woff2), posée quand le site n'a pas de police lisible. */
  police: () => Promise<Blob>;
  fetch?: typeof fetch;
};

export type ReponseEtude = { id: string; etude: Etude; fichiers: { chemin: string; taille: number }[]; secondes: number; credits?: { debites: number; solde: number }; rejoue?: boolean };

export class ErreurEtudeWeb extends Error {
  constructor(readonly code: string, message: string) { super(message); this.name = "ErreurEtudeWeb"; }
}

const CHEMIN = /^(captures\/(desktop|mobile|section-\d{1,2})\.png|polices\/[a-z0-9-]{1,80}\.(woff2?|ttf|otf)|images\/site-\d{1,2}\.(jpe?g|png|webp)|logo\.(png|svg|jpe?g|webp))$/;
const idEtude = (nom: string) => `etude-${nom.slice(0, 40).replace(/[^A-Za-z0-9_-]/g, "-")}-${crypto.randomUUID().slice(0, 8)}`;

/** Lance l'étude par le service, copie ses fichiers dans le projet, écrit etude.json et le rend. */
export async function etudeDuService(c: ContexteEtudeWeb, url: string): Promise<Etude> {
  const f = c.fetch ?? fetch;
  const base = c.service.replace(/\/$/, "");
  const entetes = { authorization: `Bearer ${c.session}`, "content-type": "application/json" };
  const corps = JSON.stringify({ url, idempotence: idEtude(c.nom) });
  verifierSansCle(entetes, corps);
  c.journal(`étude de ${url} par le service (Browser Run)…`);
  let r: Response;
  try {
    r = await f(`${base}/v1/etude`, { method: "POST", headers: entetes, body: corps });
  } catch (e) {
    throw new ErreurEtudeWeb("reseau", `Le service Motion Studio ne répond pas (${String((e as Error).message).slice(0, 120)}) : vérifie la connexion, puis relance.`);
  }
  const j = await r.json().catch(() => ({})) as ReponseEtude & { erreur?: { code?: string; message?: string } };
  if (!r.ok) throw new ErreurEtudeWeb(j.erreur?.code ?? "service", messageService(j, r.status, `étude refusée par le service (erreur ${r.status})`));
  if (!j.etude || !Array.isArray(j.fichiers)) throw new ErreurEtudeWeb("service", "réponse du service illisible (étude)");
  c.journal(`  étude faite en ${j.secondes} s${j.credits ? `, ${j.credits.debites} unité du service (reste ${j.credits.solde})` : ""} ; copie de ${j.fichiers.length} fichiers…`);
  for (const x of j.fichiers) {
    if (!CHEMIN.test(x.chemin)) throw new ErreurEtudeWeb("service", `fichier d'étude inattendu : ${x.chemin}`);
    const g = await f(`${base}/v1/etude/${encodeURIComponent(j.id)}/${x.chemin}`, { headers: { authorization: `Bearer ${c.session}` } });
    if (!g.ok) throw new ErreurEtudeWeb("fichier", `fichier de l'étude introuvable (${x.chemin}) : relance l'étude`);
    await c.s.ecrire(c.nom, x.chemin, await g.blob());
  }
  if (j.etude.policeSource === "repli") await c.s.ecrire(c.nom, CHEMIN_FIGTREE, await c.police());
  await ecrireJson(c.s, c.nom, "etude.json", j.etude);
  c.journal(`  étude rangée : ${j.etude.titre || url}`);
  return j.etude;
}
