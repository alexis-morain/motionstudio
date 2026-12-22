// Cadre du rendu isolé (`?isole=1`), second retour du checker : `sandbox="allow-scripts"` n'empêche pas le cadre de
// naviguer lui-même (`location.href = cible + données` emportait les données du film). Toute navigation du cadre est
// annulée par l'API Navigation (événement « navigate », annulable pour une navigation lancée par la page) avant que la
// requête parte, et signalée : le rendu échoue en clair. Navigateur sans cette API, ou navigation non annulable : le
// studio voit le cadre se recharger et le détruit (ui/src/rendu-web.ts). Importé en premier, avant tout code de scène.
import { PREFIXE_LIBRE } from "../../src/libre/prefixe";

if (new URLSearchParams(location.search).get("isole")) {
  const nav = (window as unknown as { navigation?: EventTarget }).navigation;
  nav?.addEventListener("navigate", (e) => {
    const n = e as Event & { cancelable: boolean; destination?: { url: string } };
    if (n.cancelable) n.preventDefault();
    let ou = "";
    try { const u = new URL(n.destination?.url ?? ""); ou = `${u.origin}${u.pathname}`; } catch { /* adresse illisible */ }
    // Sans la requête de l'adresse : elle porte les données que la scène voulait sortir.
    console.log(PREFIXE_LIBRE + JSON.stringify({ erreur: `navigation du cadre de rendu bloquée vers ${ou.slice(0, 120) || "une autre page"} ; une scène ne quitte pas son cadre` }));
  });
}
