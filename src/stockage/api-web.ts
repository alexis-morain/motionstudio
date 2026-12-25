// API du studio web (lot W3) : les mêmes adresses que le studio local (src/serveur/api.ts), servies dans le navigateur
// par le service worker (ui/web/sw.ts) sur le stockage OPFS. Le studio (ui/src) ne change donc pas d'adresse ; seul
// le rendu, fait dans la page, passe ailleurs (ui/src/rendu-web.ts). Ce que le web ne fait pas encore (étude du site,
// Claude, voix, enregistrements) répond 501 avec un message en clair. Pur : se teste sous Bun sur un stockage mémoire.
import { detailProjet, dupliquerProjet, enregistrerStoryboard, ErreurProjet, exporterProjet, importerProjet, listerProjets } from "./projets";
import { PLAFOND_MODELE_DEFAUT, reglerPlafond } from "../claude/plafond";
import { PLAFONDS } from "../couts-commun";
import { lireJson, lireTexte, verifierChemin, verifierProjet, type Stockage } from "./stockage";
import { lireClicsVisite } from "../zoom/journal";
import { MODELES } from "../modeles";
import { annulerProjet, creerProjetSansSite, creerProjetSite } from "../web/projet-web";

const TYPES: Record<string, string> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", svg: "image/svg+xml", mp4: "video/mp4", webm: "video/webm",
  mp3: "audio/mpeg", wav: "audio/wav", m4a: "audio/mp4", woff2: "font/woff2", woff: "font/woff", ttf: "font/ttf", otf: "font/otf",
  json: "application/json", md: "text/markdown; charset=utf-8", txt: "text/plain; charset=utf-8", srt: "text/plain; charset=utf-8", vtt: "text/vtt", tsx: "text/plain; charset=utf-8",
};
const repondre = (corps: unknown, statut = 200) => new Response(JSON.stringify(corps), { status: statut, headers: { "content-type": "application/json; charset=utf-8" } });
const erreur = (message: string, statut = 400) => repondre({ erreur: message }, statut);
export const VIDEO_MAX_MO = 500; // vidéo d'une scène (20 s au plus à l'écran), enregistrement ou import converti
const PAS_ENCORE = "pas encore dans la version web : à faire dans le studio de l'app de bureau";

// Fichier d'un projet, avec les plages d'octets (lecture et déplacement dans les vidéos du lecteur).
async function servirMedia(s: Stockage, nom: string, chemin: string, req: Request): Promise<Response> {
  const b = await s.lire(nom, chemin);
  if (!b) return new Response("introuvable", { status: 404 });
  const type = TYPES[chemin.split(".").pop()!.toLowerCase()] ?? "application/octet-stream";
  const plage = req.headers.get("range")?.match(/bytes=(\d*)-(\d*)/);
  if (plage && (plage[1] || plage[2])) {
    const taille = b.size;
    const debut = plage[1] ? Number(plage[1]) : Math.max(0, taille - Number(plage[2]));
    const fin = plage[1] && plage[2] ? Math.min(Number(plage[2]), taille - 1) : taille - 1;
    if (debut >= taille) return new Response(null, { status: 416, headers: { "content-range": `bytes */${taille}` } });
    return new Response(b.slice(debut, fin + 1), { status: 206, headers: { "content-type": type, "content-range": `bytes ${debut}-${fin}/${taille}`, "accept-ranges": "bytes", "content-length": String(fin - debut + 1) } });
  }
  return new Response(b, { headers: { "content-type": type, "accept-ranges": "bytes", "content-length": String(b.size), "cache-control": "no-cache" } });
}

// `police` : Figtree, servie avec le studio (/polices/), copiée dans un projet sans site (lot W7).
export type OptionsApiWeb = { apresEcriture?: (projet: string) => void; police?: () => Promise<Blob> };

