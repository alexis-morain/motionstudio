// Classe Durable Object du conteneur « film de référence » (lot W8, décision W-6) : un conteneur par téléchargement,
// lancé à la demande, sans stockage ni état. Image : service/conteneur/ (yt-dlp et ffmpeg derrière serveur.py).
// Exportée par src/entree.ts ; ne s'importe pas hors du Worker (cloudflare:workers n'existe pas sous Bun).
import { DurableObject } from "cloudflare:workers";
import type { Env } from "./config";

const PORT = 8080;
// Le conteneur s'éteint 20 s après le dernier échange ; le Worker l'arrête tout de suite après le téléchargement (arreter).
const INACTIVITE_MS = 20_000;
const ATTENTE_PRET_S = 40;

export class ReferenceContainer extends DurableObject<Env> {
  private demarrage: Promise<void> | undefined;

  private async pret(): Promise<void> {
    const c = this.ctx.container!;
    if (!c.running) c.start({ enableInternet: true }); // yt-dlp joint les plateformes : Internet sortant nécessaire
    await c.setInactivityTimeout(INACTIVITE_MS);
    const port = c.getTcpPort(PORT);
    for (let essai = 0; essai < ATTENTE_PRET_S * 5; essai++) {
      try {
        const r = await port.fetch("http://container/health", { signal: AbortSignal.timeout(1000) });
        await r.body?.cancel();
        if (r.ok) return;
      } catch { /* le serveur n'écoute pas encore */ }
      await scheduler.wait(200);
    }
    throw new Error(`le conteneur n'a pas répondu en ${ATTENTE_PRET_S} s`);
  }

  async fetch(request: Request): Promise<Response> {
    this.demarrage ??= this.pret().finally(() => { this.demarrage = undefined; });
    await this.demarrage;
    const url = new URL(request.url);
    url.protocol = "http:";
    url.host = "container";
    const transmise = new Request(url, request);
    transmise.headers.delete("host");
    return this.ctx.container!.getTcpPort(PORT).fetch(transmise);
  }

  /** Arrêt immédiat après le téléchargement : le conteneur ne se facture plus. */
  async arreter(): Promise<void> {
    await this.ctx.container?.destroy("téléchargement terminé").catch(() => {});
  }
}
