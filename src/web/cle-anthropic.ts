// Coffre de la clé Anthropic du client dans le studio web (lot W7, plan 11.5). La clé est gardée dans IndexedDB du
// domaine du studio, chiffrée par une clé AES-GCM WebCrypto non exportable (extractable: false) rangée à côté : une
// copie du profil ou une sauvegarde du disque ne la donne pas en clair. Une page du même domaine peut toujours s'en
// servir (c'est voulu : le studio l'utilise) ; les scènes libres tournent dans des cadres d'une autre origine, qui
// n'atteignent pas cette base. « Pour cette session seulement » : la clé reste en mémoire de l'onglet, rien n'est écrit.
// La clé ne part qu'à Anthropic (src/claude/cle-commun.ts) ; le client du service la refuse (worker-commun.ts).

export type Base = { lire(cle: string): Promise<unknown>; ecrire(cle: string, v: unknown): Promise<void>; effacer(cle: string): Promise<void> };

const FORME = /^sk-ant-[A-Za-z0-9_-]{20,300}$/;
/** Clé nettoyée (espaces, retours) et contrôlée ; erreur si ce n'est pas une clé Anthropic. */
export function formatCle(brut: string): string {
  const c = brut.trim();
  if (!FORME.test(c)) throw new Error("clé API Anthropic attendue (elle commence par « sk-ant- »)");
  return c;
}

export type EtatCle = "aucune" | "session" | "gardee";

// Un coffre par onglet (ui/src/claude-web.ts en tient un seul) : la clé « de session » vit dans sa mémoire.
export function coffreCle(base: Base) {
  let enSession: string | null = null;
  return {
    async etat(): Promise<EtatCle> {
      if (enSession) return "session";
      return (await base.lire("chiffre")) ? "gardee" : "aucune";
    },
    async enregistrer(brut: string, o: { session: boolean }) {
      const cle = formatCle(brut);
      await this.oublier();
      if (o.session) { enSession = cle; return; }
      const aes = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const chiffre = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, aes, new TextEncoder().encode(cle));
      await base.ecrire("aes", aes);
      await base.ecrire("chiffre", { iv, donnees: chiffre });
    },
    async lire(): Promise<string | null> {
      if (enSession) return enSession;
      const aes = await base.lire("aes") as CryptoKey | undefined;
      const c = await base.lire("chiffre") as { iv: Uint8Array; donnees: ArrayBuffer } | undefined;
      if (!aes || !c) return null;
      try {
        return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: c.iv as BufferSource }, aes, c.donnees));
      } catch { return null; }
    },
    async oublier() {
      enSession = null;
      await base.effacer("chiffre");
      await base.effacer("aes");
    },
  };
}
export type CoffreCle = ReturnType<typeof coffreCle>;

/** Base en mémoire (tests). `valeurs()` montre ce qui serait écrit sur le disque. */
export function baseMemoire(): Base & { valeurs(): Map<string, unknown> } {
  const m = new Map<string, unknown>();
  return {
    valeurs: () => m,
    async lire(k) { return m.get(k); },
    async ecrire(k, v) { m.set(k, v); },
    async effacer(k) { m.delete(k); },
  };
}

/** IndexedDB du studio (base « ms-cle », magasin « coffre ») ; une CryptoKey s'y range telle quelle. */
export function baseIndexedDb(nom = "ms-cle"): Base {
  const ouvrir = () => new Promise<IDBDatabase>((ok, ko) => {
    const r = indexedDB.open(nom, 1);
    r.onupgradeneeded = () => { r.result.createObjectStore("coffre"); };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ko(r.error);
  });
  const faire = async <T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest): Promise<T> => {
    const db = await ouvrir();
    try {
      return await new Promise<T>((ok, ko) => {
        const t = db.transaction("coffre", mode);
        const r = f(t.objectStore("coffre"));
        t.oncomplete = () => ok(r.result as T);
        t.onerror = () => ko(t.error);
      });
    } finally { db.close(); }
  };
  return {
    lire: (k) => faire("readonly", (s) => s.get(k)),
    ecrire: async (k, v) => { await faire("readwrite", (s) => s.put(v, k)); },
    effacer: async (k) => { await faire("readwrite", (s) => s.delete(k)); },
  };
}
