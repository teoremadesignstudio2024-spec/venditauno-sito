import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";
import { comeUtente, creaDatabaseDiProva, creaUtente, errore } from "./db";

let db: Client;
const u: Record<string, string> = {};
let nord: string;
let sud: string;

beforeAll(async () => {
  db = await creaDatabaseDiProva("uno_test_base");
  nord = (await db.query(`insert into territori (nome) values ('Nord') returning id`)).rows[0].id;
  sud = (await db.query(`insert into territori (nome) values ('Sud') returning id`)).rows[0].id;
  u.admin = await creaUtente(db, { ruolo: "admin" });
  u.backoffice = await creaUtente(db, { ruolo: "backoffice" });
  u.managerNord = await creaUtente(db, { ruolo: "manager", territorioId: nord });
  u.agenteNord = await creaUtente(db, { ruolo: "agente", territorioId: nord });
  u.agenteSud = await creaUtente(db, { ruolo: "agente", territorioId: sud });
});

afterAll(async () => {
  await db?.end();
});

const contaProfili = (id: string) =>
  comeUtente(db, id, async () => Number((await db.query("select count(*) from profili")).rows[0].count));

describe("profili", () => {
  it("il profilo nasce dal ruolo scritto in app_metadata", async () => {
    const { rows } = await db.query("select ruolo from profili where id = $1", [u.managerNord]);
    expect(rows[0].ruolo).toBe("manager");
  });

  it("admin e back office vedono tutti i profili", async () => {
    expect(await contaProfili(u.admin)).toBe(5);
    expect(await contaProfili(u.backoffice)).toBe(5);
  });

  it("il manager vede solo il suo territorio", async () => {
    // sé stesso + agente Nord
    expect(await contaProfili(u.managerNord)).toBe(2);
  });

  it("l'agente vede solo sé stesso", async () => {
    expect(await contaProfili(u.agenteNord)).toBe(1);
  });

  it("un utente non autenticato non vede nulla", async () => {
    const n = await comeUtente(db, null, async () => {
      try {
        return Number((await db.query("select count(*) from profili")).rows[0].count);
      } catch {
        return 0;
      }
    });
    expect(n).toBe(0);
  });

  it("un agente non può cambiarsi il ruolo in admin", async () => {
    await comeUtente(db, u.agenteNord, async () => {
      const r = await db.query(`update profili set ruolo = 'admin' where id = $1`, [u.agenteNord]);
      expect(r.rowCount).toBe(0);
    });
  });

  it("l'admin può modificare un profilo", async () => {
    await comeUtente(db, u.admin, async () => {
      const r = await db.query(`update profili set telefono = '000' where id = $1`, [u.agenteSud]);
      expect(r.rowCount).toBe(1);
    });
  });

  it("un profilo disattivato perde ogni accesso", async () => {
    await db.query("update profili set attivo = false where id = $1", [u.backoffice]);
    expect(await contaProfili(u.backoffice)).toBe(1); // vede solo la propria riga
    await db.query("update profili set attivo = true where id = $1", [u.backoffice]);
  });
});

describe("territori", () => {
  it("solo l'admin crea territori", async () => {
    expect(await errore(db, u.managerNord, `insert into territori (nome) values ('Centro')`)).toMatch(/row-level security/);
    expect(await errore(db, u.admin, `insert into territori (nome) values ('Centro')`)).toBeNull();
  });
});

describe("registro attività", () => {
  it("solo l'admin lo legge", async () => {
    await db.query(`insert into registro_attivita (azione, tabella) values ('prova', 'x')`);
    const n = (id: string) =>
      comeUtente(db, id, async () => Number((await db.query("select count(*) from registro_attivita")).rows[0].count));
    expect(await n(u.admin)).toBe(1);
    expect(await n(u.backoffice)).toBe(0);
  });
});
