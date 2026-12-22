// R2 en mémoire pour les tests du service (lot 0.5) : put, get, delete, list (préfixe, date d'envoi), sans Miniflare.
export function r2Memoire(): R2Bucket & { objets: Map<string, { octets: Uint8Array; uploaded: Date; customMetadata?: Record<string, string> }> } {
  const objets = new Map<string, { octets: Uint8Array; uploaded: Date; customMetadata?: Record<string, string> }>();
  const enOctets = async (v: unknown): Promise<Uint8Array> => {
    if (typeof v === "string") return new TextEncoder().encode(v);
    if (v instanceof Uint8Array) return v;
    if (v instanceof ArrayBuffer) return new Uint8Array(v);
    if (v instanceof Blob) return new Uint8Array(await v.arrayBuffer());
    if (v instanceof ReadableStream) return new Uint8Array(await new Response(v).arrayBuffer());
    throw new Error("r2Memoire : type de corps non géré");
  };
  // `plage` : lecture partielle comme R2 (get avec { range: en-têtes }), pour les routes servies par plages.
  const objet = (key: string, plage?: { offset: number; length: number }) => {
    const o = objets.get(key)!;
    return {
      key, size: o.octets.byteLength, uploaded: o.uploaded, customMetadata: o.customMetadata ?? {}, httpEtag: `"${o.octets.byteLength}"`,
      ...(plage ? { range: plage } : {}),
      body: new Blob([plage ? o.octets.slice(plage.offset, plage.offset + plage.length) : o.octets]).stream(),
      text: async () => new TextDecoder().decode(o.octets), arrayBuffer: async () => o.octets.buffer.slice(0), json: async () => JSON.parse(new TextDecoder().decode(o.octets)),
    };
  };
  const r2 = {
    objets,
    async put(key: string, v: unknown, opt?: { customMetadata?: Record<string, string> }) {
      objets.set(key, { octets: await enOctets(v), uploaded: new Date(), customMetadata: opt?.customMetadata });
      return objet(key);
    },
    async get(key: string, opt?: { range?: Headers }) {
      if (!objets.has(key)) return null;
      const m = /^bytes=(\d*)-(\d*)$/.exec(opt?.range?.get("range") ?? "");
      if (!m) return objet(key);
      const taille = objets.get(key)!.octets.byteLength;
      const offset = m[1] === "" ? Math.max(0, taille - Number(m[2])) : Number(m[1]);
      const fin = m[1] === "" || m[2] === "" ? taille - 1 : Math.min(Number(m[2]), taille - 1);
      return objet(key, { offset, length: fin - offset + 1 });
    },
    async head(key: string) { return objets.has(key) ? objet(key) : null; },
    async delete(k: string | string[]) { for (const x of Array.isArray(k) ? k : [k]) objets.delete(x); },
    async list(o: { prefix?: string; cursor?: string; limit?: number } = {}) {
      const cles = [...objets.keys()].filter((k) => k.startsWith(o.prefix ?? "")).sort();
      return { objects: cles.map((k) => objet(k)), truncated: false, delimitedPrefixes: [] };
    },
  };
  return r2 as unknown as R2Bucket & { objets: typeof objets };
}
