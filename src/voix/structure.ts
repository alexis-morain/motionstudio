// Durée qui vient du nombre de scènes (suite du premier usage, défaut 4). test-voix-court : 7 scènes de 3,5 à 6 s,
// voix déjà courtes, 32,8 → 32,2 s après la retouche des voix pour 23 à 28 s visées. Raccourcir encore les voix ne
// gagne rien : chaque scène garde sa voix + 0,6 s et son minimum. `ms voix` propose alors de retirer une scène
// accessoire et de fondre sa voix dans une voisine (route retouche, voix seulement) ; --ajuster-scenes l'applique.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DUREE_MIN, FPS, TRANSITION_IMAGES, dureeFilmImages, type Film, type Scene } from "../film/schema";
import { cibleDuree, lireDuree } from "../modeles";
import { preparerFilm, sansCodes } from "../rendu/preparer";
import { chiffresNonSources, debitVoix, motsBannis, motsDeVoix, textesDeScene } from "../storyboard/controles";
import { extraireJson, storyboardMarkdown } from "../storyboard/generer";
import { appelerEtNoter, choisirClaude, commeClaude, estDefinitive, type AppelTexte, type Claude } from "../claude";
import { DEPASSEMENT } from "./raccourcir";

// Ordre de retrait, de la scène la plus accessoire à la plus porteuse. Ouverture, fin et face caméra ne partent jamais.
const ORDRE_RETRAIT: Scene["type"][] = ["appareils", "mobile", "image", "sections", "citation", "chiffre", "accroche", "points", "etapes", "graphique", "video", "libre", "site"];
const SCENES_MIN = 3;

// `vers` : la scène voisine qui reprend la voix de la scène retirée, en `motsVises` mots au plus.
export type Operation = { retirer: number; vers?: number; motsVises?: number; gain: number };
export type Proposition = { operations: Operation[]; estimee: number };

const s1 = (n: number) => String(Math.round(n * 10) / 10).replace(".", ",");

export function propositionStructure(f: Film, reelle: number, [, max]: [number, number]): Proposition | null {
  const seuil = max * DEPASSEMENT;
  if (reelle <= seuil + 1e-9) return null;
  const debit = debitVoix(f.voixOff);
  const n = f.scenes.length;
  const candidats = f.scenes.map((s, i) => ({ s, i }))
    .filter(({ s, i }) => i > 0 && i < n - 1 && ORDRE_RETRAIT.includes(s.type))
    .sort((a, b) => ORDRE_RETRAIT.indexOf(a.s.type) - ORDRE_RETRAIT.indexOf(b.s.type) || b.s.duree - a.s.duree);
  const operations: Operation[] = [];
  const retirees = new Set<number>();
  let estimee = reelle;
  for (const { s, i } of candidats) {
    if (estimee <= seuil + 1e-9 || n - retirees.size <= SCENES_MIN) break;
    const gainRetrait = s.duree - TRANSITION_IMAGES / FPS;
    // Voisine : la précédente (sauf l'ouverture), sinon la suivante (sauf la fin), parlée et encore là.
    const voisines = [i - 1, i + 1].filter((k) => k >= 0 && k < n && !retirees.has(k) && !operations.some((o) => o.vers === k)
      && f.scenes[k].voix?.texte && !["ouverture", "fin", "facecam"].includes(f.scenes[k].type));
    const vers = voisines[0];
    let op: Operation = { retirer: i, gain: gainRetrait };
    if (s.voix?.texte && vers !== undefined) {
      const v = f.scenes[vers];
      const motsVoisin = motsDeVoix(v.voix!.texte);
      const motsVises = motsVoisin + Math.ceil(motsDeVoix(s.voix.texte) / 2);
      const voixVoisin = v.voix!.duree ?? motsVoisin / debit;
      const nouvelle = Math.max(DUREE_MIN[v.type], Math.ceil((voixVoisin + (motsVises - motsVoisin) / debit + 0.6) * 10) / 10);
      const gainFusion = gainRetrait - Math.max(0, nouvelle - v.duree);
      // La fusion garde le propos ; elle n'est proposée que si elle suffit (sinon le retrait seul, plus efficace).
      if (estimee - gainFusion <= seuil + 1e-9) op = { retirer: i, vers, motsVises, gain: gainFusion };
    }
    operations.push(op);
    retirees.add(i);
    estimee -= op.gain;
  }
  return operations.length ? { operations, estimee } : null;
}

