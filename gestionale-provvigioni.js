// Calcolo delle provvigioni UNO: funzione pura, senza database. Testata in tests/gestionale/provvigioni.test.mjs.
//
// Regole (i numeri arrivano dalle impostazioni dell'admin, mai scritti qui):
// 1. Quota agente = percentuale del suo piano; se l'immobile è un "lead aziendale", la percentuale
//    è quella fissata per i lead (50 di default), qualunque sia il piano.
// 2. Quota società = il resto.
// 3. Se l'agente è stato reclutato da un capo squadra da MENO di N mesi (24 di default) alla data del rogito,
//    e il capo squadra è attivo, la quota società si divide: una parte (50% di default) va al capo squadra.
// 4. Importi in centesimi interi; i centesimi di resto vanno sempre alla società.

/** Mesi compiuti tra due date "AAAA-MM-GG". */
export function mesiCompiuti(da, a) {
  const [y1, m1, d1] = da.split("-").map(Number);
  const [y2, m2, d2] = a.split("-").map(Number);
  return (y2 - y1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0);
}

// Percentuale (es. 70 o 72.5) in centesimi di punto, per fare i conti solo con interi.
const puntiBase = (perc) => Math.round(Number(perc) * 100);
const quota = (importo, perc) => Math.floor((importo * puntiBase(perc)) / 10000);

/**
 * @param {object} p
 * @param {number} p.totaleCent provvigione totale incassata (venditore + acquirente), in centesimi
 * @param {{codice:string, nome:string, percentuale_agente:number}} p.piano piano dell'agente alla data del rogito
 * @param {"lead_aziendale"|"agente"} p.origine origine dell'immobile
 * @param {{id:number, split_lead_aziendale_agente:number, quota_capo_squadra_su_societa:number, mesi_bonus_reclutamento:number}} p.regole
 * @param {{id:string, attivo:boolean}|null} p.capoSquadra chi ha reclutato l'agente
 * @param {string|null} p.dataReclutamento "AAAA-MM-GG"
 * @param {string} p.dataRiferimento data del rogito "AAAA-MM-GG"
 */
export function calcolaProvvigione(p) {
  const totale = Number(p.totaleCent);
  if (!Number.isInteger(totale) || totale < 0) throw new Error("Importo non valido.");
  if (!p.piano) throw new Error("Piano dell'agente mancante.");
  if (!p.dataRiferimento) throw new Error("Data del rogito mancante.");

  const leadAziendale = p.origine === "lead_aziendale";
  const percentualeAgente = leadAziendale ? Number(p.regole.split_lead_aziendale_agente) : Number(p.piano.percentuale_agente);
  if (!(percentualeAgente >= 0 && percentualeAgente <= 100)) throw new Error("Percentuale agente non valida.");

  const quotaAgente = quota(totale, percentualeAgente);
  let quotaSocieta = totale - quotaAgente;

  let mesi = null;
  let quotaCapo = 0;
  let capoApplicato = false;
  if (p.capoSquadra && p.dataReclutamento) {
    mesi = mesiCompiuti(p.dataReclutamento, p.dataRiferimento);
    capoApplicato = Boolean(p.capoSquadra.attivo) && mesi >= 0 && mesi < Number(p.regole.mesi_bonus_reclutamento);
    if (capoApplicato) {
      quotaCapo = quota(quotaSocieta, p.regole.quota_capo_squadra_su_societa);
      quotaSocieta -= quotaCapo;
    }
  }

  return {
    totale_cent: totale,
    quota_agente_cent: quotaAgente,
    quota_societa_cent: quotaSocieta,
    quota_capo_cent: quotaCapo,
    // Fotografia di ciò che è stato usato: le vendite passate non cambiano se cambiano piano o regole.
    piano_codice: p.piano.codice,
    piano_nome: p.piano.nome,
    percentuale_agente: percentualeAgente,
    lead_aziendale: leadAziendale,
    regole_id: p.regole.id,
    quota_capo_percentuale: capoApplicato ? Number(p.regole.quota_capo_squadra_su_societa) : 0,
    mesi_bonus_reclutamento: Number(p.regole.mesi_bonus_reclutamento),
    capo_squadra_id: capoApplicato ? p.capoSquadra.id : null,
    mesi_da_reclutamento: mesi,
    data_riferimento: p.dataRiferimento,
  };
}
