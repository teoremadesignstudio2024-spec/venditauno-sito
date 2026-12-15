import { test } from "node:test";
import assert from "node:assert/strict";
import { nuovoDb } from "./db-prova.mjs";
import {
  accedi, caricaDatiProva, creaPrimoAdmin, creaTerritorio, creaUtente, esci, inizializza,
  serveDiPrimoAccesso, utenteDaToken, utentiVisibili,
} from "../../gestionale-db.js";

const PW = "Password-di-prova-1";

test("primo accesso: solo una volta", async () => {
  const db = nuovoDb();
  assert.equal(serveDiPrimoAccesso(db), true);
  await creaPrimoAdmin(db, { email: "Admin@Esempio.it ", nome: "A", cognome: "B", password: PW });
  assert.equal(serveDiPrimoAccesso(db), false);
  await assert.rejects(creaPrimoAdmin(db, { email: "altro@esempio.it", nome: "A", cognome: "B", password: PW }), /già stato configurato/);
});

test("le migrazioni si possono rilanciare", () => {
  const db = nuovoDb();
  inizializza(db);
  assert.equal(db.one("SELECT valore FROM meta WHERE chiave = 'versione_schema'").valore, "1");
});

test("accesso, sessione e uscita", async () => {
  const db = nuovoDb();
  await creaPrimoAdmin(db, { email: "admin@esempio.it", nome: "A", cognome: "B", password: PW });
  const { token, utente } = await accedi(db, " ADMIN@esempio.it", PW);
  assert.equal(utente.ruolo, "admin");
  assert.equal("password_hash" in utente, false, "il profilo non espone l'hash");
  assert.equal((await utenteDaToken(db, token)).email, "admin@esempio.it");
  assert.equal(db.one("SELECT COUNT(*) AS n FROM sessioni WHERE token_hash = ?", token).n, 0, "il token non è salvato in chiaro");
  assert.equal(db.one("SELECT COUNT(*) AS n FROM sessioni").n, 1);
  await esci(db, token);
  assert.equal(await utenteDaToken(db, token), null);
});

test("password sbagliata ed email inesistente danno lo stesso messaggio", async () => {
  const db = nuovoDb();
  await creaPrimoAdmin(db, { email: "admin@esempio.it", nome: "A", cognome: "B", password: PW });
  const e1 = await accedi(db, "admin@esempio.it", "sbagliata").catch((e) => e.message);
  const e2 = await accedi(db, "nessuno@esempio.it", "sbagliata").catch((e) => e.message);
  assert.equal(e1, e2);
});

test("dopo 5 tentativi sbagliati l'accesso si blocca per 15 minuti", async () => {
  const db = nuovoDb();
  await creaPrimoAdmin(db, { email: "admin@esempio.it", nome: "A", cognome: "B", password: PW });
  const t0 = new Date("2026-12-15T10:00:00Z");
  for (let i = 0; i < 5; i++) await accedi(db, "admin@esempio.it", "x", t0).catch(() => {});
  await assert.rejects(accedi(db, "admin@esempio.it", PW, t0), /Troppi tentativi/);
  const dopo = new Date(t0.getTime() + 16 * 60000);
  assert.equal((await accedi(db, "admin@esempio.it", PW, dopo)).utente.ruolo, "admin");
});

test("sessione scaduta e utente disattivato non entrano", async () => {
  const db = nuovoDb();
  await creaPrimoAdmin(db, { email: "admin@esempio.it", nome: "A", cognome: "B", password: PW });
  const { token } = await accedi(db, "admin@esempio.it", PW, new Date("2026-01-01T00:00:00Z"));
  assert.equal(await utenteDaToken(db, token, new Date("2026-03-01T00:00:00Z")), null, "dopo 30 giorni scade");
  const { token: t2 } = await accedi(db, "admin@esempio.it", PW);
  db.run("UPDATE utenti SET attivo = 0");
  assert.equal(await utenteDaToken(db, t2), null);
  await assert.rejects(accedi(db, "admin@esempio.it", PW), /non è attivo/);
});

test("password troppo corta e email duplicata rifiutate", async () => {
  const db = nuovoDb();
  await assert.rejects(creaUtente(db, { email: "a@esempio.it", nome: "A", cognome: "B", ruolo: "agente", password: "corta" }), /almeno 8/);
  await creaUtente(db, { email: "a@esempio.it", nome: "A", cognome: "B", ruolo: "agente", password: PW });
  await assert.rejects(creaUtente(db, { email: "A@esempio.it", nome: "A", cognome: "B", ruolo: "agente", password: PW }), /già un utente/);
});

test("chi vede quali utenti", async () => {
  const db = nuovoDb();
  const nord = creaTerritorio(db, "Nord");
  const sud = creaTerritorio(db, "Sud");
  const u = {};
  for (const [k, ruolo, t] of [["admin", "admin"], ["bo", "backoffice"], ["mgrNord", "manager", nord], ["agNord", "agente", nord], ["agSud", "agente", sud], ["capo", "capo_squadra", nord]]) {
    const idU = await creaUtente(db, { email: `${k}@esempio.it`, nome: k, cognome: "X", ruolo, password: PW, territorio_id: t ?? null });
    u[k] = { id: idU, ruolo, territorio_id: t ?? null };
  }
  assert.equal(utentiVisibili(db, u.admin).length, 6);
  assert.equal(utentiVisibili(db, u.bo).length, 6);
  assert.deepEqual(utentiVisibili(db, u.mgrNord).map((x) => x.nome).sort(), ["agNord", "capo", "mgrNord"]);
  assert.deepEqual(utentiVisibili(db, u.agNord).map((x) => x.nome), ["agNord"]);
  assert.deepEqual(utentiVisibili(db, u.capo).map((x) => x.nome), ["capo"]);
  assert.equal(utentiVisibili(db, null).length, 0);
  assert.equal(utentiVisibili(db, { id: "x", ruolo: "inventato" }).length, 0);
});

test("dati di prova: si possono ricaricare senza doppioni", async () => {
  const db = nuovoDb();
  const adminId = await creaPrimoAdmin(db, { email: "admin@esempio.it", nome: "A", cognome: "B", password: PW });
  assert.deepEqual(await caricaDatiProva(db, PW, adminId), { territori: 2, utenti: 18 });
  assert.deepEqual(await caricaDatiProva(db, PW, adminId), { territori: 2, utenti: 0 });
  assert.equal((await accedi(db, "agente1@esempio.it", PW)).utente.ruolo, "agente");
  assert.ok(db.one("SELECT manager_id FROM territori WHERE nome = 'Lazio'").manager_id);
});

test("il registro attività non contiene dati personali", async () => {
  const db = nuovoDb();
  await creaPrimoAdmin(db, { email: "admin@esempio.it", nome: "Mario", cognome: "Verdi", password: PW });
  await accedi(db, "admin@esempio.it", PW);
  const testo = JSON.stringify(db.all("SELECT * FROM registro_attivita"));
  for (const dato of ["admin@esempio.it", "Mario", "Verdi"]) assert.equal(testo.includes(dato), false);
});
