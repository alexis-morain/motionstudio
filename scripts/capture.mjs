// Capture d'un site pour une maquette : 1440 x 3200, haut de page.
// Usage : PW=<chemin vers playwright> node scripts/capture.mjs <url> <sortie.png>
const pw = await import(process.env.PW);
const chromium = pw.chromium ?? pw.default.chromium;
const [url, sortie] = process.argv.slice(2);
const navigateur = await chromium.launch();
const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto(url, { waitUntil: "load", timeout: 45000 });
await page.waitForTimeout(1500);
await page.screenshot({ path: sortie, clip: { x: 0, y: 0, width: 1440, height: 3200 }, fullPage: true });
await navigateur.close();
console.log("ok", sortie);