// Ce que montre chaque type de scène, pour décrire à Claude la scène qui reçoit la voix et celle qui part.
const MONTRE: Record<Scene["type"], string> = {
  ouverture: "le nom de la marque en grand", accroche: "une phrase d'accroche en grand", site: "une capture du site dans un navigateur",
  mobile: "une capture du site sur un téléphone", appareils: "le site sur un ordinateur et un téléphone", sections: "des cartes de sections du site",
  video: "une vidéo du site", image: "une image", points: "une liste de points", chiffre: "un chiffre en grand", citation: "une citation",
  fin: "le nom de la marque et l'appel à l'action", graphique: "un graphique", etapes: "des étapes numérotées", facecam: "une personne face caméra",
  libre: "une scène animée",
};

export function decrireScene(sc: Scene): string {
  const textes = textesDeScene(sc).filter(Boolean);
  const forme = sc.type === "graphique" ? ` (${sc.forme})` : "";
  return `${MONTRE[sc.type]}${forme}${textes.length ? `, textes à l'écran : ${textes.map((t) => `« ${t} »`).join(", ")}` : ""}`;
}

// Mots qui désignent ce que seule la scène retirée montrait (test-voix-structure-2 : « Le site s'ouvre aussi sur
// téléphone » sous un graphique, après le retrait de la scène appareils).
const LEXIQUE: Partial<Record<Scene["type"], string[]>> = {
  appareils: ["telephone", "smartphone", "mobile", "ordinateur", "tablette", "portable"],
  mobile: ["telephone", "smartphone", "mobile", "portable"],
  video: ["video"],
  citation: ["temoignage"],
};
const racine = (m: string) => m.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/(?<=\p{L}{3})[sx]$/u, "");
const VIDES = new Set(["avec", "dans", "pour", "plus", "votre", "vous", "notre", "nous", "leurs", "cette", "entre", "sans", "tous", "toutes", "aussi", "chaque", "comme", "encore"].map(racine));
const motsPleins = (t: string) => (t.match(/\p{L}+/gu) ?? []).map(racine);

// Nombres d'un texte, en chiffres ou en lettres (« cent cinquante », « quatre-vingt-dix », « 1 200 »). « un » ou
// « une » seuls sont des articles.
const NOMBRES: Record<string, number> = {
  zero: 0, un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12,
  treize: 13, quatorze: 14, quinze: 15, seize: 16, vingt: 20, vingts: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60,
  cent: 100, cents: 100, mille: 1000, million: 1e6, millions: 1e6, milliard: 1e9, milliards: 1e9,
};
export function nombresDuTexte(texte: string): number[] {
  const sortie: number[] = [];
  let run: number[] = [];
  const vider = () => {
    if (run.length && !(run.length === 1 && run[0] === 1)) {
      let total = 0, courant = 0, dernier = -1;
      for (const n of run) {
        if (n === 100) courant = (courant || 1) * 100;
        else if (n >= 1000) { total += (courant || 1) * n; courant = 0; }
        else if (n === 20 && dernier === 4) courant += 76; // quatre-vingt
        else courant += n;
        dernier = n;
      }
      sortie.push(total + courant);
    }
    run = [];
  };
  const jetons = texte.toLowerCase().match(/\d+(?:[\s\u202f\u00a0.]\d{3})*(?:[,.]\d+)?|\p{L}+|[,;:!?.…]/gu) ?? [];
  for (const [k, j] of jetons.entries()) {
    if (/^\d/.test(j)) { vider(); sortie.push(Number(j.replace(/[\s\u202f\u00a0.](?=\d{3}(?!\d))/g, "").replace(",", "."))); continue; }
    const m = j.normalize("NFD").replace(/\p{M}/gu, "");
    if (m in NOMBRES) run.push(NOMBRES[m]);
    else if (m === "et" && run.length && (jetons[k + 1] ?? "") in NOMBRES) continue;
    else vider();
  }
  vider();
  return sortie;
}

