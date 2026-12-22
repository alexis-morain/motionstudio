// FAUX ANTHROPIC, LOCAL SEULEMENT (lot W7) : réponses écrites d'avance, reconnues à la consigne de chaque route, pour
// essayer de bout en bout la création d'un film sans compte ni dépense (studio web, service local, tests). Elles passent
// les contrôles du moteur : charte lisible, storyboard sans chiffre inventé ni mot banni, scène libre qui compile et
// tient dans le cadre, relecture sans défaut bloquant, retouche de la même scène, doublage à l'identique. Utilisées par
// `faux-anthropic.ts --films` et par les tests.

export const CHARTE_FACTICE = {
  fond: "#f7f5f0", texte: "#1a1a1a", accent: "#c2410c", surface: "#ffffff", bordure: "#e7e2d8", texteSecondaire: "#4a4a4a",
  rayon: { carte: 16, bouton: 8 }, ombre: "douce", palette: ["#c2410c", "#1a1a1a", "#7c8a6a"], police: "Fraunces", ton: "Sobre et chaleureux, comme un atelier.",
};

export const INTENTION_FACTICE = "Le mot « atelier » se pose au centre, puis une ligne d'accent se dessine dessous.";
export const TITRE_LIBRE = "L'atelier ouvre";

export const STORYBOARD_FACTICE = {
  scenes: [
    { type: "accroche", duree: 3, lignes: ["Un atelier de quartier", "qui répare ce qui compte."] },
    { type: "libre", duree: 4, intention: INTENTION_FACTICE, repli: { type: "accroche", duree: 4, lignes: ["L'atelier ouvre."] } },
    { type: "fin", duree: 4, marque: "Atelier Dubois", phrase: "Réparer plutôt que jeter.", cta: "Passez nous voir" },
  ],
};

// Scène libre : texte dans les props, couleurs de la charte, placée dans la zone sûre (tous formats).
export const CODE_LIBRE = `import { Fond, MotsMontants, useZone, useDA, useProgres, titre } from "ms-kit";

export default function Scene({ duree, props }: { duree: number; props: { titre: string } }) {
  const z = useZone();
  const da = useDA();
  const p = useProgres(0.8, 0.8);
  return (
    <Fond dureeScene={duree}>
      <div style={{ position: "absolute", left: z.left, top: z.top + z.hauteur * 0.35, width: z.largeur, textAlign: "center" }}>
        <MotsMontants texte={props.titre} debut={0.3} style={{ ...titre, fontSize: 96 }} />
        <div style={{ margin: "32px auto 0", height: 8, width: z.largeur * 0.4 * p, background: da.accent }} />
      </div>
    </Fond>
  );
}
`;

export const RELECTURE_FACTICE = { bloquants: [], remarques: ["La ligne d'accent pourrait être un peu plus épaisse."] };
export const LIGNE_RETOUCHEE = "Un atelier près de chez vous";

function retouche(prompt: string): string {
  const m = /Scène \d+ sur \d+ :\n([\s\S]*?)\n\nScènes voisines/.exec(prompt);
  const s = m ? JSON.parse(m[1]) as Record<string, unknown> : {};
  if (Array.isArray(s.lignes)) s.lignes = [LIGNE_RETOUCHEE, ...(s.lignes as string[]).slice(1)];
  else if (typeof s.phrase === "string") s.phrase = LIGNE_RETOUCHEE;
  return JSON.stringify(s);
}

// Doublage : chaque texte rendu tel quel (mêmes longueurs, mêmes nombres) ; un faux, pas une traduction.
function doublage(prompt: string): string {
  const lignes = prompt.split("Textes à traduire (scène par scène) :\n")[1]?.split("\n").filter((l) => l.startsWith("{")) ?? [];
  const scenes = lignes.map((l) => ({ textes: Object.fromEntries(Object.entries((JSON.parse(l) as { textes: Record<string, { texte: string }> }).textes).map(([c, v]) => [c, v.texte])) }));
  return JSON.stringify({ scenes });
}

/** Réponse écrite d'avance pour le prompt d'une route ; null si la consigne n'est pas reconnue. */
/** Fiche d'un film de référence (lot W8) : un plan décrit par plan détecté, mêmes bornes que celles du prompt. */
function ficheFactice(prompt: string) {
  const plans = [...prompt.matchAll(/- Plan (\d+) : ([\d,]+) s à ([\d,]+) s/g)].map((m) => ({ debut: Number(m[2].replace(",", ".")), fin: Number(m[3].replace(",", ".")), description: `Plan ${m[1]} de la référence` }));
  return { accroche: "Une accroche franche dans les premières secondes", plans, rythme: `${plans.length} plans, rythme posé`, reste: ["l'ordre des plans"], remplace: ["la marque", "les textes"] };
}

export function reponseFactice(prompt: string): string | null {
  if (prompt.startsWith("Tu choisis la charte graphique")) return JSON.stringify(CHARTE_FACTICE);
  if (prompt.startsWith("Tu écris UNE scène")) return `\`\`\`json\n${JSON.stringify({ titre: TITRE_LIBRE })}\n\`\`\`\n\`\`\`tsx\n${CODE_LIBRE}\`\`\``;
  if (prompt.startsWith("Tu relis une scène")) return JSON.stringify(RELECTURE_FACTICE);
  if (prompt.startsWith("Tu modifies UNE scène")) return retouche(prompt);
  if (prompt.startsWith("Tu traduis les textes")) return doublage(prompt);
  if (prompt.includes("Schéma JSON d'une scène")) return JSON.stringify(STORYBOARD_FACTICE);
  if (prompt.startsWith("Tu analyses une vidéo de référence")) return JSON.stringify(ficheFactice(prompt));
  return null;
}

/** Corps de réponse de l'API Messages, comme Anthropic (jetons inventés mais stables). */
export function messageFactice(model: string, prompt: string) {
  const texte = reponseFactice(prompt) ?? '{"ok": true}';
  return { id: "local", type: "message", model, content: [{ type: "text", text: texte }], stop_reason: "end_turn",
    usage: { input_tokens: Math.ceil(prompt.length / 3), output_tokens: Math.ceil(texte.length / 3) } };
}

// CORS comme l'API d'Anthropic avec l'en-tête d'accès direct du navigateur (préflight accepté le 8/12, plan 11.5).
export const CORS_ANTHROPIC = {
  "access-control-allow-origin": "*", "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": "content-type, x-api-key, anthropic-version, anthropic-dangerous-direct-browser-access",
  "access-control-max-age": "600",
};
