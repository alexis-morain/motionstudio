// Prise en main texts in English: same shape as aide-fr.ts (TextesAide).
import type { IdEtape } from "../visite-etapes";
import type { TextesAide } from "./aide-fr";

export const aideEn: TextesAide = {
  bienvenue: {
    titre: "A website or an idea becomes a launch film",
    texte: "Paste a website address, or describe your film in one sentence. Your AI model writes the storyboard, the studio checks the figures and the layout, then renders an MP4 in 16:9, 4:5, 1:1 or 9:16. Everything runs on your machine, no account needed.",
    texteWeb: "Describe your film in one sentence. Your AI model writes the storyboard, the studio checks the figures and the layout, then renders an MP4 in 16:9, 4:5, 1:1 or 9:16, in this browser, no account needed.",
    cheminAria: "How a film gets made",
    chemin: [
      { titre: "Studying the site", texte: "Colors, font, logo, screenshots and figures taken from the page." },
      { titre: "The storyboard", texte: "Written by your model, then checked: sourced figures, text that fits the frame." },
      { titre: "The render", texte: "An MP4, with voice-over and captions if you want them, ready to post." },
    ],
    cheminWeb: [
      { titre: "Your brief", texte: "The idea, the audience, the call to action, and your images if you have some." },
      { titre: "The storyboard", texte: "Written by your model, then checked: figures from the brief, text that fits the frame." },
      { titre: "The render", texte: "An MP4 computed in this browser, voice and captions included." },
    ],
    duree: "Expect one to three minutes for a 25-second film, depending on your model and your machine.",
    modelePret: "Your AI model is connected.",
    modeleAbsent: "Connect an AI model first: it is what writes the film.",
    brancher: "Connect my model",
    brancherWeb: "Enter my key in settings",
    commencer: "Make my first film, guided",
    exemples: "See example films",
    commentCaMarche: "How it works",
  },
  visite: {
    aria: "First film guide",
    etape: (n: number, total: number) => `Step ${n} of ${total}`,
    suivant: "Next", precedent: "Back", terminer: "Finish", fermer: "Close the guide",
    fermerAide: "Escape closes the guide. Restart it from “How it works”.",
    reprendre: (n: number, total: number) => `Resume the guide (${n} of ${total})`,
    etapes: {
      depart: { titre: "Starting point", texte: "A website: the studio takes its colors, logo, screenshots and figures. A brief: you describe the film and add your images afterwards." },
      modele: { titre: "Film template", texte: "Launch, explainer, social post… Each template suggests a length, a format and a voice-over. Everything stays editable." },
      duree: { titre: "Length and format", texte: "Pick a length or leave it on “Auto”. The format can be changed later in the editor, with nothing rewritten." },
      creer: { titre: "Start the film", texte: "Click the button: the project is created and the editor opens." },
      preparation: { titre: "The storyboard is being written", texte: "Your AI model writes the scenes, the studio checks them. It takes about a minute; you can stay on this page." },
      preparationBrief: { titre: "Write the storyboard", texte: "Add your images if you have some (they become scenes), then start writing: your AI model writes the scenes, the studio checks them." },
      scenes: { titre: "Scenes", texte: "Each block is a scene. Click one: the preview jumps to it and its text opens on the right, ready to edit." },
      demande: { titre: "Change it by asking", texte: "Write what you want changed, for example “shorter title”. Your model rewrites the scene, the studio checks it, and “Undo” goes back." },
      exporter: { titre: "Export", texte: "When you like the preview, open the export." },
      rendre: { titre: "Render the MP4", texte: "Pick some music if you want, then render the film. It takes about one second of computing per second of film." },
      telecharger: { titre: "Your film is ready", texte: "Download the MP4. For another format, change it at the top and render again: the scenes adapt." },
    } as Record<IdEtape | "preparationBrief", { titre: string; texte: string }>,
  },
  contexte: {
    ouvrir: (sujet: string) => `Help: ${sujet}`,
    libre: { sujet: "free scene", texte: "A free scene has no template: your AI model writes the animation code from the intent. The studio compiles it, tries it in the film’s format and reviews it before keeping it. Describe what should be seen and give the exact text." },
    timeline: { sujet: "timeline", texte: "Each block is a scene, its width is its length. Click to select it, drag its right edge to make it longer or shorter. The tracks below show transitions, voice, captions, sound effects and music." },
    style: { sujet: "colors and brand", texte: "Colors, logo and font come from the studied site or the brand kit. Here you change them for this film only. A brand (sidebar, “Brands”) keeps the palette, the logo and checked facts for the next films." },
    duree: {
      sujet: "film length",
      plus: (d: string, raison: "lecture" | "voix" | "scenes") => `You asked for ${d} s. The film is longer: ${raison === "voix" ? "each scene lasts at least as long as its voice-over" : "scenes are stretched so every line can be read"}. Shorten some text or remove a scene to get back to the length you wanted.`,
      moins: (d: string, raison: "lecture" | "voix" | "scenes") => `You asked for ${d} s. The film is shorter: ${raison === "voix" ? "the voice-over is shorter than planned" : "some scenes were shortened or removed"}. Lengthen a scene in the timeline, or add one.`,
      demandee: (d: string) => `asked: ${d} s`,
    },
  },
  page: {
    titre: "How it works",
    intro: "MotionStudio makes short launch and explainer films from a website or a brief. Your AI model writes, the studio checks and renders. No account, no watermark.",
    sections: [
      { titre: "What you need", texte: "A connected AI model: a Claude subscription, an API key or another provider depending on your version. It writes the storyboard, free scenes and requested changes. Rendering, free voices and captions don’t need it." },
      { titre: "From site to storyboard", texte: "Given an address, the studio opens the page and collects its colors, font, logo, screenshots and figures. Your model writes the scenes from what was collected. The studio rejects a figure that isn’t on the site or in the brief, and text that leaves the frame." },
      { titre: "Editing", texte: "Click a scene to edit its text on the right, or ask for the change in one sentence. The timeline sets lengths; the Style tab, colors and logo; the Audio tab, voice-over, captions and sound effects." },
      { titre: "Exporting", texte: "Rendering gives an MP4 in 720p, 1080p or 4K, plus SRT and VTT captions. The format (16:9, 4:5, 1:1, 9:16) is changed at the top of the editor: scenes adapt, nothing is rewritten." },
    ],
    relancer: "Restart the first film guide",
    exemples: "See films made with MotionStudio",
    lien: "How it works",
  },
};
