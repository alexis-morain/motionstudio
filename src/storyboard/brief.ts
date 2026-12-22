// Brief guidé (lot 5.3) : quatre champs facultatifs, chacun à sa place dans le prompt du storyboard. Le brief libre
// reste possible à côté. Les textes du brief guidé comptent aussi comme sources (chiffres, contact de fin).
export type BriefGuide = { histoire?: string; rythme?: string; look?: string; fin?: string };
const CHAMPS = ["histoire", "rythme", "look", "fin"] as const;

export function lireBriefGuide(brut: unknown): BriefGuide {
  const r: BriefGuide = {};
  if (!brut || typeof brut !== "object") return r;
  for (const k of CHAMPS) {
    const v = (brut as Record<string, unknown>)[k];
    if (typeof v !== "string" || !v.trim()) continue;
    if (v.length > 800) throw new Error(`brief guidé : « ${k} » dépasse 800 caractères`);
    r[k] = v.trim().replace(/\s+/g, " ");
  }
  return r;
}

export function consigneBriefGuide(b: BriefGuide): string {
  const l: string[] = [];
  if (b.histoire) l.push(`- Histoire (du début à la fin) : ${b.histoire}. L'ordre des scènes suit cette histoire.`);
  if (b.rythme) l.push(`- Rythme : ${b.rythme}. Règle les durées et l'enchaînement des scènes sur lui.`);
  if (b.look) l.push(`- Look : ${b.look}. Choisis les scènes, les transitions et les maquettes qui vont dans ce sens (la charte reste celle de la marque).`);
  if (b.fin) l.push(`- Fin : la scène "fin" reprend ceci pour sa phrase et son appel à l'action : ${b.fin}`);
  return l.length ? `Brief guidé d'Alexis, à respecter :\n${l.join("\n")}` : "";
}

export const texteBriefGuide = (b: BriefGuide) => CHAMPS.map((k) => b[k] ?? "").join(" ");