export type Fusion = { recoit: Scene; retiree: Scene; motsVises: number; sources: string; film: Film };

// Contrôle d'une voix fondue, comme les autres voix (longueur, mots bannis, chiffres sourcés), plus deux règles propres
// à la fusion : elle garde chaque chiffre de la voix qui la reçoit, et ne parle pas de ce que seule la scène retirée
// montrait. Rend la raison du refus, ou "".
export function controlerFusion(nouvelle: string, o: Fusion): string {
  if (!nouvelle) return "réponse sans voix";
  const n = motsDeVoix(nouvelle);
  if (n > o.motsVises + 1) return `${n} mots pour ${o.motsVises} au plus`;
  const seule = { ...o.film, scenes: [{ type: "accroche", duree: 3, lignes: [nouvelle] }] } as Film;
  if (motsBannis(seule).length) return `mot banni : ${motsBannis(seule).join(", ")}`;
  if (chiffresNonSources(seule, o.sources).length) return `chiffre absent des sources : ${chiffresNonSources(seule, o.sources).join(", ")}`;
  const voixRecoit = o.recoit.voix?.texte ?? "";
  const connus = new Set(nombresDuTexte([o.sources, voixRecoit, o.retiree.voix?.texte ?? "", ...textesDeScene(o.recoit), ...textesDeScene(o.retiree)].join(" ")));
  const inventes = nombresDuTexte(nouvelle).filter((x) => !connus.has(x));
  if (inventes.length) return `chiffre absent des sources : ${inventes.join(", ")}`;
  const gardes = new Set(nombresDuTexte(nouvelle));
  const perdus = nombresDuTexte(voixRecoit).filter((x) => !gardes.has(x));
  if (perdus.length) return `chiffre perdu : ${perdus.join(", ")} (la voix actuelle dit « ${voixRecoit.trim()} »), garde-le tel qu'il est dit`;
  const montres = new Set([...textesDeScene(o.recoit), voixRecoit].flatMap(motsPleins));
  const absents = new Set([...(LEXIQUE[o.retiree.type] ?? []), ...textesDeScene(o.retiree).flatMap(motsPleins).filter((m) => m.length >= 5 && !VIDES.has(m))]
    .filter((m) => !montres.has(m)));
  const hors = [...new Set((nouvelle.match(/\p{L}+/gu) ?? []).filter((m) => absents.has(racine(m))))];
  if (hors.length) return `elle parle de ${hors.map((m) => `« ${m} »`).join(", ")}, que la scène ne montre pas (elle montre ${MONTRE[o.recoit.type]})`;
  return "";
}

const demandeDeFusion = (o: Fusion) =>
  `La scène voisine, qui montrait ${decrireScene(o.retiree)}, est retirée du film pour tenir la durée. Elle disait : ` +
  `« ${o.retiree.voix?.texte ?? ""} ». Réécris la voix off de CETTE scène (champ voix.texte) pour ce qu'elle montre : ` +
  `${decrireScene(o.recoit)}. Reprends de la voix retirée seulement ce que cette image montre ou prolonge sans la ` +
  `contredire ; ne parle pas de ce que seule la scène retirée montrait. Garde chaque chiffre de la voix actuelle ` +
  `(« ${o.recoit.voix?.texte ?? ""} »). ${o.motsVises} mots au plus, phrases simples pour l'oreille, rien d'inventé ; ` +
  `écris les nombres comme dans les deux voix (en lettres s'ils y sont en lettres). Ne change aucun autre champ de la scène.`;

export type OptionsStructure = {
  appel?: Claude | AppelTexte;
  synthese?: (dossier: string) => Promise<Film>;
  reelle?: number;
  appliquer?: boolean;
  journal?: (m: string) => void;
};