export function creerApiWeb(s: Stockage, o: OptionsApiWeb = {}) {
  const modifie = (nom: string) => o.apresEcriture?.(nom);
  return async function api(req: Request): Promise<Response | null> {
    const url = new URL(req.url);
    const m = url.pathname.split("/").filter(Boolean).map((x) => { try { return decodeURIComponent(x); } catch { return "\0"; } });
    const methode = req.method;
    try {
      if (m[0] === "media" && m.length >= 3) {
        if (methode !== "GET" && methode !== "HEAD") return erreur("méthode refusée", 405);
        return servirMedia(s, verifierProjet(m[1]), verifierChemin(m.slice(2).join("/")), req);
      }
      if (m[0] !== "api") return null;
      // Listes du studio local sans équivalent web pour l'instant : vides, l'interface s'en accommode.
      if (methode === "GET" && m[1] === "modeles" && m.length === 2) return repondre(MODELES);
      if (methode === "GET" && ["musiques", "marques", "bibliotheque"].includes(m[1]) && m.length === 2) return repondre(m[1] === "marques" || m[1] === "bibliotheque" ? [] : {});
      if (methode === "GET" && m[1] === "voix") return repondre({ mac: [], elevenlabs: [] });
      if (methode === "GET" && m[1] === "medias") return repondre({ fichiers: [], musiques: {}, bruitages: {} });
      if (methode === "GET" && m[1] === "couts") return repondre({ films: [], mois: [] });
      if (methode === "GET" && m[1] === "reglages") return repondre({ version: "web", outils: {}, elevenlabs: false, service: false, claude: { pret: true, branche: "cle" }, plafonds: { modele: { max: PLAFOND_MODELE_DEFAUT, devise: "USD" }, ...PLAFONDS }, mcp: "", dossiers: { projets: "navigateur (OPFS)" } });
      if (m[1] === "films" && m.length === 2) {
        if (methode === "GET") return repondre(await listerProjets(s));
        // Film sans site (lot W7) : projet et étude minimale ici, le storyboard est écrit ensuite par la page (Claude).
        const corps = await req.json().catch(() => ({})) as Record<string, unknown>;
        if (corps.sansSite === true && methode === "POST") {
          if (!o.police) return erreur("police du studio indisponible", 500);
          let nom: string;
          try { nom = await creerProjetSansSite(s, corps, await o.police(), MODELES); } catch (e) { return erreur((e as Error).message); }
          modifie(nom);
          return repondre({ nom }, 201);
        }
        // Film depuis un site (lot W5) : projet.json ici ; l'étude (service, Browser Run) et le storyboard sont menés
        // ensuite par la page, qui seule tient la session du service.
        if (methode === "POST" && typeof corps.url === "string" && corps.url) {
          let nom: string;
          try { nom = await creerProjetSite(s, corps, MODELES); } catch (e) { return erreur((e as Error).message); }
          modifie(nom);
          return repondre({ nom, etude: "page" }, 201);
        }
        return erreur("URL attendue (http ou https), ou un film sans site", 400);
      }
      if (m[1] === "films" && m[2] === "importer" && m.length === 3 && methode === "POST") {
        const nom = await importerProjet(s, await req.blob(), url.searchParams.get("nom") ?? "projet");
        modifie(nom);
        return repondre({ nom }, 201);
      }
      if (m[1] === "films" && m[2]) {
        const nom = verifierProjet(m[2]);
        const action = m.slice(3).join("/");
        if (action === "" && methode === "GET") {
          const d = await detailProjet(s, nom, { modele: req.headers.get("x-ms-plafond-modele") ?? undefined, images: req.headers.get("x-ms-plafond-images") ?? undefined });
          return d ? repondre(d) : erreur("film inconnu", 404);
        }
        if (action === "" && methode === "DELETE") { await s.supprimer(nom); modifie(nom); return repondre({ ok: true }); }
        if (action === "storyboard" && methode === "PUT") {
          const lu = Number(req.headers.get("x-date-storyboard") ?? 0) || undefined;
          const r = await enregistrerStoryboard(s, nom, await req.json(), lu);
          modifie(nom);
          return repondre(r);
        }
        if (action === "plafond" && methode === "PUT") {
          const { plafond } = await req.json() as { plafond?: unknown };
          let texte: string;
          try { texte = reglerPlafond(await lireTexte(s, nom, "projet.json"), plafond); } catch (e) { return erreur((e as Error).message); }
          await s.ecrire(nom, "projet.json", texte);
          modifie(nom);
          return repondre({ ok: true });
        }
        if (action === "annuler" && methode === "POST") {
          try { const message = await annulerProjet(s, nom); modifie(nom); return repondre({ message }); } catch (e) { return erreur((e as Error).message); }
        }
        if (action === "dupliquer" && methode === "POST") { const copie = await dupliquerProjet(s, nom); modifie(copie); return repondre({ nom: copie }, 201); }
        if (action === "exporter" && methode === "GET") {
          return new Response(await exporterProjet(s, nom), { headers: { "content-type": "application/zip", "content-disposition": `attachment; filename="${nom}.zip"` } });
        }
        if (action === "lint" && methode === "GET") return repondre(await (await import("./lint-projet")).lireLintProjet(s, nom));
        if (action === "forme" && methode === "GET") return repondre([]);
        if (action === "fichiers" && methode === "POST") {
          const formulaire = await req.formData();
          const f = formulaire.get("fichier");
          if (!(f instanceof File)) return erreur("fichier attendu (champ « fichier »)");
          const ext = (f.name.match(/\.(png|jpe?g|webp|svg)$/i)?.[1] ?? "").toLowerCase();
          if (!ext) return erreur("image attendue : png, jpg, webp ou svg");
          const etude = await lireJson<{ images?: { image: string; alt: string }[]; logo?: string | null; logoFond?: string | null }>(s, nom, "etude.json");
          if (formulaire.get("type") === "logo") {
            for (const x of await s.lister(nom)) if (/^logo\.(png|jpe?g|webp|svg)$/.test(x.chemin)) await s.supprimer(nom, x.chemin);
            const chemin = `logo.${ext}`;
            await s.ecrire(nom, chemin, f);
            if (etude) await s.ecrire(nom, "etude.json", JSON.stringify({ ...etude, logo: chemin, logoFond: null }, null, 2));
            const sb = await lireJson<{ da: Record<string, unknown> }>(s, nom, "storyboard.json");
            if (sb) await s.ecrire(nom, "storyboard.json", JSON.stringify({ ...sb, da: { ...sb.da, logo: chemin, logoFond: null } }, null, 2));
            modifie(nom);
            return repondre({ chemin }, 201);
          }
          const chemin = `images/${f.name.replace(/\.[^.]+$/, "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "image"}-${Date.now()}.${ext}`;
          await s.ecrire(nom, chemin, f);
          if (etude) await s.ecrire(nom, "etude.json", JSON.stringify({ ...etude, images: [...(etude.images ?? []), { image: chemin, alt: f.name.replace(/\.[^.]+$/, "") }] }, null, 2));
          modifie(nom);
          return repondre({ chemin }, 201);
        }
        // Vidéo de la scène « vidéo » (lot W6) : déjà convertie dans la page (MP4, images clés serrées, Mediabunny),
        // avec le journal des clics de l'enregistrement s'il y en a un (videos/<nom>.clics.json, zoom au rendu).
        // Choix d'un candidat généré (lot 0.5) ; la génération elle-même se fait dans la page (ui/src/medias-web.ts).
        const choix = /^scenes\/(\d+)\/choisir$/.exec(action);
        if (choix && methode === "POST") {
          const { chemin } = await req.json().catch(() => ({})) as { chemin?: unknown };
          if (typeof chemin !== "string") return erreur("chemin du candidat attendu");
          const { choisirCandidatProjet } = await import("../medias/medias-projet");
          try { await choisirCandidatProjet(s, nom, Number(choix[1]) - 1, chemin); } catch (e) { return erreur((e as Error).message); }
          modifie(nom);
          return repondre({ ok: true });
        }
        if (action === "videos" && methode === "POST") {
          const formulaire = await req.formData();
          const f = formulaire.get("fichier");
          if (!(f instanceof File)) return erreur("fichier vidéo attendu (champ « fichier »)");
          if (!/\.mp4$/i.test(f.name) && f.type !== "video/mp4") return erreur("MP4 attendu : la page convertit la vidéo avant de l'envoyer");
          if (f.size > VIDEO_MAX_MO * 1024 * 1024) return erreur(`vidéo de plus de ${VIDEO_MAX_MO} Mo : raccourcis-la`, 413);
          // Un MP4 commence par une boîte « ftyp » (octets 4 à 8).
          if (new TextDecoder().decode(new Uint8Array(await f.slice(4, 8).arrayBuffer())) !== "ftyp") return erreur("ce fichier n'est pas un MP4");
          const base = `${f.name.replace(/\.[^.]+$/, "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "video"}-${Date.now()}`;
          const clics = formulaire.get("clics");
          let journal: ReturnType<typeof lireClicsVisite> | null = null;
          if (typeof clics === "string" && clics) {
            try { journal = lireClicsVisite(clics); } catch { return erreur("journal des clics illisible"); }
          }
          await s.ecrire(nom, `videos/${base}.mp4`, f);
          if (journal?.clics.length) await s.ecrire(nom, `videos/${base}.clics.json`, JSON.stringify(journal, null, 2));
          modifie(nom);
          return repondre({ video: `videos/${base}.mp4`, clics: journal?.clics.length ?? 0 }, 201);
        }
        return erreur(PAS_ENCORE, 501);
      }
      return erreur(PAS_ENCORE, 501);
    } catch (e) {
      if (e instanceof ErreurProjet) return erreur(e.message, e.statut);
      const msg = String((e as Error)?.message ?? e);
      return erreur(msg, /refusé/.test(msg) ? 400 : 500);
    }
  };
}
