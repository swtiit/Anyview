// The slice of Cloudflare D1's API the workers use, on Node's built-in SQLite. Every statement runs synchronously,
// so a statement or a batch can never interleave with another request, the same guarantee D1 gives.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const toSql = (v) => {
  if (v === undefined) throw new TypeError("D1_TYPE_ERROR: undefined is not a valid parameter"); // as D1 does
  return typeof v === "boolean" ? Number(v) : v;
};

class Statement {
  constructor(db, sql, args = []) { this.db = db; this.sql = sql; this.args = args; }
  bind(...args) { return new Statement(this.db, this.sql, args.map(toSql)); }
  exec() {
    const st = this.db.prepared(this.sql);
    if (st.columns().length) return { success: true, results: st.all(...this.args), meta: { changes: this.db.changes() } };
    return { success: true, results: [], meta: { changes: Number(st.run(...this.args).changes) } };
  }
  async all() { return this.exec(); }
  async run() { return this.exec(); }
  async first(col) {
    const row = this.exec().results[0] ?? null;
    return row && col ? row[col] : row;
  }
}

export class Database {
  #cache = new Map();
  constructor(file) {
    this.raw = new DatabaseSync(file);
    this.raw.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  }
  prepared(sql) {
    let st = this.#cache.get(sql);
    if (!st) {
      if (this.#cache.size > 500) this.#cache.clear(); // IN (?, ?, …) lists come in many lengths
      this.#cache.set(sql, (st = this.raw.prepare(sql)));
    }
    return st;
  }
  // changes() keeps its last value across SELECTs, so this is only meaningful right after a write.
  changes() { return this.prepared("SELECT changes() AS n").get().n; }
  prepare(sql) { return new Statement(this, sql); }
  async batch(statements) { return this.transaction(() => statements.map((s) => s.exec())); }
  transaction(fn) {
    this.raw.exec("BEGIN IMMEDIATE");
    try {
      const out = fn();
      this.raw.exec("COMMIT");
      return out;
    } catch (e) {
      this.raw.exec("ROLLBACK");
      throw e;
    }
  }
  // Same bookkeeping table as `wrangler d1 migrations`, so a `wrangler d1 export` can be loaded and migrated onwards.
  migrate(dir) {
    this.raw.exec("CREATE TABLE IF NOT EXISTS d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL)");
    const done = new Set(this.raw.prepare("SELECT name FROM d1_migrations").all().map((r) => r.name));
    const todo = readdirSync(dir).filter((f) => f.endsWith(".sql") && !done.has(f)).sort();
    for (const name of todo) {
      this.transaction(() => {
        this.raw.exec(readFileSync(path.join(dir, name), "utf8"));
        this.raw.prepare("INSERT INTO d1_migrations (name) VALUES (?)").run(name);
      });
    }
    return todo;
  }
  close() { this.raw.close(); }
}