export async function ajusterStructure(dossier: string, o: OptionsStructure = {}):
  Promise<{ applique: boolean; avant: number; apres: number; operations: Operation[] } | null> {
  const lire = (nom: string) => (existsSync(join(dossier, nom)) ? JSON.parse(readFileSync(join(dossier, nom), "utf8")) : {});
  const projet = lire("projet.json");
  const etude = lire("etude.json");
  const { film: f } = preparerFilm(lire("storyboard.json"));
  const cible = cibleDuree(projet.modele ?? "lancement", lireDuree(projet.duree));
  const avant = o.reelle ?? dureeFilmImages(f) / FPS;
  const p = propositionStructure(f, avant, cible);
  if (!p) return null;
  const journal = o.journal ?? ((m: string) => console.log(m));
  const nom = (i: number) => `scène ${i + 1} (${f.scenes[i].type}, ${s1(f.scenes[i].duree)} s)`;
  journal(`voix : la durée vient du nombre de scènes (film de ${s1(avant)} s pour ${cible[0]} à ${cible[1]} s) :`);
  for (const op of p.operations) {
    journal(op.vers !== undefined
      ? `  ${nom(op.retirer)} retirée, sa voix reprise par la scène ${op.vers + 1} (${f.scenes[op.vers].type}) en ${op.motsVises} mots au plus`
      : `  ${nom(op.retirer)} retirée${f.scenes[op.retirer].voix?.texte ? ` avec sa voix (« ${f.scenes[op.retirer].voix!.texte} »)` : ""}`);
  }
  if (!o.appliquer) {
    journal(`  film estimé à ${s1(p.estimee)} s ; pour l'appliquer : ms voix ${dossier} --ajuster-scenes`);
    return { applique: false, avant, apres: avant, operations: p.operations };
  }
  const claude = commeClaude(o.appel ?? choisirClaude(dossier));
  const sources = `${etude.texteSource ?? ""} ${etude.titre ?? ""} ${etude.description ?? ""} ${projet.brief ?? ""}`;
  let courant = f;
  for (const op of p.operations) {
    if (op.vers === undefined) continue;
    const retiree = f.scenes[op.retirer].voix!.texte;
    const fusion: Fusion = { recoit: courant.scenes[op.vers], retiree: f.scenes[op.retirer], motsVises: op.motsVises!, sources, film: courant };
    let refus = "";
    // Deux essais : le second reçoit la raison du refus (route retouche, champ refus).
    for (let essai = 1; essai <= 2; essai++) {
      try {
        const texte = await appelerEtNoter(claude, "retouche",
          { film: courant, index: op.vers, demande: demandeDeFusion(fusion), sources, ...(refus ? { refus } : {}) },
          { dossier, quoi: `voix de la scène ${op.retirer + 1} fondue dans la scène ${op.vers + 1}${essai > 1 ? ", second essai" : ""}` });
        const nouvelle = String((extraireJson(texte) as { voix?: { texte?: unknown } }).voix?.texte ?? "").trim();
        refus = controlerFusion(nouvelle, fusion);
        if (refus && nouvelle) refus += ` : « ${nouvelle} »`;
        if (!refus) {
          courant = { ...courant, scenes: courant.scenes.map((s, k) => (k === op.vers ? { ...s, voix: { texte: nouvelle } } : s)) } as Film;
          journal(`  scène ${op.vers + 1} : « ${nouvelle} »`);
          break;
        }
      } catch (e) {
        if (estDefinitive(e)) throw e;
        refus = String((e as Error)?.message ?? e).slice(0, 160);
      }
      if (essai === 1) journal(`  scène ${op.vers + 1} : fusion refusée (${refus}), second essai`);
    }
    if (refus) journal(`  scène ${op.retirer + 1} retirée sans fusion (${refus}) : sa voix « ${retiree} » n'est plus dite`);
  }
  const retirer = new Set(p.operations.map((x) => x.retirer));
  const { film: g, ajustements } = preparerFilm({ ...courant, scenes: courant.scenes.filter((_, k) => !retirer.has(k)) } as Film);
  writeFileSync(join(dossier, "storyboard.json"), JSON.stringify(sansCodes(g), null, 2));
  writeFileSync(join(dossier, "STORYBOARD.md"), storyboardMarkdown(g, ajustements));
  const synthese = o.synthese ?? (async (d: string) => (await import("./voix")).voixDuFilm(d).then((r) => r.film));
  const apres = dureeFilmImages(await synthese(dossier)) / FPS;
  journal(`voix : film de ${s1(avant)} s → ${s1(apres)} s`);
  return { applique: true, avant, apres, operations: p.operations };
}
