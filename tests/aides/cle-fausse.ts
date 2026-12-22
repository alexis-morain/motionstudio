// Claude du studio web par la clé du visiteur, contre un faux Anthropic sur la boucle locale (permis par MS_ESSAIS=1).
// Le faux répond avec `repondre(corps)` ; la page reçoit l'adresse et une clé factice par les réglages.
import type { Page } from "playwright";
import { CORS_ANTHROPIC, messageFactice } from "../../service/scripts/reponses-films";

export const CLE_FAUSSE = "sk-ant-api03-" + "w".repeat(95);
type Corps = { model: string; messages: { content: { type: string; text?: string }[] }[] };
export const promptDeCorps = (c: Corps) => c.messages[0].content.filter((b) => b.type === "text").map((b) => b.text).join("\n");

export function fauxAnthropic(surAppel?: (c: Corps) => void) {
  return Bun.serve({ hostname: "127.0.0.1", port: 0, async fetch(req) {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_ANTHROPIC });
    const corps = await req.json() as Corps;
    surAppel?.(corps);
    return Response.json(messageFactice(corps.model, promptDeCorps(corps)), { headers: CORS_ANTHROPIC });
  } });
}

/** À appeler sur une page déjà chargée (studio ouvert) : adresse du faux, puis clé saisie dans Réglages › Claude. */
export async function poserCleFausse(page: Page, studio: string, port: number) {
  await page.evaluate((u) => localStorage.setItem("ms-anthropic-url", u), `http://127.0.0.1:${port}/v1/messages`);
  await page.goto(`${studio}/#/reglages/claude`);
  await page.fill("input[type=password]", CLE_FAUSSE);
  await page.click("button:has-text('Enregistrer la clé')");
  await attendreCleGardee(page);
}

/**
 * Attend que la clé soit réellement écrite : le bandeau de confirmation ET la ligne d'état, tous deux en texte EXACT.
 * Un sélecteur « text=Clé enregistrée. » trouverait déjà « Aucune clé enregistrée. » (sous-chaîne, sans casse) et le
 * test lirait le coffre avant l'écriture.
 */
export async function attendreCleGardee(page: Page) {
  await page.getByText("Clé enregistrée.", { exact: true }).waitFor({ timeout: 15_000 });
  await page.getByText("Clé gardée dans ce navigateur, protégée contre la copie du profil.", { exact: true }).waitFor({ timeout: 15_000 });
}
