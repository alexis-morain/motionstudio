// Enregistrement d'écran dans la page (lot W6) : getDisplayMedia et MediaRecorder. Deux modes :
//   « page »  l'onglet du studio lui-même (preferCurrentTab), découpé sur la page montrée (Region Capture de Chrome ;
//             sans elle, toute la fenêtre est filmée et l'appelant le dit). La page montrée est dans un iframe
//             sandbox d'une autre origine : ses clics arrivent par postMessage si elle porte SCRIPT_CLICS
//             (src/zoom/page-filmee.ts), sinon il n'y en a pas.
//   « libre » un autre onglet, une fenêtre ou l'écran, au choix de l'utilisateur : pas de clic, pas de zoom.
// Que l'onglet filmé soit bien celui du studio se vérifie par la « capture handle » (Chrome) ; ailleurs (Safari), pas de
// clic noté. Le résultat brut (WebM, clics, zone) passe ensuite par convertirPourScene et journalClicsPage.
import type { ClicPage, Zone } from "../zoom/clics-page";
import { lireClicPage } from "../zoom/page-filmee";

/** Region Capture absente (Safari, Firefox) : en mode « page », toute la fenêtre du studio est filmée. */
export const decoupagePossible = () => typeof (globalThis as { CropTarget?: unknown }).CropTarget !== "undefined";

export type ModeEnregistrement = "page" | "libre";
// Pourquoi il n'y aura pas de clic (texte dans le dictionnaire du studio).
export type SansClics = "libre" | "autre-onglet" | "onglet-inconnu";
export type Enregistrement = { video: Blob; clics: ClicPage[]; debut: number; zone: Zone; duree: number; clicsPossibles: boolean; raison?: SansClics; fenetreEntiere: boolean };
export type EnCours = { arreter(): Promise<Enregistrement>; fini: Promise<Enregistrement>; clicsPossibles: boolean; raison?: SansClics; fenetreEntiere: boolean };

type PisteCapture = MediaStreamTrack & { getCaptureHandle?: () => { handle?: string } | null; cropTo?: (c: unknown) => Promise<void> };

const TYPES = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm", "video/mp4"];

export async function demarrerEnregistrement(o: { mode: ModeEnregistrement; element?: HTMLElement; dureeMax?: number }): Promise<EnCours> {
  if (!navigator.mediaDevices?.getDisplayMedia || typeof MediaRecorder === "undefined") throw new Error("Ce navigateur ne permet pas d'enregistrer l'écran (getDisplayMedia, MediaRecorder).");
  const md = navigator.mediaDevices as MediaDevices & { setCaptureHandleConfig?: (c: { handle: string; exposeOrigin: boolean; permittedOrigins: string[] }) => void };
  const marque = `motion-studio-${crypto.randomUUID()}`;
  try { md.setCaptureHandleConfig?.({ handle: marque, exposeOrigin: false, permittedOrigins: ["*"] }); } catch { /* déjà posée ou non permise */ }
  const contraintes = o.mode === "page"
    ? { video: { frameRate: 30, displaySurface: "browser" }, audio: false, preferCurrentTab: true, selfBrowserSurface: "include", surfaceSwitching: "exclude" }
    : { video: { frameRate: 30 }, audio: false, selfBrowserSurface: "exclude" };
  const flux = await navigator.mediaDevices.getDisplayMedia(contraintes as DisplayMediaStreamOptions);
  const piste = flux.getVideoTracks()[0] as PisteCapture;
  const soiMeme = piste.getCaptureHandle?.()?.handle === marque;
  let raison: SansClics | undefined;
  let zone: Zone = { x: 0, y: 0, largeur: innerWidth, hauteur: innerHeight };
  let fenetreEntiere = o.mode === "page";
  if (o.mode === "page" && soiMeme && o.element) {
    const Cible = (globalThis as { CropTarget?: { fromElement(e: Element): Promise<unknown> } }).CropTarget;
    if (Cible && piste.cropTo) {
      await piste.cropTo(await Cible.fromElement(o.element));
      const r = o.element.getBoundingClientRect();
      zone = { x: r.left, y: r.top, largeur: r.width, hauteur: r.height };
      fenetreEntiere = false;
    }
  }
  if (o.mode === "libre") raison = "libre";
  else if (!soiMeme) raison = piste.getCaptureHandle ? "autre-onglet" : "onglet-inconnu";

  const clics: ClicPage[] = [];
  const nettoyages: (() => void)[] = [];
  const clicsPossibles = o.mode === "page" && soiMeme;
  if (clicsPossibles) {
    const noter = (decalX: number, decalY: number) => (e: PointerEvent) => { if (e.isPrimary && e.button === 0) clics.push({ t: performance.now(), x: e.clientX + decalX, y: e.clientY + decalY }); };
    const principal = noter(0, 0);
    addEventListener("pointerdown", principal, true);
    nettoyages.push(() => removeEventListener("pointerdown", principal, true));
    // Clics envoyés par la page filmée (iframe sandbox, autre origine) : seulement depuis un iframe de la zone filmée.
    const cadres = [...(o.element ?? document).querySelectorAll("iframe")];
    const message = (e: MessageEvent) => {
      const f = cadres.find((c) => c.contentWindow && e.source === c.contentWindow);
      const c = f ? lireClicPage(e.data) : null;
      if (!f || !c) return;
      const r = f.getBoundingClientRect();
      clics.push({ t: performance.now(), x: c.x + r.left + f.clientLeft, y: c.y + r.top + f.clientTop });
    };
    addEventListener("message", message);
    nettoyages.push(() => removeEventListener("message", message));
  }

  const type = TYPES.find((t) => MediaRecorder.isTypeSupported(t)) ?? "";
  const enregistreur = new MediaRecorder(flux, { ...(type ? { mimeType: type } : {}), videoBitsPerSecond: 12_000_000 });
  const morceaux: Blob[] = [];
  enregistreur.ondataavailable = (e) => { if (e.data.size) morceaux.push(e.data); };
  let debut = 0;
  let fin = 0;
  const demarre = new Promise<void>((ok) => { enregistreur.onstart = () => { debut = performance.now(); ok(); }; });
  const fini = new Promise<Enregistrement>((ok, echec) => {
    enregistreur.onstop = () => {
      fin = fin || performance.now();
      for (const n of nettoyages) n();
      for (const p of flux.getTracks()) p.stop();
      if (!morceaux.length) { echec(new Error("enregistrement vide")); return; }
      ok({ video: new Blob(morceaux, { type: enregistreur.mimeType || "video/webm" }), clics, debut, zone, duree: (fin - debut) / 1000, clicsPossibles, raison, fenetreEntiere });
    };
    enregistreur.onerror = (e) => echec(new Error(`enregistrement interrompu : ${String((e as ErrorEvent).message ?? e.type)}`));
  });
  const arreter = () => { if (enregistreur.state !== "inactive") { fin = performance.now(); enregistreur.stop(); } return fini; };
  piste.addEventListener("ended", () => { arreter(); }); // « Arrêter le partage » du navigateur
  enregistreur.start(1000);
  await demarre;
  if (o.dureeMax) setTimeout(() => { arreter(); }, o.dureeMax * 1000);
  return { arreter, fini, clicsPossibles, raison, fenetreEntiere };
}
