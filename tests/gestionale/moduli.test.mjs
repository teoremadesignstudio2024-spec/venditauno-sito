import { test } from "node:test";
import assert from "node:assert/strict";
import { nuovoDb } from "./db-prova.mjs";
import { caricaDatiProva, creaPrimoAdmin } from "../../gestionale-db.js";
import * as M from "../../gestionale-moduli.js";

const PW = "Password-di-prova-1";
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

async function rete() {
  const db = nuovoDb();
  const adminId = await creaPrimoAdmin(db, { email: "admin@esempio.it", nome: "A", cognome: "B", password: PW });
  await caricaDatiProva(db, PW, adminId);
  const esito = M.caricaDatiProvaModuli(db, adminId);
  const u = (email) => {
    const r = db.one("SELECT id, ruolo, territorio_id FROM utenti WHERE email = ?", email);
    return { id: r.id, ruolo: r.ruolo, territorio_id: r.territorio_id };
  };
  return {
    db, esito,
    admin: u("admin@esempio.it"), bo: u("backoffice@esempio.it"), managerLomb: u("manager.lombardia@esempio.it"),
    capo1: u("capo1@esempio.it"), a1: u("agente1@esempio.it"), a2: u("agente2@esempio.it"), a7: u("agente7@esempio.it"),
  };
}

test("dati di prova: sezioni piene e idempotenti", async () => {
  const { db, esito, admin } = await rete();
  assert.equal(esito.immobili, 16);
  assert.equal(esito.pratiche, 6);
  assert.equal(M.caricaDatiProvaModuli(db, admin.id).immobili, 0, "la seconda volta non duplica");
  assert.equal(db.one("SELECT COUNT(*) AS n FROM pratiche WHERE stato = 'chiusa'").n, 4);
  assert.equal(db.one("SELECT COUNT(*) AS n FROM provvigioni_calcoli WHERE attivo = 1").n, 4);
});

test("immobili: ognuno vede solo i suoi", async () => {
  const { db, admin, bo, managerLomb, capo1, a1, a7 } = await rete();
  const tutti = M.elencoImmobili(db, admin).length;
  assert.equal(M.elencoImmobili(db, bo).length, tutti);
  assert.ok(M.elencoImmobili(db, a1).every((i) => i.agente_id === a1.id));
  const lomb = M.elencoImmobili(db, managerLomb);
  assert.ok(lomb.length > 0 && lomb.length < tutti);
  assert.ok(lomb.every((i) => ["Milano", "Monza", "Bergamo", "Brescia", "Como", "Lecco"].includes(i.comune)));
  const team = M.elencoAgenti(db, capo1).map((a) => a.id);
  assert.ok(M.elencoImmobili(db, capo1).every((i) => team.includes(i.agente_id)));
  const diA7 = M.elencoImmobili(db, a7)[0];
  assert.throws(() => M.schedaImmobile(db, a1, diA7.id), /non trovato/);
});

test("immobili: l'agente non assegna ad altri, il back office non modifica", async () => {
  const { db, a1, a2, bo } = await rete();
  const id = M.salvaImmobile(db, a1, null, { indirizzo: "Via Prova 1", comune: "Milano", tipologia: "Appartamento", origine: "agente", agente_id: a2.id });
  assert.equal(db.one("SELECT agente_id FROM immobili WHERE id = ?", id).agente_id, a1.id, "agente_id forzato a sé stesso");
  assert.throws(() => M.salvaImmobile(db, bo, null, { indirizzo: "X", comune: "Y", tipologia: "Appartamento", origine: "agente" }), /back office/);
  assert.throws(() => M.salvaImmobile(db, a2, id, { indirizzo: "X", comune: "Y", tipologia: "Appartamento", origine: "agente" }), /non trovato/);
});

test("clienti: documenti privati solo a back office, admin e agente della pratica", async () => {
  const { db, admin, bo, a1, a2, capo1 } = await rete();
  const p = db.one("SELECT p.id FROM pratiche p WHERE p.agente_id = ? AND p.stato = 'chiusa'", a1.id);
  const venditore = db.one("SELECT cliente_id FROM pratica_parti WHERE pratica_id = ? AND ruolo = 'venditore'", p.id).cliente_id;
  const doc = db.one("SELECT documento_file_id AS f FROM clienti WHERE id = ?", venditore).f;
  assert.ok(M.schedaCliente(db, bo, venditore).codice_fiscale);
  assert.ok(M.schedaCliente(db, a1, venditore).codice_fiscale);
  assert.ok(M.leggiFile(db, admin, doc).bytes.length > 0);
  assert.ok(M.leggiFile(db, a1, doc).bytes.length > 0);
  // Il capo squadra vede il cliente della pratica del suo agente, ma non i dati privati.
  const visto = M.schedaCliente(db, capo1, venditore);
  assert.equal(visto.documenti_visibili, false);
  assert.equal(visto.codice_fiscale, undefined);
  assert.throws(() => M.leggiFile(db, capo1, doc), /accesso/);
  assert.throws(() => M.schedaCliente(db, a2, venditore), /non trovato/);
  assert.throws(() => M.leggiFile(db, a2, doc), /accesso/);
});

