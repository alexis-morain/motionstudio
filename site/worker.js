// Page publique de MotionStudio : tout est servi en fichiers statiques, sauf /medias/* qui passe par ici.
// Pourquoi : les fichiers statiques des Workers ignorent l'en-tête Range (200 et fichier entier, sans Content-Range),
// et Safari ne lit pas une vidéo sans réponse 206. Ce script prend le fichier statique et rend la plage demandée.
// Les vidéos font 3 Mo au plus : les lire en mémoire ne pose pas de problème.

/** Lit « bytes=debut-fin », « bytes=debut- » ou « bytes=-n » ; une seule plage. Rend null si illisible ou hors fichier. */
export function lirePlage(entete, taille) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(entete).trim());
  if (!m || (m[1] === "" && m[2] === "")) return null;
  let debut, fin;
  if (m[1] === "") {
    const n = Number(m[2]);
    if (n === 0) return null;
    debut = Math.max(0, taille - n);
    fin = taille - 1;
  } else {
    debut = Number(m[1]);
    fin = m[2] === "" ? taille - 1 : Math.min(Number(m[2]), taille - 1);
  }
  if (debut >= taille || fin < debut) return null;
  return { debut, fin };
}

export default {
  async fetch(requete, env) {
    const reponse = await env.ASSETS.fetch(requete);
    const plage = requete.headers.get("range");
    if (reponse.status !== 200 || (requete.method !== "GET" && requete.method !== "HEAD")) return reponse;
    const entetes = new Headers(reponse.headers);
    entetes.set("accept-ranges", "bytes");
    if (!plage || requete.method === "HEAD") return new Response(reponse.body, { status: 200, headers: entetes });
    const octets = await reponse.arrayBuffer();
    const taille = octets.byteLength;
    const p = lirePlage(plage, taille);
    if (!p) {
      entetes.set("content-range", `bytes */${taille}`);
      entetes.delete("content-length");
      return new Response(null, { status: 416, headers: entetes });
    }
    entetes.set("content-range", `bytes ${p.debut}-${p.fin}/${taille}`);
    entetes.set("content-length", String(p.fin - p.debut + 1));
    return new Response(octets.slice(p.debut, p.fin + 1), { status: 206, headers: entetes });
  },
};
