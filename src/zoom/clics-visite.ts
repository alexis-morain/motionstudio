// Clics d'une visite Playwright : journal daté, écrit dans <dossier>/videos/<nom>.clics.json
// { largeur, hauteur, clics: [{ t, x, y }] }, t en secondes depuis le début de l'enregistrement.
//
// Usage dans enregistrer.ts (visiter) :
//   const journal = creerJournalClics(1440, 900);          // juste avant newContext (recordVideo démarre à newPage)
//   const page = await contexte.newPage();  journal.demarrer();
//   await journal.cliquer(page, "a.cta");                   // ou journal.cliquerA(page, x, y)
//   ...
//   journal.ecrire(join(dossier, "videos", `${nom}.clics.json`));
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { Clic } from "./zoom";

import type { JournalClics } from "./journal";

export * from "./journal";

type PageMinimale = {
  mouse: { move(x: number, y: number, o?: { steps?: number }): Promise<void>; click(x: number, y: number): Promise<void> };
  locator(sel: string): { first(): { scrollIntoViewIfNeeded(): Promise<void>; boundingBox(): Promise<{ x: number; y: number; width: number; height: number } | null> } };
  waitForTimeout(ms: number): Promise<void>;
};

export function creerJournalClics(largeur: number, hauteur: number, maintenant: () => number = Date.now) {
  const clics: Clic[] = [];
  let debut = maintenant();
  let fin: number | null = null;
  const noter = (x: number, y: number) => {
    clics.push({ t: Math.max(0, Math.round(maintenant() - debut) / 1000), x: Math.round(x), y: Math.round(y) });
  };
  return {
    // À appeler quand la vidéo commence (création de la page).
    demarrer() {
      debut = maintenant();
    },
    noter,
    // À appeler juste avant de fermer le contexte (fin de la vidéo).
    terminer() {
      fin = maintenant();
    },
    // Déplace la souris en douceur puis clique ; le clic est daté au moment de l'appui.
    async cliquerA(page: PageMinimale, x: number, y: number) {
      await page.mouse.move(x, y, { steps: 18 });
      await page.waitForTimeout(150);
      noter(x, y);
      await page.mouse.click(x, y);
    },
    // Clique au centre d'un élément (le fait défiler dans la vue d'abord).
    async cliquer(page: PageMinimale, selecteur: string) {
      const el = page.locator(selecteur).first();
      await el.scrollIntoViewIfNeeded();
      const b = await el.boundingBox();
      if (!b) throw new Error(`élément introuvable pour le clic : ${selecteur}`);
      await this.cliquerA(page, b.x + b.width / 2, b.y + b.height / 2);
    },
    // dureeVideo : durée réelle de l'enregistrement. Playwright n'enregistre rien pendant le chargement de la page,
    // la vidéo est alors plus courte que le temps écoulé : les dates reculent d'autant (mesuré : environ 2 s).
    journal(dureeVideo?: number): JournalClics {
      const ecart = fin !== null && dureeVideo ? Math.max(0, (fin - debut) / 1000 - dureeVideo) : 0;
      return { largeur, hauteur, clics: clics.map((c) => ({ ...c, t: Math.max(0, Math.round((c.t - ecart) * 1000) / 1000) })) };
    },
    ecrire(chemin: string, dureeVideo?: number) {
      mkdirSync(dirname(chemin), { recursive: true });
      writeFileSync(chemin, JSON.stringify(this.journal(dureeVideo), null, 2));
    },
  };
}
