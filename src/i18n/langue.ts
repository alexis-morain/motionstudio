// Langue de l'interface (lot 1.4), distincte de la langue d'un film (src/langue/) : français ou anglais. Le réglage de
// l'utilisateur l'emporte ; « auto » suit la langue du système ou du navigateur, et l'anglais quand elle n'est ni l'une
// ni l'autre. Formats de nombres, montants et dates selon cette langue. Pur : studio, app, prompts et service.

export const LANGUES_INTERFACE = ["fr", "en"] as const;
export type LangueInterface = (typeof LANGUES_INTERFACE)[number];
export type ReglageLangue = LangueInterface | "auto";

const estLangue = (v: unknown): v is LangueInterface => (LANGUES_INTERFACE as readonly unknown[]).includes(v);

export function lireReglageLangue(v: unknown): ReglageLangue {
  return estLangue(v) ? v : "auto";
}

/** Première langue reconnue dans la liste du système (navigator.languages, LANG), sinon l'anglais. */
export function langueDuSysteme(langues: readonly string[]): LangueInterface {
  for (const l of langues) {
    const code = String(l).slice(0, 2).toLowerCase();
    if (estLangue(code)) return code;
  }
  return "en";
}

export function choisirLangue(reglage: unknown, langues: readonly string[]): LangueInterface {
  const r = lireReglageLangue(reglage);
  return r === "auto" ? langueDuSysteme(langues) : r;
}

export const LOCALES: Record<LangueInterface, string> = { fr: "fr-FR", en: "en-US" };

/** Nombre à `decimales` chiffres fixes : virgule en français (comme le studio l'écrivait déjà), point en anglais. */
export function formaterNombre(n: number, langue: LangueInterface, decimales?: number): string {
  const t = decimales === undefined ? String(n) : n.toFixed(decimales);
  return langue === "fr" ? t.replace(".", ",") : t;
}

const SYMBOLES: Record<string, string> = { EUR: "€", USD: "$" };

/** Montant à deux décimales : « 0,09 € » en français, « €0.09 » en anglais ; une devise sans symbole garde son code. */
export function formaterMontant(n: number, devise: string, langue: LangueInterface): string {
  const v = formaterNombre(n, langue, 2);
  const s = SYMBOLES[devise];
  if (!s) return `${v} ${devise}`;
  return langue === "fr" ? `${v} ${s}` : `${s}${v}`;
}

/** Date et heure courtes (versions d'un film). */
export function formaterDate(d: Date | string | number, langue: LangueInterface): string {
  return new Date(d).toLocaleString(LOCALES[langue], { dateStyle: "short", timeStyle: "short" });
}

/** Aujourd'hui, hier, il y a n jours (moins d'une semaine), puis le jour et le mois. */
export function dateRelative(ms: number, langue: LangueInterface, maintenant = Date.now()): string {
  const j = Math.floor((maintenant - ms) / 86_400_000);
  if (langue === "en") {
    if (j <= 0) return "today";
    if (j === 1) return "yesterday";
    if (j < 7) return `${j} days ago`;
  } else {
    if (j <= 0) return "aujourd’hui";
    if (j === 1) return "hier";
    if (j < 7) return `il y a ${j} jours`;
  }
  return new Date(ms).toLocaleDateString(LOCALES[langue], { day: "numeric", month: "short" });
}
