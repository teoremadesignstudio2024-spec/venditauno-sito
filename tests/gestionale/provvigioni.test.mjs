import { test } from "node:test";
import assert from "node:assert/strict";
import { calcolaProvvigione, mesiCompiuti } from "../../gestionale-provvigioni.js";

const PIANI = {
  starter: { codice: "starter", nome: "Starter", percentuale_agente: 50 },
  pro: { codice: "pro", nome: "Pro", percentuale_agente: 70 },
  elite: { codice: "elite", nome: "Elite", percentuale_agente: 90 },
  partner: { codice: "partner", nome: "Partner", percentuale_agente: 100 },
};
const REGOLE = { id: 1, split_lead_aziendale_agente: 50, quota_capo_squadra_su_societa: 50, mesi_bonus_reclutamento: 24 };
const CAPO = { id: "capo-1", attivo: true };
const ROGITO = "2026-06-15";

const calcola = (extra) =>
  calcolaProvvigione({ totaleCent: 1_000_000, piano: PIANI.pro, origine: "agente", regole: REGOLE, capoSquadra: null, dataReclutamento: null, dataRiferimento: ROGITO, ...extra });

const quote = (r) => [r.quota_agente_cent, r.quota_capo_cent, r.quota_societa_cent];

test("ogni piano, immobile trovato dall'agente, senza capo squadra", () => {
  assert.deepEqual(quote(calcola({ piano: PIANI.starter })), [500_000, 0, 500_000]);
  assert.deepEqual(quote(calcola({ piano: PIANI.pro })), [700_000, 0, 300_000]);
  assert.deepEqual(quote(calcola({ piano: PIANI.elite })), [900_000, 0, 100_000]);
  assert.deepEqual(quote(calcola({ piano: PIANI.partner })), [1_000_000, 0, 0]);
});

test("lead aziendale: 50/50 qualunque sia il piano", () => {
  for (const piano of Object.values(PIANI)) {
    const r = calcola({ piano, origine: "lead_aziendale" });
    assert.deepEqual(quote(r), [500_000, 0, 500_000], piano.codice);
    assert.equal(r.percentuale_agente, 50);
    assert.equal(r.lead_aziendale, true);
  }
});

test("capo squadra entro 24 mesi: metà della quota società", () => {
  const r = calcola({ capoSquadra: CAPO, dataReclutamento: "2025-08-15" }); // 10 mesi
  assert.deepEqual(quote(r), [700_000, 150_000, 150_000]);
  assert.equal(r.capo_squadra_id, "capo-1");
  assert.equal(r.mesi_da_reclutamento, 10);
});

test("capo squadra anche sui lead aziendali", () => {
  const r = calcola({ origine: "lead_aziendale", piano: PIANI.elite, capoSquadra: CAPO, dataReclutamento: "2025-08-15" });
  assert.deepEqual(quote(r), [500_000, 250_000, 250_000]);
});

test("limite dei 24 mesi: 23 sì, 24 e 25 no", () => {
  const con = (dataReclutamento) => calcola({ capoSquadra: CAPO, dataReclutamento }).quota_capo_cent;
  assert.equal(con("2024-07-15"), 150_000); // 23 mesi
  assert.equal(con("2024-06-16"), 150_000); // 23 mesi e 30 giorni
  assert.equal(con("2024-06-15"), 0); // 24 mesi esatti
  assert.equal(con("2024-05-15"), 0); // 25 mesi
});

test("capo squadra non attivo: la sua quota resta alla società", () => {
  const r = calcola({ capoSquadra: { id: "capo-1", attivo: false }, dataReclutamento: "2025-08-15" });
  assert.deepEqual(quote(r), [700_000, 0, 300_000]);
  assert.equal(r.capo_squadra_id, null);
});

test("piano Partner con capo squadra: niente da dividere", () => {
  const r = calcola({ piano: PIANI.partner, capoSquadra: CAPO, dataReclutamento: "2025-08-15" });
  assert.deepEqual(quote(r), [1_000_000, 0, 0]);
});

