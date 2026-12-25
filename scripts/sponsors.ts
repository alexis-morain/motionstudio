// Met à jour src/sponsors.json depuis GitHub Sponsors (sponsors publics en cours). À lancer avant une version.
// Usage : bun scripts/sponsors.ts   (demande `gh` connecté au compte qui reçoit les dons)
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { COMPTE_SPONSORS } from "../src/libre";
import { depuisGitHub } from "../src/sponsors";

const requete = `query($login: String!) { user(login: $login) { sponsorshipsAsMaintainer(first: 100, includePrivate: false, activeOnly: true, orderBy: {field: CREATED_AT, direction: ASC}) {
  nodes { privacyLevel sponsorEntity { ... on User { login name } ... on Organization { login name } } } } } }`;
const r = Bun.spawnSync(["gh", "api", "graphql", "-f", `query=${requete}`, "-f", `login=${COMPTE_SPONSORS}`], { env: { ...process.env } });
if (r.exitCode !== 0) { console.error(r.stderr.toString()); process.exit(1); }
const liste = depuisGitHub(JSON.parse(r.stdout.toString()));
writeFileSync(join(import.meta.dir, "../src/sponsors.json"), `${JSON.stringify(liste, null, 2)}\n`);
console.log(`${liste.length} sponsor(s) dans src/sponsors.json`);
