// Adresse canonique pour l'offre de bienvenue (lot 1.3, retour du checker, point 6) : une boîte = une offre, quels que
// soient ses alias. Minuscules ; partie « +alias » retirée ; pour Gmail, points retirés et googlemail.com ramené à
// gmail.com. La connexion garde l'adresse telle qu'écrite : seule l'offre se calcule sur la forme canonique.
// Domaines jetables : liste en option (DOMAINES_JETABLES, séparés par des virgules), sans offre.
import type { Env } from "./config";

const GMAIL = new Set(["gmail.com", "googlemail.com"]);

export function adresseCanonique(email: string): string {
  const e = email.trim().toLowerCase();
  const at = e.lastIndexOf("@");
  if (at < 1) return e;
  let local = e.slice(0, at).split("+")[0];
  let domaine = e.slice(at + 1);
  if (GMAIL.has(domaine)) { local = local.replace(/\./g, ""); domaine = "gmail.com"; }
  return `${local}@${domaine}`;
}

export function domaineJetable(env: Env, email: string): boolean {
  const domaine = email.trim().toLowerCase().split("@").pop() ?? "";
  const liste = (env.DOMAINES_JETABLES ?? "").split(",").map((d) => d.trim().toLowerCase()).filter(Boolean);
  return liste.includes(domaine);
}
