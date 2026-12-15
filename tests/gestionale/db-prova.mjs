// Adattatore node:sqlite con la stessa interfaccia del Durable Object (vedi gestionale-api.js).
import { DatabaseSync } from "node:sqlite";
import { inizializza } from "../../gestionale-db.js";

export function nuovoDb() {
  const s = new DatabaseSync(":memory:");
  s.exec("PRAGMA foreign_keys = ON");
  const db = {
    all: (q, ...p) => s.prepare(q).all(...p),
    one: (q, ...p) => s.prepare(q).all(...p)[0] ?? null,
    run: (q, ...p) => { s.prepare(q).run(...p); },
    script: (q) => s.exec(q),
    transazione: (fn) => {
      s.exec("BEGIN");
      try {
        const r = fn();
        s.exec("COMMIT");
        return r;
      } catch (e) {
        s.exec("ROLLBACK");
        throw e;
      }
    },
  };
  inizializza(db);
  return db;
}
