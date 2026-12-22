// Page de rendu dans le navigateur (lots W1 à W3). Trois usages, même code de rendu (src/web/page-rendu.ts) :
// - pilotée par `ms rendre --moteur web`, le MCP et le test (tests/rendu-web.test.ts) : lit le film par HTTP et renvoie
//   le fichier au serveur local qui l'a ouverte (window.msRendu) ;
// - `?auto=1` : rend seule et renvoie son bilan (Safari, qui ne se pilote pas sans `safaridriver --enable`) ;
// - `?isole=1` : cadre isolé du studio web (iframe sans origine) ; reçoit les fichiers du film en données par
//   postMessage, renvoie le MP4 ; n'a accès ni à OPFS ni au stockage de la page du studio (src/web/protocole-rendu.ts).
import "./sans-navigation";
import "./sans-stockage";
import { lireVersRendu, type DuRendu } from "../../src/web/protocole-rendu";
import { versionPublique } from "../../src/forfait/cle";
import { armerEnvoi, controleDepuisSource, envoyer, imageDeReference, imagesDepuisSource, rendreDepuisSource, rendrePourLeServeur, type BilanPage, type DemandeRendu, type QualiteWeb } from "../../src/web/page-rendu";

declare global { interface Window { msRendu: { rendre: (d: DemandeRendu) => Promise<BilanPage> } } }

document.title = "Motion Studio : rendu prêt";
// Ce que la construction a figé : app/construire.ts refuse une page construite sans les constantes publiques ; ce
// marqueur les fait entrer dans le bundle, où le contrôle des pages construites cherche une constante restée.
(window as unknown as { msVersionConstruite: unknown }).msVersionConstruite = { public: versionPublique() };

const q = new URLSearchParams(location.search);
const o = location.origin;
// Page pilotée par le CLI (quatrième retour du checker) : le jeton d'envoi est pris au serveur local avant toute scène
// et gardé dans le module (src/web/page-rendu.ts) ; `msRendu` n'apparaît qu'ensuite.
if (!q.get("isole") && !q.get("reference")) {
  armerEnvoi(o).then(() => {
    window.msRendu = { rendre: rendrePourLeServeur };
    if (q.get("auto")) {
      document.title = "Motion Studio : rendu en cours";
      rendrePourLeServeur({ film: `${o}/film`, bruitages: `${o}/bruitages`, sortie: `${o}/sortie`, progression: `${o}/progression`, qualite: (q.get("qualite") ?? "1080p") as QualiteWeb, durcir: q.get("durcir") === "1" })
        .then((b) => envoyer(`${o}/bilan`, JSON.stringify(b)))
        .finally(() => { document.title = "Motion Studio : rendu fini"; });
    }
  }).catch((e) => { document.title = `Motion Studio : ${String(e)}`; });
}

// Page de référence du filigrane (CLI) : ouverte seule, dans un autre navigateur, sans scène ; dessine la pastille et
// l'envoie avec le jeton de référence, donné une fois par le serveur local, avant le rendu.
if (q.get("reference")) {
  fetch(`${o}/jeton-reference`).then((r) => r.text()).then(async (jeton) => {
    const cible = `${o}/filigrane?jeton=${encodeURIComponent(jeton)}`;
    try { await fetch(cible, { method: "POST", body: await imageDeReference(`${o}/film`, (q.get("qualite") ?? "1080p") as QualiteWeb) }); }
    catch (e) { await fetch(`${cible}&erreur=${encodeURIComponent(String(e))}`, { method: "POST" }); }
    finally { document.title = "Motion Studio : rendu fini"; } // l'app ferme sa fenêtre à ce titre
  });
}

if (q.get("isole")) {
  // Référence prise avant tout code de scène ; le jeton de la demande reste dans cette fermeture (une scène ne le lit pas).
  const parent = window.parent;
  const poster = parent.postMessage.bind(parent);
  // Origine du studio quand le navigateur la donne (Chrome, Safari) ; sinon « * » (le destinataire reste le parent).
  const studio = (location as Location & { ancestorOrigins?: DOMStringList }).ancestorOrigins?.[0] ?? "*";
  const dire = (m: DuRendu, transfert: Transferable[] = []) => poster(m, studio, transfert);
  let enCours = false;
  window.addEventListener("message", async (e) => {
    if (e.source !== parent || enCours) return;
    const m = lireVersRendu(e.data);
    if (!m) return;
    enCours = true;
    // Aperçu d'une scène libre (lot W7) : images fixes en PNG et erreurs de la scène.
    if (m.ms === "images") {
      const d = m.demande;
      const blobs = new Map(Object.entries(d.fichiers).map(([c, b]) => [c, new Blob([b])]));
      try {
        dire({ ms: "progres", etape: "aperçu", progression: 0 });
        const r = await imagesDepuisSource({ texte: async (c) => d.textes[c] ?? null, blob: async (c) => blobs.get(c) ?? null }, d.images);
        const images = await Promise.all(r.images.map((b) => b.arrayBuffer()));
        dire({ ms: "images", jeton: d.jeton, images, erreurs: r.erreurs, lint: r.lint }, images);
      } catch (x) {
        dire({ ms: "erreur", erreur: String((x as Error)?.message ?? x) });
      }
      return;
    }
    // Contrôle de mise en page (finitions web) : mesures de la sonde sur les images de contrôle de chaque scène.
    if (m.ms === "controle") {
      const d = m.demande;
      const blobs = new Map(Object.entries(d.fichiers).map(([c, b]) => [c, new Blob([b])]));
      try {
        dire({ ms: "progres", etape: "contrôle", progression: 0 });
        const r = await controleDepuisSource({ texte: async (c) => d.textes[c] ?? null, blob: async (c) => blobs.get(c) ?? null }, { filigrane: d.filigrane, onProgress: (progression) => dire({ ms: "progres", etape: "contrôle", progression }) });
        dire({ ms: "controle", jeton: d.jeton, mesures: r.mesures, erreurs: r.erreurs, ignorees: r.ignorees });
      } catch (x) {
        dire({ ms: "erreur", erreur: String((x as Error)?.message ?? x) });
      }
      return;
    }
    const d = m.demande;
    const blobs = new Map(Object.entries(d.fichiers).map(([c, b]) => [c, new Blob([b])]));
    const sons = Object.fromEntries(Object.entries(d.bruitages).map(([f, b]) => [f, URL.createObjectURL(new Blob([b], { type: "audio/wav" }))]));
    try {
      const r = await rendreDepuisSource({ texte: async (c) => d.textes[c] ?? null, blob: async (c) => blobs.get(c) ?? null }, {
        qualite: d.qualite, captureHtml: d.captureHtml, durcir: d.durcir, catalogue: d.catalogue, lint: { filigrane: d.durcir === true },
        bruitage: (f) => { const u = sons[f]; if (!u) throw new Error(`bruitage absent : « ${f} »`); return u; },
        onEtape: (etape) => dire({ ms: "progres", etape, progression: 0 }),
        onProgress: (progression) => dire({ ms: "progres", etape: "rendu", progression }),
      });
      const video = await r.blob.arrayBuffer();
      dire({ ms: "fini", jeton: d.jeton, video, son: r.son, couleur: r.couleur, secondes: r.secondes, lint: r.lint }, [video]);
    } catch (x) {
      dire({ ms: "erreur", erreur: String((x as Error)?.message ?? x) });
    }
  });
  dire({ ms: "pret" });
}
