// Parcours Playwright de la coque (lot 5.8) : accueil → marque → film → médias → réglages, à 1440 et 1024 px,
// chaque page aussi par son lien direct. Studio lancé sur le port 4318 : bun scripts/ms.ts ui --port 4318
// Usage : bun scripts/parcours-coque.ts <dossier des captures>   (demande une marque « saasradar » et un film test-zoom)
import { chromium } from "playwright";
const S = process.argv[2];
for (let i = 0; i < 60; i++) { try { await fetch("http://localhost:4318/api/films"); break; } catch { await Bun.sleep(1000); } }
const b = await chromium.launch();
const erreurs: string[] = [];
const r: Record<string, unknown> = {};
for (const l of [1440, 1024]) {
  const p = await b.newPage({ viewport: { width: l, height: 900 } });
  p.on("pageerror", (e) => erreurs.push(`${l} ${e}`));
  p.on("console", (m) => { if (m.type() === "error") erreurs.push(`${l} ${m.text()}`); });
  // Parcours : accueil → marque → film → médias → réglages, chaque page depuis la barre.
  await p.goto("http://localhost:4318/#/");
  await p.getByRole("heading", { name: "Un film, à partir de quoi ?" }).waitFor();
  await p.screenshot({ path: `${S}/coque-accueil-${l}.png`, fullPage: true });
  const nav = p.getByRole("navigation", { name: "Navigation" });
  await nav.getByRole("link", { name: "Marques" }).click();
  await p.getByRole("link", { name: /SaaS Radar/ }).first().click();
  await p.getByRole("heading", { name: "Faits validés" }).waitFor();
  await p.screenshot({ path: `${S}/coque-marque-${l}.png`, fullPage: true });
  await p.getByRole("link", { name: "Faire un film" }).click();
  await p.getByRole("heading", { name: "Nouveau film" }).waitFor();
  r[`marque-preselectionnee-${l}`] = await p.getByRole("button", { name: /Une marque/ }).getAttribute("aria-pressed");
  await nav.getByRole("link", { name: "Films" }).click();
  await p.getByPlaceholder("Rechercher un film").fill("test-zoom");
  await p.getByRole("link", { name: /Ouvrir/ }).first().click();
  await p.getByLabel("Timeline").waitFor();
  await p.goto("http://localhost:4318/#/medias");
  await p.getByRole("heading", { name: "Médias" }).waitFor();
  await p.waitForTimeout(800);
  await p.screenshot({ path: `${S}/coque-medias-${l}.png` });
  await p.getByRole("navigation", { name: "Navigation" }).getByRole("link", { name: "Réglages" }).click();
  await p.getByRole("link", { name: "Coûts" }).click();
  await p.getByRole("heading", { name: "Par mois" }).waitFor();
  await p.screenshot({ path: `${S}/coque-reglages-${l}.png` });
  for (const route of ["bibliotheque", "films", "marques/saasradar", "reglages/generation"]) {
    await p.goto(`http://localhost:4318/#/${route}`);
    await p.waitForTimeout(400);
    r[`${route}-${l}`] = await p.locator("h1").first().textContent();
  }
  r[`debordement-${l}`] = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  await p.close();
}
console.log(JSON.stringify({ ...r, erreurs }, null, 1));
await b.close();
