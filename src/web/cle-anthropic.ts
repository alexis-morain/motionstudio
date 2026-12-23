// Coffre de la clé Anthropic du client dans le studio web (lot W7, plan 11.5). La clé est gardée dans IndexedDB du
// domaine du studio, chiffrée par une clé AES-GCM WebCrypto non exportable (extractable: false) rangée à côté : une
// copie du profil ou une sauvegarde du disque ne la donne pas en clair. Une page du même domaine peut toujours s'en
// servir (c'est voulu : le studio l'utilise) ; les scènes libres tournent dans des cadres d'une autre origine, qui
// n'atteignent pas cette base. « Pour cette session seulement » : la clé reste en mémoire de l'onglet, rien n'est écrit.
// Lot F3 : un coffre par fournisseur du catalogue, chaque clé liée à son origine. La clé d'Anthropic ne part qu'à Anthropic (src/claude/cle-commun.ts) ; le client du service la refuse (worker-commun.ts).

export type Base = { lire(cle: string): Promise<unknown>; ecrire(cle: string, v: unknown): Promise<void>; effacer(cle: string): Promise<void> };

const FORME = /^sk-ant-[A-Za-z0-9_-]{20,300}$/;
/** Clé nettoyée (espaces, retours) et contrôlée ; erreur si ce n'est pas une clé Anthropic. */
export function formatCle(brut: string): string {
  const c = brut.trim();
  if (!FORME.test(c)) throw new Error("clé API Anthropic attendue (elle commence par « sk-ant- »)");
  return c;
}

export type EtatCle = "aucune" | "session" | "gardee";

// Forme permise d'une clé d'un autre fournisseur : une ligne, sans espace, de taille raisonnable (les formes exactes
// varient trop ; la garde « jamais vers le service » et l'origine du coffre protègent l'envoi).
export function formatCleFournisseur(id: string, brut: string): string {
  const c = brut.trim();
  if (id === "anthropic") return formatCle(c);
  if (c.length < 8 || c.length > 400 || /\s/.test(c)) throw new Error("clé API invalide : une seule ligne, sans espace");
  return c;
}

type Entree = { iv: Uint8Array; donnees: ArrayBuffer; origine?: string };

/**
 * Un coffre par fournisseur : une entrée chiffrée (AES-GCM non exportable) par fournisseur, rangée avec l'origine à
 * laquelle la clé est destinée. `lire(origine)` rend null si l'entrée porte une autre origine : une clé ne part jamais
 * vers une autre adresse que celle où elle a été saisie. Anthropic garde les noms d'entrée d'avant (« chiffre », « aes »),
 * donc une clé déjà enregistrée reste lisible (sans origine mémorisée : celle d'Anthropic est fixe).
 */
export function coffreFournisseur(base: Base, id: string) {
  const kc = id === "anthropic" ? "chiffre" : `chiffre:${id}`;
  const ka = id === "anthropic" ? "aes" : `aes:${id}`;
  let enSession: { cle: string; origine: string } | null = null;
  return {
    async etat(): Promise<EtatCle> {
      if (enSession) return "session";
      return (await base.lire(kc)) ? "gardee" : "aucune";
    },
    async enregistrer(brut: string, o: { session: boolean; origine?: string }) {
      const cle = formatCleFournisseur(id, brut);
      const origine = o.origine ?? "";
      await this.oublier();
      if (o.session) { enSession = { cle, origine }; return; }
      const aes = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const chiffre = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, aes, new TextEncoder().encode(cle));
      await base.ecrire(ka, aes);
      await base.ecrire(kc, { iv, donnees: chiffre, origine } satisfies Entree);
    },
    /** La clé, pour cette origine seulement (sans `origine` : celle d'Anthropic, fixe, ou aucune vérification). */
    async lire(origine?: string): Promise<string | null> {
      if (enSession) return origine !== undefined && enSession.origine && enSession.origine !== origine ? null : enSession.cle;
      const aes = await base.lire(ka) as CryptoKey | undefined;
      const c = await base.lire(kc) as Entree | undefined;
      if (!aes || !c) return null;
      if (origine !== undefined && c.origine && c.origine !== origine) return null;
      try {
        return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: c.iv as BufferSource }, aes, c.donnees));
      } catch { return null; }
    },
    /** Origine pour laquelle la clé a été saisie (vide : non mémorisée). */
    async origine(): Promise<string> {
      if (enSession) return enSession.origine;
      return ((await base.lire(kc)) as Entree | undefined)?.origine ?? "";
    },
    async oublier() {
      enSession = null;
      await base.effacer(kc);
      await base.effacer(ka);
    },
  };
}
export type CoffreFournisseur = ReturnType<typeof coffreFournisseur>;

// Le coffre d'Anthropic (lot W7), inchangé pour qui l'utilisait.
export const coffreCle = (base: Base) => coffreFournisseur(base, "anthropic");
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
