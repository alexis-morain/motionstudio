import type { exemplesFr } from "./exemples-fr";

// Gallery texts (23/12), same shape as exemples-fr.ts.
export const exemplesEn: typeof exemplesFr = {
  titre: "Examples",
  intro: "Six films made by MotionStudio from a website or a brief. Under each one, what it took: machine time, model attempts and what was edited, by hand or with a one-sentence request.",
  vide: "No examples in this version yet.",
  fictive: "fictional brand",
  modeles: { lancement: "Product launch", explainer: "Explainer or demo", entreprise: "Company presentation", social: "Social media post", temoignage: "Customer testimonial", annonce: "Announcement or event" },
  depuisSite: (hote: string) => `from ${hote}`,
  depuisBrief: "from a brief",
  dureeFilm: (s: string) => `${s} s film`,
  cout: (api: string) => `Cost: $0 on a subscription, ${api} at API prices.`,
  coutReel: (reel: string) => `Cost: ${reel}.`,
  creer: "Make a film like this one",
  regarder: "Watch with sound",
  lecture: (t: string) => `Play the preview of ${t}, muted`,
  comment: "How it was made",
  etape: (nom: string, temps: string, ok: boolean) => `${nom}: ${temps}${ok ? "" : " (failed, run again)"}`,
  etapes: { "étude et storyboard": "site study and storyboard", "storyboard": "storyboard", "rendu": "render", "voix off": "voice-over", "scène libre": "custom scene", "retouche": "edit request", "lint": "layout check" },
  commandes: "Exact commands and build log (docs/exemples.md, in French)",
  retouches: "Manual edits",
  sansRetouche: "None: this is the film as the engine made it.",
  vedetteLien: "See all six examples",
  vedetteLegende: (titre: string, preuve: string) => `${titre}. ${preuve}.`,
};
