// Doublage, partie pure (lot W7) : application et contrôle d'une traduction, boucle de 3 essais sur une branche Claude
// donnée. Partagée par le moteur (doubler.ts, disque) et le studio web (OPFS).
import { z } from "zod";
import { film as schemaFilm, type Film, type Scene } from "../film/schema";
import { extraireJson } from "../storyboard/assembler";
import { bornesLongueur, extraireTextes, longueur, TOLERANCE_LONGUEUR, type Slot } from "./textes";
import { estDefinitive, type Claude } from "../claude/types";
import type { LigneCout } from "../couts-commun";
import { formaterNombre, langueDepuis, LANGUES, localiserNombres, nombresDe, typographier, type Langue } from "./langue";

const ESSAIS = 3;
export type Traductions = Record<string, string>[]; // une entrée par scène : chemin → texte traduit
export type Appel = (prompt: string) => string | Promise<string>;

// ─── Application ─────────────────────────────────────────────────────────

function poser(racine: unknown, chemin: string, valeur: string): void {
  const cles = chemin.split(".");
  let cur = racine as Record<string, unknown>;
  for (const k of cles.slice(0, -1)) cur = cur[k] as Record<string, unknown>;
  cur[cles[cles.length - 1]] = valeur;
}

// Copie du film dont les textes sont remplacés (typographie et nombres de la langue cible appliqués). Ni chemins, ni couleurs,
// ni durées ne bougent. Une voix traduite perd son fichier et sa durée : elle est à resynthétiser.
export function appliquerTraduction(f: Film, traductions: Traductions, cible: Langue): Film {
  const copie = structuredClone(f);
  const slots = extraireTextes(f);
  copie.scenes.forEach((sc, i) => {
    for (const s of slots[i]) {
      const t = traductions[i]?.[s.chemin];
      if (typeof t !== "string" || !t.trim()) continue;
      poser(sc, s.chemin, localiserNombres(typographier(t.trim(), cible), cible));
    }
    if (sc.voix && slots[i].some((s) => s.voix && traductions[i]?.[s.chemin])) {
      delete sc.voix.fichier;
      delete sc.voix.duree;
    }
  });
  return copie;
}

// ─── Contrôles ───────────────────────────────────────────────────────────

type Brute = { scenes?: unknown };
const estTextes = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);

function sousEnsemble(petit: string[], grand: string[]): boolean {
  const reste = [...grand];
  return petit.every((n) => { const i = reste.indexOf(n); if (i < 0) return false; reste.splice(i, 1); return true; });
}

// Valide la réponse du modèle : une phrase en clair par défaut, liste vide si tout est bon. `traductions` n'est rendu que
// si la réponse a la bonne forme.
export function controlerTraduction(f: Film, reponse: unknown, source: Langue, cible: Langue): { problemes: string[]; traductions: Traductions } {
  const brute = reponse as Brute | null;
  if (!brute || !Array.isArray(brute.scenes)) {
    return { problemes: ['réponse inattendue : il faut {"scenes": [{"textes": {"<chemin>": "<traduction>"}}]}'], traductions: [] };
  }
  const slots = extraireTextes(f);
  if (brute.scenes.length !== f.scenes.length) {
    return { problemes: [`${f.scenes.length} scènes attendues, ${brute.scenes.length} reçues : une entrée par scène, dans l'ordre, même sans texte`], traductions: [] };
  }
  const problemes: string[] = [];
  const traductions: Traductions = [];
  const c = LANGUES[cible];
  brute.scenes.forEach((entree, i) => {
    const textes = estTextes(entree) && estTextes(entree.textes) ? entree.textes : {};
    const lot: Record<string, string> = {};
    traductions.push(lot);
    const etiquette = `scène ${i + 1} (${f.scenes[i].type})`;
    for (const s of slots[i]) {
      const t = textes[s.chemin];
      if (typeof t !== "string" || !t.trim()) { problemes.push(`${etiquette} : « ${s.chemin} » manquant (original : « ${s.texte} »)`); continue; }
      const texte = t.trim();
      lot[s.chemin] = texte;
      const [min, max] = bornesLongueur(s.texte);
      const n = longueur(texte);
      if (n > max) problemes.push(`${etiquette}, ${s.chemin} : trop long (${n} caractères, ${min} à ${max} permis) pour « ${s.texte} » : reformule plus court`);
      else if (s.voix && n < min) problemes.push(`${etiquette}, ${s.chemin} : trop court (${n} caractères, ${min} à ${max} permis) pour « ${s.texte} »`);
      const ns = nombresDe(s.texte, source);
      const nt = nombresDe(texte, cible);
      const ok = s.voix ? sousEnsemble(nt, ns) : JSON.stringify([...ns].sort()) === JSON.stringify([...nt].sort());
      if (!ok) {
        const locaux = ns.map((x) => formaterNombre(Number(x), cible)).join(", ");
        problemes.push(`${etiquette}, ${s.chemin} : nombres différents de la source : attendu ${ns.join(", ") || "aucun"} (en ${c.nom} : ${locaux || "aucun"}), reçu ${nt.join(", ") || "aucun"}`);
      }
    }
    const motCle = lot.motCle;
    if (motCle) {
      const lignes = slots[i].filter((s) => s.chemin.startsWith("lignes.")).map((s) => lot[s.chemin] ?? "");
      if (!lignes.some((l) => l.includes(motCle))) problemes.push(`${etiquette} : le mot-clé « ${motCle} » doit figurer tel quel dans une des lignes traduites`);
    }
  });
  if (!problemes.length) {
    const r = schemaFilm.safeParse(appliquerTraduction(f, traductions, cible));
    if (!r.success) problemes.push(`le film traduit est refusé par le schéma :\n${z.prettifyError(r.error)}`);
  }
  return { problemes, traductions };
}

export function messageRefus(problemes: string[]): string {
  return `Ta réponse précédente a été refusée pour ces raisons, corrige-la :\n${problemes.map((p) => `- ${p}`).join("\n")}`;
}

// ─── Boucle et doublage d'un dossier ──────────────────────────────────────

export async function traduireAvec(claude: Claude, f: Film, source: Langue, cible: Langue,
  noter?: (l: Omit<LigneCout, "date">) => void | Promise<void>): Promise<Film> {
  let refus: string | undefined;
  let derniere = "";
  for (let essai = 1; essai <= ESSAIS; essai++) {
    let problemes: string[];
    let traductions: Traductions = [];
    try {
      const r = await claude.appeler("doublage", { film: f, source, cible, ...(refus ? { refus } : {}) });
      await noter?.({ quoi: `doublage ${source} → ${cible} (essai ${essai})`, poste: "claude", route: "doublage", fournisseur: r.fournisseur, modele: r.modele, jetons: r.jetons, cout: r.cout, ...(r.coutConnu === false ? { coutConnu: false } : {}), ...(r.appelPaye ? { appelPaye: r.appelPaye } : {}), devise: "USD" });
      const texte = r.texte;
      ({ problemes, traductions } = controlerTraduction(f, extraireJson(texte), source, cible));
    } catch (e) {
      if (estDefinitive(e)) throw e;
      problemes = [`réponse illisible : ${String(e).slice(0, 200)}`];
    }
    if (!problemes.length) return appliquerTraduction(f, traductions, cible);
    derniere = problemes.join(" ; ");
    console.log(`  essai ${essai} refusé : ${derniere.slice(0, 300)}`);
    refus = messageRefus(problemes);
  }
  throw new Error(`doublage impossible après ${ESSAIS} essais : ${derniere}`);
}

