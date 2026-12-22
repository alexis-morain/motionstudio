// Fournisseur de musique générée : une interface, le fournisseur derrière. Mode local d'Alexis : treg (Lyria, plafond en
// en-tête, coût lu dans la réponse). Version publique (app de bureau, MS_APP_PUBLIQUE=1) : le service MotionStudio, qui
// appelle Lyria par l'API Gemini avec sa clé et débite des crédits (lot 0.5, fournisseurMusiqueParDefaut).
import { writeFileSync } from "node:fs";
import { modePublic } from "../forfait/cle";
import { clientMediasService, type ClientMediasService } from "../fournisseurs/client-service";

export type DemandeMusique = {
  /** Durée visée du film, en secondes : choisit le modèle, la coupe se fait après. */
  duree: number;
  humeur: string;
  prompt: string;
  /** Où écrire le MP3 brut. */
  sortie: string;
  /** Plafond de CET appel en dollars, passé à treg (X-Treg-Route-Max-Cost). */
  plafondAppel?: number;
  /** Clé d'idempotence (service) : la même demande relancée n'est pas payée deux fois. */
  idempotence?: string;
};

export type MusiqueGeneree = {
  fichier: string;
  cout: number;
  fournisseur: string;
  /** Débuts de sections en secondes, si le fournisseur en renvoie. */
  sections?: number[];
};

export interface FournisseurMusique {
  nom: string;
  generer(demande: DemandeMusique): Promise<MusiqueGeneree>;
}

/** Modèles Lyria exposés par treg. `modele` est le paramètre de chemin de l'API Gemini. */
export const MODELES_LYRIA = {
  clip: { outil: "google-ai.music-gen.lyria-3-clip", modele: "lyria-3-clip-preview", cout: 0.04, dureeMax: 30 },
  "3.5": { outil: "google-ai.music-gen.lyria-3-5", modele: "lyria-3.5", cout: 0.08, dureeMax: 180 },
} as const;
export type IdModele = keyof typeof MODELES_LYRIA;

export { lireSections } from "./musique-commun";
import { lireSections } from "./musique-commun";

type ReponseTreg = {
  result?: { candidates?: { finishReason?: string; content?: { parts?: { text?: string; inlineData?: { data?: string } }[] } }[] };
  _treg?: { charged_micro?: number };
};

/** Lit la réponse de `treg --json call` : MP3 en base64, texte des sections, coût réellement facturé. */
export function extraireReponseLyria(rep: unknown): { mp3: Buffer; sections: number[]; cout: number | null } {
  const parts = (rep as ReponseTreg)?.result?.candidates?.[0]?.content?.parts ?? [];
  const data = parts.find((p) => p.inlineData?.data)?.inlineData?.data;
  if (!data) throw new Error("Lyria n'a renvoyé aucun audio");
  const texte = parts.map((p) => p.text ?? "").join("\n");
  const micro = (rep as ReponseTreg)._treg?.charged_micro;
  return { mp3: Buffer.from(data, "base64"), sections: lireSections(texte), cout: typeof micro === "number" ? micro / 1e6 : null };
}

export function commandeTreg(modele: (typeof MODELES_LYRIA)[IdModele], prompt: string, plafondAppel: number): string[] {
  return [
    "treg", "--json", "call", modele.outil,
    "--method", "POST",
    "--query", `model=${modele.modele}`,
    "-H", `X-Treg-Route-Max-Cost: ${plafondAppel}`,
    "--data", JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
  ];
}

export function fournisseurTreg(id: IdModele): FournisseurMusique {
  const modele = MODELES_LYRIA[id];
  return {
    nom: `lyria-${id}`,
    async generer(d) {
      const plafond = d.plafondAppel ?? modele.cout;
      const p = Bun.spawn(commandeTreg(modele, d.prompt, plafond), { stdout: "pipe", stderr: "pipe" });
      const [sortie, erreur, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
      if (code !== 0) throw new Error(`treg a échoué (code ${code}) : ${(erreur || sortie).slice(0, 300)}`);
      const r = extraireReponseLyria(JSON.parse(sortie));
      writeFileSync(d.sortie, r.mp3);
      // Coût facturé si treg le dit, sinon le prix catalogue (jamais 0 par défaut : le plafond doit rester prudent).
      return { fichier: d.sortie, cout: r.cout ?? modele.cout, fournisseur: `lyria-${id}`, sections: r.sections.length ? r.sections : undefined };
    },
  };
}

/** Lyria par le service MotionStudio (version publique) : crédits débités par le service, coût réel rendu par lui. */
export function fournisseurMusiqueService(client: ClientMediasService): FournisseurMusique {
  return {
    nom: "service",
    async generer(d) {
      const r = await client.musique({ prompt: d.prompt, duree: Math.round(d.duree * 100) / 100, idempotence: d.idempotence ?? `musique-${crypto.randomUUID()}` });
      writeFileSync(d.sortie, r.octets);
      const sections = lireSections(r.texte);
      return { fichier: d.sortie, cout: r.cout, fournisseur: `service:${r.modele}`, sections: sections.length ? sections : undefined };
    },
  };
}

type Env = Record<string, string | undefined>;

/** Service du moteur en version publique : adresse et session posées par l'app (MS_WORKER_URL, MS_WORKER_JETON). */
export function clientServiceDuMoteur(env: Env = process.env, f?: typeof fetch): ClientMediasService {
  const url = env.MS_WORKER_URL;
  if (!url) throw new Error("médias générés : aucun service réglé (MS_WORKER_URL) ; le régler dans Réglages › Service");
  return clientMediasService({ url, jeton: () => env.MS_WORKER_JETON ?? "", fetch: f });
}

/** treg en mode local d'Alexis, le service en version publique (jamais treg chez un client : ni compte ni clé). */
export function fournisseurMusiqueParDefaut(id: IdModele, env: Env = process.env): FournisseurMusique {
  return modePublic(env) ? fournisseurMusiqueService(clientServiceDuMoteur(env)) : fournisseurTreg(id);
}