test("arrotondamenti: i centesimi di resto vanno alla società", () => {
  // 1.000,01 € al 70% = 700,007 → agente 700,00; società 300,01
  assert.deepEqual(quote(calcola({ totaleCent: 100_001 })), [70_000, 0, 30_001]);
  // 333,33 € Pro con capo: società 100,00 (99,999 → resto) divisa 50,00 / 50,00
  const r = calcola({ totaleCent: 33_333, capoSquadra: CAPO, dataReclutamento: "2026-01-01" });
  assert.equal(r.quota_agente_cent + r.quota_capo_cent + r.quota_societa_cent, 33_333);
  assert.deepEqual(quote(r), [23_333, 5_000, 5_000]);
  // quota società dispari con capo: il centesimo in più resta alla società
  const d = calcola({ totaleCent: 1_001, piano: PIANI.starter, capoSquadra: CAPO, dataReclutamento: "2026-01-01" });
  assert.deepEqual(quote(d), [500, 250, 251]);
});

test("la somma delle quote è sempre il totale", () => {
  for (let totale = 0; totale < 5_000; totale += 37) {
    for (const piano of Object.values(PIANI)) {
      const r = calcola({ totaleCent: totale, piano, capoSquadra: CAPO, dataReclutamento: "2026-01-01" });
      assert.equal(r.quota_agente_cent + r.quota_capo_cent + r.quota_societa_cent, totale);
      assert.ok(r.quota_agente_cent >= 0 && r.quota_capo_cent >= 0 && r.quota_societa_cent >= 0);
    }
  }
});

test("regole e percentuali personalizzate dall'admin", () => {
  const regole = { id: 7, split_lead_aziendale_agente: 40, quota_capo_squadra_su_societa: 30, mesi_bonus_reclutamento: 12 };
  const piano = { codice: "pro", nome: "Pro", percentuale_agente: 72.5 };
  assert.deepEqual(quote(calcola({ piano, regole })), [725_000, 0, 275_000]);
  assert.deepEqual(quote(calcola({ piano, regole, origine: "lead_aziendale" })), [400_000, 0, 600_000]);
  // 13 mesi: oltre la soglia di 12
  assert.equal(calcola({ regole, capoSquadra: CAPO, dataReclutamento: "2025-05-15" }).quota_capo_cent, 0);
  const r = calcola({ regole, piano, capoSquadra: CAPO, dataReclutamento: "2025-07-15" });
  assert.deepEqual(quote(r), [725_000, 82_500, 192_500]);
  assert.equal(r.regole_id, 7);
});

test("la fotografia del calcolo riporta piano e percentuali usati", () => {
  const r = calcola({ piano: PIANI.elite, capoSquadra: CAPO, dataReclutamento: "2025-08-15" });
  assert.equal(r.piano_codice, "elite");
  assert.equal(r.piano_nome, "Elite");
  assert.equal(r.percentuale_agente, 90);
  assert.equal(r.quota_capo_percentuale, 50);
  assert.equal(r.data_riferimento, ROGITO);
});

test("reclutamento dopo il rogito o senza data: nessuna quota al capo", () => {
  assert.equal(calcola({ capoSquadra: CAPO, dataReclutamento: "2026-07-01" }).quota_capo_cent, 0);
  assert.equal(calcola({ capoSquadra: CAPO, dataReclutamento: null }).quota_capo_cent, 0);
});

test("dati mancanti o sbagliati vengono rifiutati", () => {
  assert.throws(() => calcola({ totaleCent: -1 }), /Importo/);
  assert.throws(() => calcola({ totaleCent: 10.5 }), /Importo/);
  assert.throws(() => calcola({ piano: null }), /Piano/);
  assert.throws(() => calcola({ dataRiferimento: null }), /rogito/);
  assert.throws(() => calcola({ piano: { codice: "x", nome: "X", percentuale_agente: 120 } }), /Percentuale/);
});

test("mesi compiuti", () => {
  assert.equal(mesiCompiuti("2024-01-31", "2024-02-29"), 0);
  assert.equal(mesiCompiuti("2024-01-15", "2024-02-15"), 1);
  assert.equal(mesiCompiuti("2024-01-15", "2026-01-14"), 23);
  assert.equal(mesiCompiuti("2024-01-15", "2026-01-15"), 24);
});
