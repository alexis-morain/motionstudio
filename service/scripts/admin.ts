// Administration du service, à la main (Alexis) : passe par `wrangler d1 execute` (le SQL de crediter vient du grand livre), en local par défaut (--distant pour la
// base déployée, quand elle existera ; --base <dossier> pour une base locale ailleurs que service/.wrangler/state, la
// même que `wrangler dev --persist-to <dossier>`). Les mêmes garanties que le grand livre : un ajout a une clé unique, rejouer la
// commande avec la même clé n'ajoute rien.
//   bun service/scripts/admin.ts crediter <email> <credits> [--cle <cle>] [--motif "..."] [--distant]
//   bun service/scripts/admin.ts solde <email> [--distant]
//   bun service/scripts/admin.ts mail <email>            dernier mail simulé (lien de connexion, local seulement)
//   bun service/scripts/admin.ts depense [--distant]     dépense Claude du mois, par compte
//   bun service/scripts/admin.ts migrer                  applique les migrations (à la base choisie)
//   bun service/scripts/admin.ts forfait <email> <forfait> [--jusqua <date ISO>] [--distant]   pose un forfait à la main (bêta, geste commercial)
//   bun service/scripts/admin.ts inviter <email> [--note "..."] [--distant]   bêta fermée : autorise la connexion de cette adresse
//   bun service/scripts/admin.ts retirer <email> [--distant]      retire l'invitation et ferme ses sessions
//   bun service/scripts/admin.ts invites [--distant]              adresses invitées, et demandes d'invitation pas encore invitées
//   bun service/scripts/admin.ts cle-forfait             tire la paire de clés des jetons de forfait (lot 0.0, une fois)
import { join, resolve } from "node:path";
import { sqlCrediter } from "../src/grand-livre";
import { FORFAITS } from "../src/config";
import { genererClesForfait } from "../../src/forfait/jeton";