test("pratica: non si chiude senza checklist e antiriciclaggio", async () => {
  const { db, admin, a1 } = await rete();
  const imm = M.salvaImmobile(db, a1, null, { indirizzo: "Via Nuova 2", comune: "Milano", tipologia: "Appartamento", origine: "agente", stato: "attivo" });
  const vend = M.salvaCliente(db, a1, null, { tipo: "persona", nome: "Tizio", cognome: "Prova", codice_fiscale: "TZIPRV80A01F205X" });
  const acq = M.salvaCliente(db, a1, null, { tipo: "societa", ragione_sociale: "Prova S.r.l.", codice_fiscale: "09876543210" });
  const pid = M.creaPratica(db, a1, { immobile_id: imm, venditori: [vend], acquirenti: [acq] });
  assert.equal(db.one("SELECT stato FROM immobili WHERE id = ?", imm).stato, "in_trattativa");
  assert.equal(db.one("SELECT COUNT(*) AS n FROM pratica_voci WHERE pratica_id = ?", pid).n, 11);
  assert.throws(() => M.creaPratica(db, a1, { immobile_id: imm }), /già una pratica aperta/);

  db.run("UPDATE pratica_voci SET stato = 'fatto' WHERE pratica_id = ?", pid);
  M.aggiornaPratica(db, a1, pid, { data_rogito: "2026-11-30", prezzo_vendita_cent: 20000000 });
  const motivi = M.motiviBlocco(db, pid);
  assert.ok(motivi.some((m) => /venditore Tizio Prova: manca documento d'identità/.test(m)));
  assert.ok(motivi.some((m) => /titolare effettivo/.test(m)));
  assert.throws(() => M.chiudiPratica(db, a1, pid), /non si può chiudere/);

  for (const [id, extra] of [[vend, {}], [acq, { titolari: [{ nome: "Socio Prova", quota: 100 }] }]]) {
    const c = db.one("SELECT * FROM clienti WHERE id = ?", id);
    M.salvaCliente(db, a1, id, { ...c, profilo_rischio: "basso", data_verifica: "2026-11-01", ...extra });
    M.caricaDocumentoCliente(db, a1, id, { nome: "doc.png", tipo: "image/png", dati: PNG });
  }
  assert.deepEqual(M.motiviBlocco(db, pid), []);
  M.chiudiPratica(db, a1, pid);
  assert.equal(db.one("SELECT stato FROM immobili WHERE id = ?", imm).stato, "venduto");
  assert.throws(() => M.aggiornaVoce(db, admin, pid, db.one("SELECT id FROM pratica_voci WHERE pratica_id = ?", pid).id, { stato: "da_fare" }), /chiusa/);
});

test("pratica: una voce obbligatoria aperta blocca la chiusura", async () => {
  const { db, admin } = await rete();
  const p = db.one("SELECT id FROM pratiche WHERE stato = 'aperta' AND data_rogito IS NOT NULL");
  assert.ok(M.motiviBlocco(db, p.id).some((m) => /non completata/.test(m)));
  assert.throws(() => M.chiudiPratica(db, admin, p.id), /non si può chiudere/);
});

test("provvigioni: ognuno vede solo la sua quota, il back office niente", async () => {
  const { db, admin, bo, a1, capo1, managerLomb } = await rete();
  const tutte = M.elencoProvvigioni(db, admin).provvigioni;
  assert.equal(tutte.length, 4);
  assert.ok(tutte.every((p) => p.totale_cent === p.quota_agente_cent + p.quota_societa_cent + p.quota_capo_cent));
  assert.throws(() => M.elencoProvvigioni(db, bo), /back office/);

  const mie = M.elencoProvvigioni(db, a1).provvigioni;
  assert.ok(mie.length >= 1);
  for (const p of mie) {
    assert.equal(p.agente_id, a1.id);
    assert.equal(p.quota_societa_cent, undefined, "l'agente non vede la quota società");
    assert.equal(p.quota_capo_cent, undefined);
    assert.ok(p.quota_mia_cent > 0);
  }
  // agente1 è stato reclutato da capo1 meno di 24 mesi prima del rogito: il capo prende metà della quota società.
  const delCapo = M.elencoProvvigioni(db, capo1).provvigioni.filter((p) => p.mia === "capo");
  assert.ok(delCapo.length >= 1);
  const vera = tutte.find((t) => t.id === delCapo[0].id);
  assert.equal(delCapo[0].quota_mia_cent, vera.quota_capo_cent);
  assert.ok(vera.quota_capo_cent > 0);
  assert.equal(delCapo[0].quota_agente_cent, undefined);
  assert.ok(M.elencoProvvigioni(db, managerLomb).provvigioni.every((p) => p.completa));
});

test("provvigioni: il calcolo usa il piano alla data del rogito e un ricalcolo conserva lo storico", async () => {
  const { db, admin, a1 } = await rete();
  const pv = M.elencoProvvigioni(db, admin).provvigioni.find((p) => p.agente_id === a1.id);
  const prima = pv.percentuale_agente;
  // Cambiare piano oggi non tocca la vendita già fatta.
  M.aggiornaAgente(db, admin, a1.id, { piano_id: "partner", piano_dal: M.oggi() });
  assert.equal(M.pianoAlla(db, a1.id, pv.data_rogito).codice, "starter");
  M.aggiornaImportiProvvigione(db, admin, pv.id, { importo_venditore_cent: 1000000, importo_acquirente_cent: 1000000 });
  const dopo = M.schedaProvvigione(db, admin, pv.id);
  assert.equal(dopo.percentuale_agente, prima);
  assert.equal(dopo.totale_cent, 2000000);
  assert.equal(dopo.storico_calcoli.length, 2);
  assert.equal(dopo.storico_calcoli.filter((c) => c.attivo).length, 1);
});

test("provvigioni: solo l'admin registra e cambia stato, nell'ordine giusto", async () => {
  const { db, admin, a1 } = await rete();
  const pv = M.elencoProvvigioni(db, admin).provvigioni.find((p) => p.stato === "da_incassare");
  assert.throws(() => M.cambiaStatoProvvigione(db, a1, pv.id, { stato: "incassata" }), /amministrazione/);
  assert.throws(() => M.cambiaStatoProvvigione(db, admin, pv.id, { stato: "agente_pagato" }), /incassata/);
  M.cambiaStatoProvvigione(db, admin, pv.id, { stato: "incassata", data: "2026-12-01" });
  assert.equal(M.schedaProvvigione(db, admin, pv.id).stato, "incassata");
});

test("agenti: il capo squadra vede sé e il suo team, l'agente solo sé", async () => {
  const { db, capo1, a1, managerLomb } = await rete();
  const team = M.elencoAgenti(db, capo1);
  assert.equal(team.length, 4);
  assert.deepEqual(M.elencoAgenti(db, a1).map((a) => a.id), [a1.id]);
  assert.ok(M.elencoAgenti(db, managerLomb).length >= 8);
  assert.throws(() => M.aggiornaAgente(db, capo1, a1.id, { piano_id: "partner" }), /amministrazione/);
});

test("dashboard: numeri per ruolo, niente economia della società agli agenti", async () => {
  const { db, admin, a1, bo } = await rete();
  const da = M.dashboard(db, admin);
  assert.ok(da.vendite_mese.n >= 1);
  assert.ok(da.classifica.length >= 1);
  assert.equal(da.agenti_per_piano.length, 4);
  const dg = M.dashboard(db, a1);
  assert.equal(dg.incassi_societa_mese, undefined);
  assert.ok(dg.provvigioni_mie.maturate > 0);
  assert.equal(M.dashboard(db, bo).incassi_societa_mese, undefined);
});

test("impostazioni: piani e regole solo per l'admin, le regole sono versionate", async () => {
  const { db, admin, a1 } = await rete();
  assert.throws(() => M.aggiornaPiano(db, a1, "pro", { nome: "Pro", canone_mensile_cent: 1, percentuale_agente: 99, attivo: true }), /amministrazione/);
  M.aggiornaPiano(db, admin, "pro", { nome: "Pro", canone_mensile_cent: 35000, percentuale_agente: 75, attivo: true });
  assert.equal(db.one("SELECT percentuale_agente FROM piani WHERE id = 'pro'").percentuale_agente, 75);
  M.nuoveRegole(db, admin, { valida_dal: "2030-01-01", split_lead_aziendale_agente: 40, quota_capo_squadra_su_societa: 30, mesi_bonus_reclutamento: 12 });
  assert.equal(M.regoleAlla(db, "2026-06-01").split_lead_aziendale_agente, 50);
  assert.equal(M.regoleAlla(db, "2030-06-01").split_lead_aziendale_agente, 40);
  assert.throws(() => M.aggiornaPiano(db, admin, "pro", { nome: "Pro", canone_mensile_cent: 1, percentuale_agente: 120, attivo: true }), /tra 0 e 100/);
});

test("nessun dato personale nel registro attività", async () => {
  const { db } = await rete();
  const righe = JSON.stringify(db.all("SELECT * FROM registro_attivita"));
  for (const vietato of ["Rossi", "RSSMRC", "@esempio.it", "Via Paolo Sarpi", "333 000"]) assert.ok(!righe.includes(vietato), vietato);
});
