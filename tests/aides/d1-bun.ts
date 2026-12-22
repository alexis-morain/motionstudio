// D1 simulé sur bun:sqlite, pour tester le service sans Wrangler : prepare/bind/first/run/all et batch en transaction,
// avec les migrations de service/migrations appliquées. Le vrai D1 (Miniflare) est essayé par wrangler dev à part.
import { Database } from "bun:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

type Valeur = string | number | null;

class Requete {
  constructor(private db: Database, readonly sql: string, readonly valeurs: Valeur[] = []) {}
  bind(...v: Valeur[]) { return new Requete(this.db, this.sql, v); }
  async first<T>(): Promise<T | null> { return (this.db.query(this.sql).get(...this.valeurs) as T) ?? null; }
  async all<T>() { return { results: this.db.query(this.sql).all(...this.valeurs) as T[], success: true, meta: { changes: 0 } }; }
  async run() { return this.executer(); }
  executer() {
    const r = this.db.query(this.sql).run(...this.valeurs);
    return { success: true, results: [], meta: { changes: r.changes, last_row_id: Number(r.lastInsertRowid) } };
  }
}

export function d1Simule(): D1Database & { sqlite: Database } {
  const db = new Database(":memory:");
  const dossier = join(import.meta.dir, "../../service/migrations");
  for (const f of readdirSync(dossier).filter((n) => n.endsWith(".sql")).sort()) db.exec(readFileSync(join(dossier, f), "utf8"));
  const d1 = {
    sqlite: db,
    prepare: (sql: string) => new Requete(db, sql),
    batch: async (requetes: Requete[]) => db.transaction(() => requetes.map((q) => q.executer()))(),
    exec: async (sql: string) => { db.exec(sql); return { count: 0, duration: 0 }; },
  };
  return d1 as unknown as D1Database & { sqlite: Database };
}
