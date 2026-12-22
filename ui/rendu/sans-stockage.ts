// Cadre du rendu isolé (`?isole=1`) : sans origine, lire `localStorage` lève une SecurityError, et Remotion le lit dès
// son chargement (réglages de son lecteur). On pose un stockage en mémoire, vide, propre au cadre, avant tout import :
// Remotion s'en sert, une scène n'y trouve que lui ; le stockage de la page du studio reste hors d'atteinte.
if (new URLSearchParams(location.search).get("isole")) {
  const memoire = (): Storage => {
    const m = new Map<string, string>();
    return {
      get length() { return m.size; }, clear: () => m.clear(), getItem: (k) => m.get(k) ?? null, key: (i) => [...m.keys()][i] ?? null,
      removeItem: (k) => { m.delete(k); }, setItem: (k, v) => { m.set(k, String(v)); },
    };
  };
  for (const nom of ["localStorage", "sessionStorage"]) {
    try { Object.defineProperty(window, nom, { value: memoire(), configurable: false }); } catch { /* déjà posé */ }
  }
}
