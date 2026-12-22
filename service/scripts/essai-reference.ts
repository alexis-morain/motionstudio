// Essai direct de l'image du conteneur « film de référence » (lot W8), sans le Worker :
//   cd service/conteneur && docker build -t ms-reference:essai .
//   docker run -d --rm --name ms-ref -p 18080:8080 ms-reference:essai
//   bun service/scripts/essai-reference.ts [http://127.0.0.1:18080] [lien…]   puis   docker stop ms-ref
// Sans lien en argument : les 5 liens du lot (YouTube, Vimeo, LinkedIn, Instagram, MP4 direct). Pour chaque lien :
// durée, taille, résultat et message que le studio montrerait (classement et adresse de Vimeo : src/reference/echecs.ts).
import { adapterLien, classerEchec, messageEchec } from "../../src/reference/echecs";

const LIENS = [
  ["YouTube", "https://www.youtube.com/watch?v=jNQXAC9IVRw"],
  ["Vimeo", "https://vimeo.com/57733101"],
  ["LinkedIn", "https://www.linkedin.com/posts/lakshmansom_rolling-out-a-new-test-in-the-us-today-we-activity-7313618292944838657-hmI5"],
  ["Instagram", "https://www.instagram.com/reel/DLVYk-Es3jQ"],
  ["MP4 direct", "https://download.samplelib.com/mp4/sample-10s.mp4"],
] as const;

const [base = "http://127.0.0.1:18080", ...liens] = process.argv.slice(2);
const liste = liens.length ? liens.map((l) => ["lien", l] as const) : LIENS;
for (const [nom, url] of liste) {
  const debut = Date.now();
  try {
    const r = await fetch(`${base}/telecharger`, { method: "POST", body: JSON.stringify({ url: adapterLien(url) }), signal: AbortSignal.timeout(200_000) });
    const s = ((Date.now() - debut) / 1000).toFixed(1);
    if (r.ok) {
      const octets = (await r.arrayBuffer()).byteLength;
      console.log(JSON.stringify({ nom, url, ok: true, secondes: Number(s), mo: Math.round(octets / 1048576 * 10) / 10, duree: r.headers.get("x-duree") }));
    } else {
      const { echec } = await r.json() as { echec: { sortie: string; code: number; delai: boolean } };
      const classe = classerEchec(echec);
      console.log(JSON.stringify({ nom, url, ok: false, secondes: Number(s), classe, message: messageEchec(classe, new URL(url).hostname), sortie: echec.sortie.slice(-600) }));
    }
  } catch (e) {
    console.log(JSON.stringify({ nom, url, ok: false, erreur: String((e as Error).message) }));
  }
}