const [commande, ...reste] = process.argv.slice(2);
const option = (n: string) => { const i = reste.indexOf(`--${n}`); return i >= 0 ? reste[i + 1] : undefined; };
const distant = reste.includes("--distant");
const base = option("base");
if (base && distant) throw new Error("--base (base locale) et --distant s'excluent");
// --distant : la base de production (wrangler.production.jsonc, lot W9), pas la configuration locale.
const cible = distant ? ["--remote", "-c", "wrangler.production.jsonc"] : ["--local", ...(base ? ["--persist-to", resolve(base)] : [])];
const positionnels = reste.filter((x, i) => !x.startsWith("--") && !reste[i - 1]?.startsWith("--"));
const EMAIL = /^[^\s@<>"']{1,64}@[^\s@<>"']{1,190}\.[a-z]{2,}$/i;
const texte = (v: string) => `'${v.replace(/'/g, "''")}'`;

function sql(requete: string): Record<string, unknown>[] {
  const r = Bun.spawnSync([join(import.meta.dir, "../node_modules/.bin/wrangler"), "d1", "execute", "DB", ...cible, "--json", "--command", requete],
    { cwd: join(import.meta.dir, ".."), stdout: "pipe", stderr: "pipe" });
  if (r.exitCode !== 0) throw new Error(`wrangler d1 execute : ${r.stderr.toString() || r.stdout.toString()}`);
  const sortie = JSON.parse(r.stdout.toString()) as { results: Record<string, unknown>[] }[];
  return sortie.flatMap((x) => x.results ?? []);
}

function email(): string {
  const e = String(positionnels[0] ?? "").toLowerCase();
  if (!EMAIL.test(e)) throw new Error(`adresse mail invalide : « ${positionnels[0] ?? ""} »`);
  return e;
}

switch (commande) {
  case "migrer": {
    const r = Bun.spawnSync([join(import.meta.dir, "../node_modules/.bin/wrangler"), "d1", "migrations", "apply", "DB", ...cible],
      { cwd: join(import.meta.dir, ".."), stdout: "inherit", stderr: "inherit", env: { ...process.env, CI: "1" } });
    process.exit(r.exitCode ?? 1);
  }
  case "crediter": {
    const e = email();
    const n = Number(positionnels[1]);
    if (!Number.isInteger(n) || n <= 0 || n > 100000) throw new Error("crédits : un entier entre 1 et 100000");
    const cle = option("cle") ?? `admin-${new Date().toISOString()}`;
    const motif = option("motif") ?? "ajout manuel";
    // Les instructions du grand livre (grand-livre.ts › crediter), valeurs écrites en clair : une seule source.
    sql(sqlCrediter(e, n, cle, motif, crypto.randomUUID(), new Date().toISOString()));
    const [c] = sql(`SELECT solde FROM comptes WHERE email = ${texte(e)}`);
    console.log(`${e} : solde ${c.solde} crédits (clé ${cle})`);
    break;
  }
  case "solde": {
    const e = email();
    const [c] = sql(`SELECT c.solde, COALESCE(SUM(m.credits), 0) AS grandLivre FROM comptes c LEFT JOIN mouvements m ON m.compte = c.id WHERE c.email = ${texte(e)} GROUP BY c.id`);
    console.log(c ? `${e} : solde ${c.solde}, somme du grand livre ${c.grandLivre}${c.solde === c.grandLivre ? "" : " (ÉCART)"}` : `${e} : pas de compte`);
    break;
  }
  case "mail": {
    const [m] = sql(`SELECT objet, corps, date FROM mails WHERE a = ${texte(email())} ORDER BY id DESC LIMIT 1`);
    console.log(m ? `${m.date} : ${m.objet}\n${m.corps}` : "aucun mail");
    break;
  }
  case "depense": {
    const debut = `${new Date().toISOString().slice(0, 7)}-01T00:00:00.000Z`;
    for (const l of sql(`SELECT c.email, COUNT(*) AS appels, ROUND(SUM(a.cout_usd), 4) AS usd FROM appels a JOIN comptes c ON c.id = a.compte WHERE a.date >= ${texte(debut)} GROUP BY c.email ORDER BY usd DESC`)) {
      console.log(`${l.email} : ${l.appels} appel(s), ${l.usd} $`);
    }
    break;
  }
  case "forfait": {
    // Mêmes écritures que poserForfait (src/forfaits.ts), origine « admin ».
    const e = email();
    const f = String(positionnels[1] ?? "");
    if (!Object.hasOwn(FORFAITS, f)) throw new Error(`forfait : ${Object.keys(FORFAITS).join(", ")}`);
    const jusqua = option("jusqua") ?? null;
    if (jusqua && !Number.isFinite(Date.parse(jusqua))) throw new Error("--jusqua : une date ISO (2027-01-31T00:00:00Z)");
    const fin = jusqua ? texte(new Date(jusqua).toISOString()) : "NULL";
    sql(`UPDATE comptes SET forfait = ${texte(f)}, forfait_jusqua = ${fin}, forfait_source = 'admin', forfait_reference = '' WHERE email = ${texte(e)};
INSERT INTO historique_forfaits (compte, forfait, jusqua, source, reference, date) SELECT id, ${texte(f)}, ${fin}, 'admin', '', ${texte(new Date().toISOString())} FROM comptes WHERE email = ${texte(e)};`);
    const [c] = sql(`SELECT forfait, forfait_jusqua FROM comptes WHERE email = ${texte(e)}`);
    console.log(c ? `${e} : forfait ${c.forfait}${c.forfait_jusqua ? ` jusqu'au ${c.forfait_jusqua}` : ""}` : `${e} : pas de compte (il s'ouvre à la première connexion)`);
    break;
  }
  case "inviter": {
    const e = email();
    sql(`INSERT INTO invites (email, cree, note) VALUES (${texte(e)}, ${texte(new Date().toISOString())}, ${texte(option("note") ?? "")}) ON CONFLICT (email) DO UPDATE SET note = excluded.note`);
    console.log(`${e} : invité`);
    break;
  }
  case "retirer": {
    const e = email();
    sql(`DELETE FROM invites WHERE email = ${texte(e)};
DELETE FROM sessions WHERE compte IN (SELECT id FROM comptes WHERE email = ${texte(e)});`);
    console.log(`${e} : invitation retirée, sessions fermées`);
    break;
  }
  case "invites": {
    for (const l of sql("SELECT email, cree, note FROM invites ORDER BY cree")) console.log(`invité  ${l.email}  (${l.cree})${l.note ? `  ${l.note}` : ""}`);
    for (const l of sql("SELECT email, systeme, langue, usage, cree FROM beta WHERE email NOT IN (SELECT email FROM invites) ORDER BY cree")) console.log(`demande ${l.email}  ${l.systeme}/${l.langue}  (${l.cree})  ${String(l.usage).slice(0, 80)}`);
    break;
  }
  case "cle-forfait": {
    // La privée ne s'écrit dans aucun fichier du dépôt : elle part en secret du Worker. La publique se fige dans
    // src/forfait/cle.ts (CLE_PUBLIQUE_PRODUCTION) et dans la construction de l'app et du studio web.
    const { privee, publique } = await genererClesForfait();
    console.log(`clé publique (à figer dans src/forfait/cle.ts) :\n${publique}\n`);
    console.log("clé privée : à coller dans « wrangler secret put FORFAIT_CLE_PRIVEE » (en local : service/.dev.vars, hors git), puis effacer ce terminal :");
    console.log(privee);
    break;
  }
  default:
    console.log("commandes : forfait <email> <forfait> [--jusqua d] | cle-forfait | crediter <email> <credits> [--cle c] [--motif m] | solde <email> | mail <email> | depense | inviter <email> | retirer <email> | invites | migrer   (--base <dossier> : base locale choisie ; --distant : base déployée)");
}
