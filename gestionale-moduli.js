// Gestionale UNO: logica delle sezioni (agenti, impostazioni, immobili, clienti, pratiche, provvigioni, dashboard).
// Ogni lettura passa da un filtro per ruolo; ogni scrittura controlla chi la chiede.
// Niente dati personali nei log o nel registro attività.

import { ErroreGestionale as E, assicuraSchedaAgente, creaTerritorio, creaUtente, hashPassword, registra, soloAdmin } from "./gestionale-db.js";
import { calcolaProvvigione } from "./gestionale-provvigioni.js";

const ora = () => new Date().toISOString();
const nuovoId = () => crypto.randomUUID();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

/** Data di oggi in Italia, "AAAA-MM-GG". */
export function oggi(adesso = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit" }).format(adesso);
}
function piuGiorni(data, giorni) {
  const d = new Date(`${data}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + giorni);
  return d.toISOString().slice(0, 10);
}

// ---------------------------------------------------------------------
// Validazione
// ---------------------------------------------------------------------
function testo(v, campo, { obbligatorio = false, max = 500 } = {}) {
  const t = v == null ? "" : String(v).trim();
  if (!t) {
    if (obbligatorio) throw new E(`Compila il campo "${campo}".`);
    return null;
  }
  if (t.length > max) throw new E(`Il campo "${campo}" è troppo lungo.`);
  return t;
}
function data(v, campo, { obbligatoria = false } = {}) {
  if (v == null || v === "") {
    if (obbligatoria) throw new E(`Indica la data: ${campo}.`);
    return null;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v)) || Number.isNaN(Date.parse(v))) throw new E(`Data non valida: ${campo}.`);
  return String(v);
}
function intero(v, campo, { min = 0, obbligatorio = false } = {}) {
  if (v == null || v === "") {
    if (obbligatorio) throw new E(`Compila il campo "${campo}".`);
    return null;
  }
  const n = Number(v);
  if (!Number.isInteger(n) || n < min) throw new E(`Valore non valido: ${campo}.`);
  return n;
}
function percentuale(v, campo) {
  const n = Number(v);
  if (v === "" || v == null || !Number.isFinite(n) || n < 0 || n > 100) throw new E(`La percentuale "${campo}" deve essere tra 0 e 100.`);
  return Math.round(n * 100) / 100;
}
function scelta(v, valori, campo) {
  if (!valori.includes(v)) throw new E(`Scelta non valida: ${campo}.`);
  return v;
}
const bool = (v) => v === true || v === 1 || v === "1" || v === "on" || v === "true";

// ---------------------------------------------------------------------
// Permessi
// ---------------------------------------------------------------------
/** Filtro SQL su una colonna che contiene l'id dell'agente (immobili, pratiche, schede agente). */
export function filtroAgente(u, col) {
  switch (u?.ruolo) {
    case "admin":
    case "backoffice":
      return { w: "1 = 1", p: [] };
    case "manager":
      return { w: `${col} IN (SELECT id FROM utenti WHERE territorio_id = ?)`, p: [u.territorio_id ?? "-"] };
    case "capo_squadra":
      return { w: `(${col} = ? OR ${col} IN (SELECT utente_id FROM agenti WHERE reclutato_da = ?))`, p: [u.id, u.id] };
    case "agente":
      return { w: `${col} = ?`, p: [u.id] };
    default:
      return { w: "0 = 1", p: [] };
  }
}
function vedeAgente(db, u, agenteId) {
  const f = filtroAgente(u, "a.utente_id");
  return Boolean(db.one(`SELECT 1 AS c FROM agenti a WHERE a.utente_id = ? AND ${f.w}`, agenteId, ...f.p));
}
const vedeEconomia = (u) => ["admin", "manager", "capo_squadra", "agente"].includes(u?.ruolo);

function filtroClienti(u) {
  if (u?.ruolo === "admin" || u?.ruolo === "backoffice") return { w: "1 = 1", p: [] };
  const f = filtroAgente(u, "p.agente_id");
  return {
    w: `(c.creato_da = ? OR c.id IN (SELECT pp.cliente_id FROM pratica_parti pp JOIN pratiche p ON p.id = pp.pratica_id WHERE ${f.w}))`,
    p: [u?.id ?? "-", ...f.p],
  };
}
/** Documenti privati del cliente: solo back office, admin, chi l'ha inserito e l'agente delle sue pratiche. */
function vedeDocumentiCliente(db, u, clienteId) {
  if (u.ruolo === "admin" || u.ruolo === "backoffice") return true;
  return Boolean(
    db.one(
      `SELECT 1 AS c FROM clienti c WHERE c.id = ? AND (c.creato_da = ? OR c.id IN
        (SELECT pp.cliente_id FROM pratica_parti pp JOIN pratiche p ON p.id = pp.pratica_id WHERE p.agente_id = ?))`,
      clienteId, u.id, u.id,
    ),
  );
}

// ---------------------------------------------------------------------
// File (foto, documenti, allegati): pezzi da 1 MB nel database
// ---------------------------------------------------------------------
const MAX_FILE = 8 * 1024 * 1024;
const PARTE = 1024 * 1024;
const TIPI_IMMAGINE = ["image/jpeg", "image/png", "image/webp"];
const TIPI_DOCUMENTO = [...TIPI_IMMAGINE, "application/pdf"];

function base64InBytes(b64) {
  const bin = atob(String(b64 || ""));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function salvaFile(db, u, entita, entitaId, file, tipiAmmessi) {
  const nome = testo(file?.nome, "nome del file", { obbligatorio: true, max: 200 });
  const tipo = String(file?.tipo || "");
  if (!tipiAmmessi.includes(tipo)) throw new E("Formato non ammesso. Usa JPG, PNG, WEBP o PDF.");
  let bytes;
  try {
    bytes = base64InBytes(file.dati);
  } catch {
    throw new E("Il file non si legge. Riprova a caricarlo.");
  }
  if (!bytes.length) throw new E("Il file è vuoto.");
  if (bytes.length > MAX_FILE) throw new E("Il file supera 8 MB. Riducilo e riprova.");
  const id = nuovoId();
  db.run(`INSERT INTO file (id, entita, entita_id, nome, tipo, dimensione, caricato_da, creato_il) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    id, entita, entitaId, nome, tipo, bytes.length, u.id, ora());
  for (let n = 0, off = 0; off < bytes.length; n++, off += PARTE) {
    db.run(`INSERT INTO file_parti (file_id, n, dati) VALUES (?, ?, ?)`, id, n, bytes.slice(off, off + PARTE));
  }
  registra(db, u.id, "file.caricato", entita, entitaId);
  return id;
}

function eliminaFileRiga(db, fileId) {
  db.run(`DELETE FROM file_parti WHERE file_id = ?`, fileId);
  db.run(`DELETE FROM file WHERE id = ?`, fileId);
}

/** Restituisce { nome, tipo, bytes } se l'utente può vedere il file. */
export function leggiFile(db, u, fileId) {
  const f = db.one(`SELECT * FROM file WHERE id = ?`, fileId);
  if (!f) throw new E("File non trovato.", 404);
  let ok = false;
  if (f.entita === "immobile") ok = Boolean(immobileVisibile(db, u, f.entita_id));
  else if (f.entita === "cliente") ok = vedeDocumentiCliente(db, u, f.entita_id);
  else if (f.entita === "voce") {
    const v = db.one(`SELECT v.pratica_id, v.modello_id, p.agente_id FROM pratica_voci v JOIN pratiche p ON p.id = v.pratica_id WHERE v.id = ?`, f.entita_id);
    if (v && praticaVisibile(db, u, v.pratica_id)) {
      // Gli allegati dell'antiriciclaggio sono privati come i documenti dei clienti.
      ok = !v.modello_id.startsWith("aml_") || u.ruolo === "admin" || u.ruolo === "backoffice" || v.agente_id === u.id;
    }
  }
  if (!ok) throw new E("Non hai accesso a questo file.", 403);
  const parti = db.all(`SELECT dati FROM file_parti WHERE file_id = ? ORDER BY n`, fileId);
  const bytes = new Uint8Array(f.dimensione);
  let off = 0;
  for (const p of parti) {
    const b = new Uint8Array(p.dati);
    bytes.set(b, off);
    off += b.length;
  }
  return { nome: f.nome, tipo: f.tipo, bytes };
}
const metaFile = (db, fileId) => (fileId ? db.one(`SELECT id, nome, tipo, dimensione, creato_il FROM file WHERE id = ?`, fileId) : null);

// ---------------------------------------------------------------------
// Impostazioni: piani, regole, checklist, territori, utenti
// ---------------------------------------------------------------------
export function elencoPiani(db, u) {
  const piani = db.all(`SELECT * FROM piani ORDER BY ordine`);
  if (u.ruolo === "admin") return piani;
  return piani.map(({ id, nome, percentuale_agente, attivo }) => ({ id, nome, percentuale_agente, attivo }));
}

export function aggiornaPiano(db, u, id, d) {
  soloAdmin(u);
  if (!db.one(`SELECT 1 AS c FROM piani WHERE id = ?`, id)) throw new E("Piano non trovato.", 404);
  db.run(`UPDATE piani SET nome = ?, canone_mensile_cent = ?, percentuale_agente = ?, attivo = ?, aggiornato_il = ? WHERE id = ?`,
    testo(d.nome, "nome", { obbligatorio: true, max: 40 }), intero(d.canone_mensile_cent, "canone mensile", { obbligatorio: true }),
    percentuale(d.percentuale_agente, "quota agente"), bool(d.attivo) ? 1 : 0, ora(), id);
  registra(db, u.id, "piano.modificato", "piani", id);
}

export function regoleAlla(db, dataRif) {
  return db.one(`SELECT * FROM regole_provvigioni WHERE valida_dal <= ? ORDER BY valida_dal DESC, id DESC LIMIT 1`, dataRif)
    ?? db.one(`SELECT * FROM regole_provvigioni ORDER BY valida_dal ASC, id ASC LIMIT 1`);
}

export function elencoRegole(db, u) {
  if (u.ruolo !== "admin" && u.ruolo !== "manager") throw new E("Non hai accesso alle regole di calcolo.", 403);
  return { attuali: regoleAlla(db, oggi()), storico: db.all(`SELECT * FROM regole_provvigioni ORDER BY valida_dal DESC, id DESC`) };
}

export function nuoveRegole(db, u, d) {
  soloAdmin(u);
  db.run(`INSERT INTO regole_provvigioni (valida_dal, split_lead_aziendale_agente, quota_capo_squadra_su_societa, mesi_bonus_reclutamento, creato_il, creato_da)
          VALUES (?, ?, ?, ?, ?, ?)`,
    data(d.valida_dal, "valida dal", { obbligatoria: true }), percentuale(d.split_lead_aziendale_agente, "quota agente sui lead aziendali"),
    percentuale(d.quota_capo_squadra_su_societa, "quota del capo squadra"), intero(d.mesi_bonus_reclutamento, "mesi", { obbligatorio: true }), ora(), u.id);
  registra(db, u.id, "regole.nuova_versione", "regole_provvigioni");
}

export const elencoModelli = (db) => db.all(`SELECT * FROM checklist_modelli ORDER BY ordine`);

export function aggiornaModello(db, u, id, d) {
  soloAdmin(u);
  if (!db.one(`SELECT 1 AS c FROM checklist_modelli WHERE id = ?`, id)) throw new E("Voce non trovata.", 404);
  const obbligatoria = id.startsWith("aml_") ? 1 : bool(d.obbligatoria) ? 1 : 0; // l'antiriciclaggio è sempre obbligatorio
  db.run(`UPDATE checklist_modelli SET etichetta = ?, obbligatoria = ? WHERE id = ?`, testo(d.etichetta, "nome della voce", { obbligatorio: true, max: 80 }), obbligatoria, id);
}

export function elencoTerritori(db) {
  return db.all(`SELECT t.id, t.nome, t.manager_id, m.nome || ' ' || m.cognome AS manager_nome,
    (SELECT COUNT(*) FROM utenti x WHERE x.territorio_id = t.id AND x.ruolo IN ('agente','capo_squadra') AND x.attivo = 1) AS agenti
    FROM territori t LEFT JOIN utenti m ON m.id = t.manager_id ORDER BY t.nome`);
}

export function salvaTerritorio(db, u, id, d) {
  soloAdmin(u);
  const nome = testo(d.nome, "nome del territorio", { obbligatorio: true, max: 60 });
  if (db.one(`SELECT 1 AS c FROM territori WHERE nome = ? AND id != ?`, nome, id ?? "")) throw new E("Esiste già un territorio con questo nome.");
  const tid = id ?? creaTerritorio(db, nome);
  const managerId = d.manager_id || null;
  if (managerId && !db.one(`SELECT 1 AS c FROM utenti WHERE id = ? AND ruolo = 'manager'`, managerId)) throw new E("Il manager scelto non è valido.");
  db.run(`UPDATE territori SET nome = ?, manager_id = ?, aggiornato_il = ? WHERE id = ?`, nome, managerId, ora(), tid);
  if (managerId) db.run(`UPDATE utenti SET territorio_id = ? WHERE id = ?`, tid, managerId);
  registra(db, u.id, id ? "territorio.modificato" : "territorio.creato", "territori", tid);
  return tid;
}

const profiloPubblico = (r) => ({
  id: r.id, email: r.email, nome: r.nome, cognome: r.cognome, telefono: r.telefono ?? null, ruolo: r.ruolo,
  territorio_id: r.territorio_id ?? null, territorio_nome: r.territorio_nome ?? null, attivo: Boolean(r.attivo),
});

export function elencoUtenti(db, u) {
  soloAdmin(u);
  return db.all(`SELECT u.*, t.nome AS territorio_nome FROM utenti u LEFT JOIN territori t ON t.id = u.territorio_id ORDER BY u.cognome, u.nome`).map(profiloPubblico);
}

function controllaTerritorio(db, territorioId) {
  if (territorioId && !db.one(`SELECT 1 AS c FROM territori WHERE id = ?`, territorioId)) throw new E("Territorio non valido.");
  return territorioId || null;
}

export async function creaUtenteDaAdmin(db, u, d) {
  soloAdmin(u);
  const id = await creaUtente(db, {
    email: d.email, nome: d.nome, cognome: d.cognome, telefono: testo(d.telefono, "telefono", { max: 30 }),
    ruolo: d.ruolo, password: d.password, territorio_id: controllaTerritorio(db, d.territorio_id),
  });
  registra(db, u.id, "utente.creato", "utenti", id);
  return id;
}

export async function aggiornaUtente(db, u, id, d) {
  soloAdmin(u);
  const attuale = db.one(`SELECT * FROM utenti WHERE id = ?`, id);
  if (!attuale) throw new E("Utente non trovato.", 404);
  const ruolo = scelta(d.ruolo ?? attuale.ruolo, ["admin", "manager", "capo_squadra", "agente", "backoffice"], "ruolo");
  const attivo = d.attivo === undefined ? Boolean(attuale.attivo) : bool(d.attivo);
  if (id === u.id && (ruolo !== "admin" || !attivo)) throw new E("Non puoi togliere a te stesso il ruolo di admin o disattivarti.");
  db.run(`UPDATE utenti SET nome = ?, cognome = ?, telefono = ?, ruolo = ?, territorio_id = ?, attivo = ?, aggiornato_il = ? WHERE id = ?`,
    testo(d.nome ?? attuale.nome, "nome", { obbligatorio: true, max: 60 }), testo(d.cognome ?? attuale.cognome, "cognome", { obbligatorio: true, max: 60 }),
    testo(d.telefono ?? attuale.telefono, "telefono", { max: 30 }), ruolo,
    controllaTerritorio(db, d.territorio_id === undefined ? attuale.territorio_id : d.territorio_id), attivo ? 1 : 0, ora(), id);
  if (ruolo === "agente" || ruolo === "capo_squadra") assicuraSchedaAgente(db, id, oggi());
  if (d.password) {
    if (String(d.password).length < 8) throw new E("La password deve avere almeno 8 caratteri.");
    const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
    db.run(`UPDATE utenti SET password_hash = ?, password_salt = ? WHERE id = ?`, await hashPassword(String(d.password), salt), salt, id);
  }
  if (!attivo || d.password) db.run(`DELETE FROM sessioni WHERE utente_id = ?`, id);
  registra(db, u.id, d.password ? "utente.password_reimpostata" : "utente.modificato", "utenti", id);
}

// ---------------------------------------------------------------------
// Agenti e team
// ---------------------------------------------------------------------
const SELECT_AGENTE = `
  SELECT u.id, u.email, u.nome, u.cognome, u.telefono, u.ruolo, u.territorio_id, u.attivo,
         t.nome AS territorio_nome, a.numero_rea, a.data_abilitazione, a.partita_iva, a.data_ingresso, a.stato,
         a.piano_id, p.nome AS piano_nome, a.reclutato_da, r.nome || ' ' || r.cognome AS reclutato_da_nome, a.data_reclutamento,
         (SELECT COUNT(*) FROM immobili i WHERE i.agente_id = u.id AND i.stato IN ('attivo','in_trattativa','in_acquisizione')) AS immobili_attivi,
         (SELECT COUNT(*) FROM pratiche x WHERE x.agente_id = u.id AND x.stato = 'chiusa' AND substr(x.data_rogito, 1, 4) = ?) AS vendite_anno
  FROM agenti a JOIN utenti u ON u.id = a.utente_id
  LEFT JOIN territori t ON t.id = u.territorio_id
  LEFT JOIN piani p ON p.id = a.piano_id
  LEFT JOIN utenti r ON r.id = a.reclutato_da`;

export function elencoAgenti(db, u) {
  const f = filtroAgente(u, "u.id");
  return db.all(`${SELECT_AGENTE} WHERE ${f.w} ORDER BY u.cognome, u.nome`, oggi().slice(0, 4), ...f.p);
}

export function schedaAgente(db, u, id) {
  const f = filtroAgente(u, "u.id");
  const a = db.one(`${SELECT_AGENTE} WHERE u.id = ? AND ${f.w}`, oggi().slice(0, 4), id, ...f.p);
  if (!a) throw new E("Agente non trovato.", 404);
  a.storico_piani = db.all(`SELECT s.dal, s.piano_id, p.nome AS piano_nome FROM storico_piani_agente s JOIN piani p ON p.id = s.piano_id WHERE s.agente_id = ? ORDER BY s.dal DESC, s.id DESC`, id);
  a.team = db.all(`SELECT u.id, u.nome, u.cognome, a.data_reclutamento, a.stato FROM agenti a JOIN utenti u ON u.id = a.utente_id WHERE a.reclutato_da = ? ORDER BY u.cognome`, id);
  return a;
}

export async function creaAgente(db, u, d) {
  soloAdmin(u);
  const ruolo = scelta(d.ruolo || "agente", ["agente", "capo_squadra"], "ruolo");
  const id = await creaUtente(db, {
    email: d.email, nome: d.nome, cognome: d.cognome, telefono: testo(d.telefono, "telefono", { max: 30 }),
    ruolo, password: d.password, territorio_id: controllaTerritorio(db, d.territorio_id),
  });
  aggiornaAgente(db, u, id, { ...d, piano_dal: d.data_ingresso || oggi(), nuovo: true });
  registra(db, u.id, "agente.creato", "agenti", id);
  return id;
}

export function aggiornaAgente(db, u, id, d) {
  soloAdmin(u);
  const attuale = db.one(`SELECT a.*, u.ruolo FROM agenti a JOIN utenti u ON u.id = a.utente_id WHERE a.utente_id = ?`, id);
  if (!attuale) throw new E("Agente non trovato.", 404);
  const stato = scelta(d.stato || attuale.stato, ["attivo", "sospeso", "uscito"], "stato");
  const pianoId = d.piano_id || attuale.piano_id;
  if (!db.one(`SELECT 1 AS c FROM piani WHERE id = ?`, pianoId)) throw new E("Piano non valido.");
  const reclutatoDa = d.reclutato_da === undefined ? attuale.reclutato_da : d.reclutato_da || null;
  if (reclutatoDa) {
    if (reclutatoDa === id) throw new E("Un agente non può essere reclutato da sé stesso.");
    if (!db.one(`SELECT 1 AS c FROM utenti WHERE id = ? AND ruolo = 'capo_squadra'`, reclutatoDa)) throw new E("Chi ha reclutato deve essere un capo squadra.");
  }
  const dataReclutamento = data(d.data_reclutamento === undefined ? attuale.data_reclutamento : d.data_reclutamento, "data di reclutamento", { obbligatoria: Boolean(reclutatoDa) });
  const pivaRaw = d.partita_iva === undefined ? attuale.partita_iva : testo(d.partita_iva, "partita IVA", { max: 20 });
  if (pivaRaw && !/^\d{11}$/.test(pivaRaw.replace(/\s/g, ""))) throw new E("La partita IVA deve avere 11 cifre.");

  db.run(`UPDATE agenti SET numero_rea = ?, data_abilitazione = ?, partita_iva = ?, data_ingresso = ?, stato = ?, piano_id = ?, reclutato_da = ?, data_reclutamento = ?, aggiornato_il = ? WHERE utente_id = ?`,
    d.numero_rea === undefined ? attuale.numero_rea : testo(d.numero_rea, "numero REA", { max: 30 }),
    d.data_abilitazione === undefined ? attuale.data_abilitazione : data(d.data_abilitazione, "data di abilitazione"),
    pivaRaw ? pivaRaw.replace(/\s/g, "") : null,
    d.data_ingresso === undefined ? attuale.data_ingresso : data(d.data_ingresso, "data di ingresso"),
    stato, pianoId, reclutatoDa, reclutatoDa ? dataReclutamento : null, ora(), id);

  // Cambio piano: resta nello storico, così le vendite passate usano il piano di allora.
  if (pianoId !== attuale.piano_id || d.nuovo) {
    const dal = data(d.piano_dal || oggi(), "data del cambio piano", { obbligatoria: true });
    if (d.nuovo) db.run(`DELETE FROM storico_piani_agente WHERE agente_id = ?`, id);
    db.run(`INSERT INTO storico_piani_agente (agente_id, piano_id, dal, creato_il) VALUES (?, ?, ?, ?)`, id, pianoId, dal, ora());
    registra(db, u.id, "agente.piano_cambiato", "agenti", id);
  }
  // Un agente sospeso o uscito non accede più.
  const attivo = stato === "attivo" ? 1 : 0;
  db.run(`UPDATE utenti SET attivo = ?, aggiornato_il = ? WHERE id = ?`, attivo, ora(), id);
  if (!attivo) db.run(`DELETE FROM sessioni WHERE utente_id = ?`, id);
  if (d.ruolo && d.ruolo !== attuale.ruolo) db.run(`UPDATE utenti SET ruolo = ? WHERE id = ?`, scelta(d.ruolo, ["agente", "capo_squadra"], "ruolo"), id);
  for (const k of ["nome", "cognome", "telefono"]) {
    if (d[k] !== undefined && !d.nuovo) db.run(`UPDATE utenti SET ${k} = ? WHERE id = ?`, testo(d[k], k, { obbligatorio: k !== "telefono", max: 60 }), id);
  }
  if (d.territorio_id !== undefined && !d.nuovo) db.run(`UPDATE utenti SET territorio_id = ? WHERE id = ?`, controllaTerritorio(db, d.territorio_id), id);
  registra(db, u.id, "agente.modificato", "agenti", id);
}

export function pianoAlla(db, agenteId, dataRif) {
  const s = db.one(`SELECT p.id AS codice, p.nome, p.percentuale_agente FROM storico_piani_agente s JOIN piani p ON p.id = s.piano_id
                    WHERE s.agente_id = ? AND s.dal <= ? ORDER BY s.dal DESC, s.id DESC LIMIT 1`, agenteId, dataRif);
  return s ?? db.one(`SELECT p.id AS codice, p.nome, p.percentuale_agente FROM agenti a JOIN piani p ON p.id = a.piano_id WHERE a.utente_id = ?`, agenteId);
}

// ---------------------------------------------------------------------
// Immobili
// ---------------------------------------------------------------------
const STATI_IMMOBILE = ["in_acquisizione", "attivo", "in_trattativa", "venduto", "ritirato"];
const TIPOLOGIE = ["Appartamento", "Villa", "Villetta a schiera", "Attico", "Loft", "Rustico", "Terreno", "Box/Garage", "Ufficio", "Negozio", "Capannone", "Altro"];

function immobileVisibile(db, u, id) {
  const f = filtroAgente(u, "i.agente_id");
  return db.one(`SELECT i.* FROM immobili i WHERE i.id = ? AND ${f.w}`, id, ...f.p);
}

export function elencoImmobili(db, u, q = {}) {
  const f = filtroAgente(u, "i.agente_id");
  const extra = [];
  const p = [...f.p];
  if (q.stato && STATI_IMMOBILE.includes(q.stato)) { extra.push("i.stato = ?"); p.push(q.stato); }
  if (q.cerca) { extra.push("(i.indirizzo LIKE ? OR i.comune LIKE ?)"); p.push(`%${q.cerca}%`, `%${q.cerca}%`); }
  return db.all(
    `SELECT i.id, i.indirizzo, i.comune, i.tipologia, i.mq, i.locali, i.prezzo_cent, i.esclusiva, i.incarico_scadenza, i.origine, i.stato,
            i.agente_id, a.nome || ' ' || a.cognome AS agente_nome,
            (SELECT f.id FROM file f WHERE f.entita = 'immobile' AND f.entita_id = i.id ORDER BY f.creato_il LIMIT 1) AS foto_id
     FROM immobili i JOIN utenti a ON a.id = i.agente_id
     WHERE ${f.w} ${extra.length ? "AND " + extra.join(" AND ") : ""}
     ORDER BY CASE i.stato WHEN 'in_trattativa' THEN 0 WHEN 'attivo' THEN 1 WHEN 'in_acquisizione' THEN 2 ELSE 3 END, i.aggiornato_il DESC`,
    ...p,
  );
}

export function schedaImmobile(db, u, id) {
  const i = immobileVisibile(db, u, id);
  if (!i) throw new E("Immobile non trovato.", 404);
  i.agente_nome = db.one(`SELECT nome || ' ' || cognome AS n FROM utenti WHERE id = ?`, i.agente_id)?.n;
  i.foto = db.all(`SELECT id, nome FROM file WHERE entita = 'immobile' AND entita_id = ? ORDER BY creato_il`, id);
  i.pratiche = db.all(`SELECT id, stato, data_rogito FROM pratiche WHERE immobile_id = ? ORDER BY creato_il DESC`, id);
  i.modificabile = puoModificareImmobile(u, i);
  return i;
}

const puoModificareImmobile = (u, i) => u.ruolo !== "backoffice" && (u.ruolo !== "agente" || i.agente_id === u.id);

export function salvaImmobile(db, u, id, d) {
  if (u.ruolo === "backoffice") throw new E("Il back office può consultare gli immobili ma non modificarli.", 403);
  const esistente = id ? immobileVisibile(db, u, id) : null;
  if (id && !esistente) throw new E("Immobile non trovato.", 404);
  let agenteId = u.ruolo === "agente" ? u.id : d.agente_id || esistente?.agente_id || (u.ruolo === "capo_squadra" ? u.id : null);
  if (!agenteId) throw new E("Scegli l'agente assegnato.");
  if (!vedeAgente(db, u, agenteId)) throw new E("Puoi assegnare l'immobile solo ad agenti che gestisci.", 403);
  const v = {
    indirizzo: testo(d.indirizzo, "indirizzo", { obbligatorio: true, max: 200 }),
    comune: testo(d.comune, "comune", { obbligatorio: true, max: 80 }),
    tipologia: scelta(d.tipologia, TIPOLOGIE, "tipologia"),
    mq: intero(d.mq, "metri quadri", { min: 1 }),
    locali: intero(d.locali, "locali", { min: 1 }),
    prezzo_cent: intero(d.prezzo_cent, "prezzo"),
    descrizione: testo(d.descrizione, "descrizione", { max: 5000 }),
    esclusiva: bool(d.esclusiva) ? 1 : 0,
    incarico_inizio: data(d.incarico_inizio, "inizio incarico"),
    incarico_scadenza: data(d.incarico_scadenza, "scadenza incarico"),
    origine: scelta(d.origine, ["lead_aziendale", "agente"], "origine"),
    stato: scelta(d.stato || "in_acquisizione", STATI_IMMOBILE, "stato"),
  };
  if (v.incarico_inizio && v.incarico_scadenza && v.incarico_scadenza < v.incarico_inizio) throw new E("La scadenza dell'incarico è prima dell'inizio.");
  if (esistente) {
    db.run(`UPDATE immobili SET indirizzo=?, comune=?, tipologia=?, mq=?, locali=?, prezzo_cent=?, descrizione=?, agente_id=?, esclusiva=?, incarico_inizio=?, incarico_scadenza=?, origine=?, stato=?, aggiornato_il=? WHERE id=?`,
      v.indirizzo, v.comune, v.tipologia, v.mq, v.locali, v.prezzo_cent, v.descrizione, agenteId, v.esclusiva, v.incarico_inizio, v.incarico_scadenza, v.origine, v.stato, ora(), id);
    registra(db, u.id, "immobile.modificato", "immobili", id);
    return id;
  }
  const nuovo = nuovoId();
  db.run(`INSERT INTO immobili (id, indirizzo, comune, tipologia, mq, locali, prezzo_cent, descrizione, agente_id, esclusiva, incarico_inizio, incarico_scadenza, origine, stato, creato_il, aggiornato_il)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    nuovo, v.indirizzo, v.comune, v.tipologia, v.mq, v.locali, v.prezzo_cent, v.descrizione, agenteId, v.esclusiva, v.incarico_inizio, v.incarico_scadenza, v.origine, v.stato, ora(), ora());
  registra(db, u.id, "immobile.creato", "immobili", nuovo);
  return nuovo;
}

export function aggiungiFotoImmobile(db, u, id, file) {
  const i = immobileVisibile(db, u, id);
  if (!i) throw new E("Immobile non trovato.", 404);
  if (!puoModificareImmobile(u, i)) throw new E("Non puoi modificare questo immobile.", 403);
  if (db.one(`SELECT COUNT(*) AS n FROM file WHERE entita = 'immobile' AND entita_id = ?`, id).n >= 30) throw new E("Puoi caricare al massimo 30 foto per immobile.");
  return salvaFile(db, u, "immobile", id, file, TIPI_IMMAGINE);
}

export function eliminaFotoImmobile(db, u, id, fotoId) {
  const i = immobileVisibile(db, u, id);
  if (!i || !puoModificareImmobile(u, i)) throw new E("Non puoi modificare questo immobile.", 403);
  if (!db.one(`SELECT 1 AS c FROM file WHERE id = ? AND entita = 'immobile' AND entita_id = ?`, fotoId, id)) throw new E("Foto non trovata.", 404);
  eliminaFileRiga(db, fotoId);
}

// ---------------------------------------------------------------------
// Clienti e antiriciclaggio
// ---------------------------------------------------------------------
const nomeCliente = (c) => (c.tipo === "societa" ? c.ragione_sociale : `${c.nome ?? ""} ${c.cognome ?? ""}`.trim()) || "Senza nome";

/** Cosa manca perché la verifica antiriciclaggio del cliente sia completa. */
export function mancanzeAml(db, c, dataRif = oggi()) {
  const m = [];
  if (!c.documento_file_id) m.push("documento d'identità");
  else if (c.documento_scadenza && c.documento_scadenza < dataRif) m.push("documento scaduto");
  if (!c.codice_fiscale) m.push("codice fiscale");
  if (!c.profilo_rischio) m.push("profilo di rischio");
  if (!c.data_verifica) m.push("data di verifica");
  if (c.tipo === "societa" && !db.one(`SELECT 1 AS c FROM titolari_effettivi WHERE cliente_id = ?`, c.id)) m.push("titolare effettivo");
  return m;
}

export function elencoClienti(db, u, q = {}) {
  const f = filtroClienti(u);
  const p = [...f.p];
  let extra = "";
  if (q.cerca) {
    extra = "AND (c.nome LIKE ? OR c.cognome LIKE ? OR c.ragione_sociale LIKE ? OR c.codice_fiscale LIKE ?)";
    p.push(...Array(4).fill(`%${q.cerca}%`));
  }
  return db.all(`SELECT c.* FROM clienti c WHERE ${f.w} ${extra} ORDER BY COALESCE(c.cognome, c.ragione_sociale), c.nome`, ...p).map((c) => ({
    id: c.id, tipo: c.tipo, nome: nomeCliente(c), telefono: c.telefono, email: c.email, profilo_rischio: c.profilo_rischio,
    aml_completo: mancanzeAml(db, c).length === 0,
  }));
}

export function schedaCliente(db, u, id) {
  const f = filtroClienti(u);
  const c = db.one(`SELECT c.* FROM clienti c WHERE c.id = ? AND ${f.w}`, id, ...f.p);
  if (!c) throw new E("Cliente non trovato.", 404);
  const fp = filtroAgente(u, "p.agente_id");
  const out = {
    id: c.id, tipo: c.tipo, nome_visualizzato: nomeCliente(c), nome: c.nome, cognome: c.cognome, ragione_sociale: c.ragione_sociale,
    telefono: c.telefono, email: c.email, profilo_rischio: c.profilo_rischio, data_verifica: c.data_verifica,
    mancanze_aml: mancanzeAml(db, c),
    pratiche: db.all(`SELECT p.id, p.stato, pp.ruolo, i.indirizzo, i.comune FROM pratica_parti pp JOIN pratiche p ON p.id = pp.pratica_id
                      JOIN immobili i ON i.id = p.immobile_id WHERE pp.cliente_id = ? AND ${fp.w} ORDER BY p.creato_il DESC`, id, ...fp.p),
    documenti_visibili: vedeDocumentiCliente(db, u, id),
  };
  // I dati privati (documento, codice fiscale, titolari) solo a chi può vederli.
  if (out.documenti_visibili) {
    Object.assign(out, {
      codice_fiscale: c.codice_fiscale, partita_iva: c.partita_iva, documento_tipo: c.documento_tipo, documento_numero: c.documento_numero,
      documento_scadenza: c.documento_scadenza, documento: metaFile(db, c.documento_file_id),
      verificato_da_nome: c.verificato_da ? db.one(`SELECT nome || ' ' || cognome AS n FROM utenti WHERE id = ?`, c.verificato_da)?.n : null,
      titolari: db.all(`SELECT id, nome, codice_fiscale, quota FROM titolari_effettivi WHERE cliente_id = ? ORDER BY nome`, id),
    });
  }
  return out;
}

const CF = /^[A-Z0-9]{11,16}$/;

export function salvaCliente(db, u, id, d) {
  let esistente = null;
  if (id) {
    const f = filtroClienti(u);
    esistente = db.one(`SELECT c.* FROM clienti c WHERE c.id = ? AND ${f.w}`, id, ...f.p);
    if (!esistente) throw new E("Cliente non trovato.", 404);
    if (!vedeDocumentiCliente(db, u, id)) throw new E("Puoi modificare solo i clienti che segui.", 403);
  }
  const tipo = scelta(d.tipo || esistente?.tipo || "persona", ["persona", "societa"], "tipo di cliente");
  const cf = testo(d.codice_fiscale, "codice fiscale", { max: 16 })?.toUpperCase().replace(/\s/g, "") ?? null;
  if (cf && !CF.test(cf)) throw new E("Il codice fiscale non è valido.");
  const v = {
    tipo,
    nome: tipo === "persona" ? testo(d.nome, "nome", { obbligatorio: true, max: 60 }) : null,
    cognome: tipo === "persona" ? testo(d.cognome, "cognome", { obbligatorio: true, max: 60 }) : null,
    ragione_sociale: tipo === "societa" ? testo(d.ragione_sociale, "ragione sociale", { obbligatorio: true, max: 120 }) : null,
    codice_fiscale: cf,
    partita_iva: testo(d.partita_iva, "partita IVA", { max: 20 }),
    telefono: testo(d.telefono, "telefono", { max: 30 }),
    email: testo(d.email, "email", { max: 120 }),
    documento_tipo: testo(d.documento_tipo, "tipo di documento", { max: 40 }),
    documento_numero: testo(d.documento_numero, "numero del documento", { max: 40 }),
    documento_scadenza: data(d.documento_scadenza, "scadenza del documento"),
    profilo_rischio: d.profilo_rischio ? scelta(d.profilo_rischio, ["basso", "medio", "alto"], "profilo di rischio") : null,
    data_verifica: data(d.data_verifica, "data di verifica"),
  };
  const verificatoDa = v.data_verifica && v.data_verifica !== esistente?.data_verifica ? u.id : esistente?.verificato_da ?? null;
  const cid = id ?? nuovoId();
  if (esistente) {
    db.run(`UPDATE clienti SET tipo=?, nome=?, cognome=?, ragione_sociale=?, codice_fiscale=?, partita_iva=?, telefono=?, email=?, documento_tipo=?, documento_numero=?, documento_scadenza=?, profilo_rischio=?, data_verifica=?, verificato_da=?, aggiornato_il=? WHERE id=?`,
      v.tipo, v.nome, v.cognome, v.ragione_sociale, v.codice_fiscale, v.partita_iva, v.telefono, v.email, v.documento_tipo, v.documento_numero, v.documento_scadenza, v.profilo_rischio, v.data_verifica, verificatoDa, ora(), cid);
  } else {
    db.run(`INSERT INTO clienti (id, tipo, nome, cognome, ragione_sociale, codice_fiscale, partita_iva, telefono, email, documento_tipo, documento_numero, documento_scadenza, profilo_rischio, data_verifica, verificato_da, creato_da, creato_il, aggiornato_il)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      cid, v.tipo, v.nome, v.cognome, v.ragione_sociale, v.codice_fiscale, v.partita_iva, v.telefono, v.email, v.documento_tipo, v.documento_numero, v.documento_scadenza, v.profilo_rischio, v.data_verifica, verificatoDa, u.id, ora(), ora());
  }
  if (Array.isArray(d.titolari)) {
    db.run(`DELETE FROM titolari_effettivi WHERE cliente_id = ?`, cid);
    if (tipo === "societa") {
      for (const t of d.titolari.slice(0, 10)) {
        const nome = testo(t.nome, "nome del titolare effettivo", { max: 120 });
        if (!nome) continue;
        db.run(`INSERT INTO titolari_effettivi (id, cliente_id, nome, codice_fiscale, quota) VALUES (?, ?, ?, ?, ?)`,
          nuovoId(), cid, nome, testo(t.codice_fiscale, "codice fiscale del titolare", { max: 16 })?.toUpperCase() ?? null,
          t.quota === "" || t.quota == null ? null : percentuale(t.quota, "quota del titolare"));
      }
    }
  }
  registra(db, u.id, esistente ? "cliente.modificato" : "cliente.creato", "clienti", cid);
  return cid;
}

export function caricaDocumentoCliente(db, u, id, file) {
  const f = filtroClienti(u);
  const c = db.one(`SELECT c.* FROM clienti c WHERE c.id = ? AND ${f.w}`, id, ...f.p);
  if (!c || !vedeDocumentiCliente(db, u, id)) throw new E("Non hai accesso ai documenti di questo cliente.", 403);
  const fid = salvaFile(db, u, "cliente", id, file, TIPI_DOCUMENTO);
  if (c.documento_file_id) eliminaFileRiga(db, c.documento_file_id);
  db.run(`UPDATE clienti SET documento_file_id = ?, aggiornato_il = ? WHERE id = ?`, fid, ora(), id);
  return fid;
}

// ---------------------------------------------------------------------
// Pratiche
// ---------------------------------------------------------------------
function praticaVisibile(db, u, id) {
  const f = filtroAgente(u, "p.agente_id");
  return db.one(`SELECT p.* FROM pratiche p WHERE p.id = ? AND ${f.w}`, id, ...f.p);
}

/** Motivi per cui la pratica non può essere chiusa (vuoto = si può chiudere). */
export function motiviBlocco(db, praticaId) {
  const p = db.one(`SELECT * FROM pratiche WHERE id = ?`, praticaId);
  const motivi = [];
  for (const v of db.all(`SELECT v.stato, m.etichetta FROM pratica_voci v JOIN checklist_modelli m ON m.id = v.modello_id
                          WHERE v.pratica_id = ? AND v.obbligatoria = 1 AND v.stato != 'fatto' ORDER BY m.ordine`, praticaId)) {
    motivi.push(`${v.etichetta}: non completata`);
  }
  const parti = db.all(`SELECT pp.ruolo, c.* FROM pratica_parti pp JOIN clienti c ON c.id = pp.cliente_id WHERE pp.pratica_id = ?`, praticaId);
  if (!parti.some((x) => x.ruolo === "venditore")) motivi.push("Manca il venditore");
  if (!parti.some((x) => x.ruolo === "acquirente")) motivi.push("Manca l'acquirente");
  for (const c of parti) {
    const m = mancanzeAml(db, c, p.data_rogito || oggi());
    if (m.length) motivi.push(`Antiriciclaggio ${c.ruolo} ${nomeCliente(c)}: manca ${m.join(", ")}`);
  }
  if (!p.data_rogito) motivi.push("Manca la data del rogito");
  return motivi;
}

export function elencoPratiche(db, u, q = {}) {
  const f = filtroAgente(u, "p.agente_id");
  const p = [...f.p];
  let extra = "";
  if (q.stato && ["aperta", "chiusa", "annullata"].includes(q.stato)) { extra = "AND p.stato = ?"; p.push(q.stato); }
  return db.all(
    `SELECT p.id, p.stato, p.data_rogito, p.prezzo_vendita_cent, p.creato_il, p.agente_id, i.indirizzo, i.comune,
            a.nome || ' ' || a.cognome AS agente_nome,
            (SELECT COUNT(*) FROM pratica_voci v WHERE v.pratica_id = p.id) AS voci_totali,
            (SELECT COUNT(*) FROM pratica_voci v WHERE v.pratica_id = p.id AND v.stato = 'fatto') AS voci_fatte,
            (SELECT MIN(v.scadenza) FROM pratica_voci v WHERE v.pratica_id = p.id AND v.stato != 'fatto' AND v.scadenza IS NOT NULL) AS prossima_scadenza
     FROM pratiche p JOIN immobili i ON i.id = p.immobile_id JOIN utenti a ON a.id = p.agente_id
     WHERE ${f.w} ${extra}
     ORDER BY CASE p.stato WHEN 'aperta' THEN 0 WHEN 'chiusa' THEN 1 ELSE 2 END, p.aggiornato_il DESC`,
    ...p,
  );
}

export function schedaPratica(db, u, id) {
  const p = praticaVisibile(db, u, id);
  if (!p) throw new E("Pratica non trovata.", 404);
  p.immobile = db.one(`SELECT id, indirizzo, comune, tipologia, origine, prezzo_cent FROM immobili WHERE id = ?`, p.immobile_id);
  p.agente_nome = db.one(`SELECT nome || ' ' || cognome AS n FROM utenti WHERE id = ?`, p.agente_id)?.n;
  p.parti = db.all(`SELECT pp.ruolo, c.* FROM pratica_parti pp JOIN clienti c ON c.id = pp.cliente_id WHERE pp.pratica_id = ?`, id)
    .map((c) => ({ cliente_id: c.id, ruolo: c.ruolo, nome: nomeCliente(c), tipo: c.tipo, mancanze_aml: mancanzeAml(db, c, p.data_rogito || oggi()) }));
  const privati = u.ruolo === "admin" || u.ruolo === "backoffice" || p.agente_id === u.id;
  p.voci = db.all(
    `SELECT v.*, m.etichetta, r.nome || ' ' || r.cognome AS responsabile_nome,
            (SELECT f.id FROM file f WHERE f.entita = 'voce' AND f.entita_id = v.id ORDER BY f.creato_il DESC LIMIT 1) AS allegato_id,
            (SELECT f.nome FROM file f WHERE f.entita = 'voce' AND f.entita_id = v.id ORDER BY f.creato_il DESC LIMIT 1) AS allegato_nome
     FROM pratica_voci v JOIN checklist_modelli m ON m.id = v.modello_id LEFT JOIN utenti r ON r.id = v.responsabile_id
     WHERE v.pratica_id = ? ORDER BY m.ordine`, id,
  ).map((v) => (!privati && v.modello_id.startsWith("aml_") ? { ...v, allegato_id: null, allegato_nome: v.allegato_id ? "Riservato" : null } : v));
  p.motivi_blocco = p.stato === "aperta" ? motiviBlocco(db, id) : [];
  p.modificabile = p.stato === "aperta";
  p.provvigione_id = vedeEconomia(u) ? db.one(`SELECT id FROM provvigioni WHERE pratica_id = ?`, id)?.id ?? null : null;
  // Responsabili possibili: chi lavora sulla pratica (agente, back office, admin).
  p.responsabili = db.all(`SELECT id, nome || ' ' || cognome AS nome, ruolo FROM utenti WHERE attivo = 1 AND (id = ? OR ruolo IN ('backoffice','admin')) ORDER BY ruolo, cognome`, p.agente_id);
  return p;
}

function impostaParti(db, u, praticaId, venditori, acquirenti) {
  const f = filtroClienti(u);
  const verifica = (cid) => {
    if (!db.one(`SELECT 1 AS c FROM clienti c WHERE c.id = ? AND ${f.w}`, cid, ...f.p)) throw new E("Uno dei clienti scelti non è valido.");
  };
  const v = [...new Set(venditori || [])];
  const a = [...new Set(acquirenti || [])];
  [...v, ...a].forEach(verifica);
  db.run(`DELETE FROM pratica_parti WHERE pratica_id = ?`, praticaId);
  for (const cid of v) db.run(`INSERT INTO pratica_parti (pratica_id, cliente_id, ruolo) VALUES (?, ?, 'venditore')`, praticaId, cid);
  for (const cid of a) db.run(`INSERT INTO pratica_parti (pratica_id, cliente_id, ruolo) VALUES (?, ?, 'acquirente')`, praticaId, cid);
}

export function creaPratica(db, u, d) {
  const i = immobileVisibile(db, u, d.immobile_id);
  if (!i) throw new E("Scegli un immobile.");
  if (db.one(`SELECT 1 AS c FROM pratiche WHERE immobile_id = ? AND stato = 'aperta'`, i.id)) throw new E("Per questo immobile c'è già una pratica aperta.");
  if (["venduto", "ritirato"].includes(i.stato)) throw new E("L'immobile è venduto o ritirato.");
  const id = nuovoId();
  db.run(`INSERT INTO pratiche (id, immobile_id, agente_id, prezzo_vendita_cent, data_rogito, stato, creato_il, aggiornato_il) VALUES (?, ?, ?, ?, ?, 'aperta', ?, ?)`,
    id, i.id, i.agente_id, intero(d.prezzo_vendita_cent, "prezzo di vendita"), data(d.data_rogito, "data del rogito"), ora(), ora());
  for (const m of elencoModelli(db)) {
    db.run(`INSERT INTO pratica_voci (id, pratica_id, modello_id, obbligatoria, stato, responsabile_id, aggiornato_il) VALUES (?, ?, ?, ?, 'da_fare', ?, ?)`,
      nuovoId(), id, m.id, m.obbligatoria, i.agente_id, ora());
  }
  impostaParti(db, u, id, d.venditori, d.acquirenti);
  db.run(`UPDATE immobili SET stato = 'in_trattativa', aggiornato_il = ? WHERE id = ?`, ora(), i.id);
  registra(db, u.id, "pratica.creata", "pratiche", id);
  return id;
}

function praticaModificabile(db, u, id) {
  const p = praticaVisibile(db, u, id);
  if (!p) throw new E("Pratica non trovata.", 404);
  if (p.stato !== "aperta") throw new E("La pratica è chiusa: non si può più modificare.");
  return p;
}

export function aggiornaPratica(db, u, id, d) {
  praticaModificabile(db, u, id);
  db.run(`UPDATE pratiche SET prezzo_vendita_cent = ?, data_rogito = ?, aggiornato_il = ? WHERE id = ?`,
    intero(d.prezzo_vendita_cent, "prezzo di vendita"), data(d.data_rogito, "data del rogito"), ora(), id);
  if (d.venditori || d.acquirenti) impostaParti(db, u, id, d.venditori, d.acquirenti);
  registra(db, u.id, "pratica.modificata", "pratiche", id);
}

export function aggiornaVoce(db, u, praticaId, voceId, d) {
  praticaModificabile(db, u, praticaId);
  const v = db.one(`SELECT * FROM pratica_voci WHERE id = ? AND pratica_id = ?`, voceId, praticaId);
  if (!v) throw new E("Voce non trovata.", 404);
  const responsabile = d.responsabile_id === undefined ? v.responsabile_id : d.responsabile_id || null;
  if (responsabile && !db.one(`SELECT 1 AS c FROM utenti WHERE id = ? AND attivo = 1`, responsabile)) throw new E("Responsabile non valido.");
  db.run(`UPDATE pratica_voci SET stato = ?, responsabile_id = ?, scadenza = ?, note = ?, aggiornato_il = ? WHERE id = ?`,
    scelta(d.stato ?? v.stato, ["da_fare", "in_corso", "fatto"], "stato"), responsabile,
    d.scadenza === undefined ? v.scadenza : data(d.scadenza, "scadenza"),
    d.note === undefined ? v.note : testo(d.note, "note", { max: 1000 }), ora(), voceId);
  registra(db, u.id, "pratica.voce_aggiornata", "pratiche", praticaId);
}

export function allegaAVoce(db, u, praticaId, voceId, file) {
  const p = praticaModificabile(db, u, praticaId);
  const v = db.one(`SELECT * FROM pratica_voci WHERE id = ? AND pratica_id = ?`, voceId, praticaId);
  if (!v) throw new E("Voce non trovata.", 404);
  if (v.modello_id.startsWith("aml_") && !(u.ruolo === "admin" || u.ruolo === "backoffice" || p.agente_id === u.id)) {
    throw new E("Gli allegati dell'antiriciclaggio li gestiscono l'agente della pratica e il back office.", 403);
  }
  return salvaFile(db, u, "voce", voceId, file, TIPI_DOCUMENTO);
}

export function chiudiPratica(db, u, id) {
  const p = praticaModificabile(db, u, id);
  if (!["admin", "backoffice"].includes(u.ruolo) && p.agente_id !== u.id) throw new E("Possono chiudere la pratica l'agente, il back office e l'amministrazione.", 403);
  const motivi = motiviBlocco(db, id);
  if (motivi.length) throw new E(`La pratica non si può chiudere: ${motivi.join("; ")}.`);
  db.run(`UPDATE pratiche SET stato = 'chiusa', chiusa_il = ?, aggiornato_il = ? WHERE id = ?`, ora(), ora(), id);
  db.run(`UPDATE immobili SET stato = 'venduto', aggiornato_il = ? WHERE id = ?`, ora(), p.immobile_id);
  registra(db, u.id, "pratica.chiusa", "pratiche", id);
}

export function annullaPratica(db, u, id) {
  const p = praticaModificabile(db, u, id);
  if (!["admin", "backoffice"].includes(u.ruolo)) throw new E("Può annullare una pratica solo il back office o l'amministrazione.", 403);
  db.run(`UPDATE pratiche SET stato = 'annullata', aggiornato_il = ? WHERE id = ?`, ora(), id);
  db.run(`UPDATE immobili SET stato = 'attivo', aggiornato_il = ? WHERE id = ? AND stato = 'in_trattativa'`, ora(), p.immobile_id);
  registra(db, u.id, "pratica.annullata", "pratiche", id);
}

// ---------------------------------------------------------------------
// Provvigioni
// ---------------------------------------------------------------------
function calcolaESalva(db, u, provvigione) {
  const p = db.one(`SELECT * FROM pratiche WHERE id = ?`, provvigione.pratica_id);
  if (!p.data_rogito) throw new E("Per calcolare la provvigione serve la data del rogito.");
  const immobile = db.one(`SELECT origine FROM immobili WHERE id = ?`, p.immobile_id);
  const agente = db.one(`SELECT * FROM agenti WHERE utente_id = ?`, p.agente_id);
  const capo = agente?.reclutato_da
    ? db.one(`SELECT u.id, (u.attivo = 1 AND COALESCE(a.stato, 'attivo') = 'attivo') AS attivo FROM utenti u LEFT JOIN agenti a ON a.utente_id = u.id WHERE u.id = ?`, agente.reclutato_da)
    : null;
  const piano = pianoAlla(db, p.agente_id, p.data_rogito);
  if (!piano) throw new E("L'agente della pratica non ha un piano: impostalo nella sua scheda.");
  let r;
  try {
    r = calcolaProvvigione({
    totaleCent: provvigione.importo_venditore_cent + provvigione.importo_acquirente_cent,
    piano,
    origine: immobile.origine,
    regole: regoleAlla(db, p.data_rogito),
    capoSquadra: capo ? { id: capo.id, attivo: Boolean(capo.attivo) } : null,
    dataReclutamento: agente?.data_reclutamento ?? null,
    dataRiferimento: p.data_rogito,
  });
  } catch (e) {
    throw new E(`Calcolo non riuscito: ${e.message}`);
  }
  db.run(`UPDATE provvigioni_calcoli SET attivo = 0 WHERE provvigione_id = ?`, provvigione.id);
  db.run(`INSERT INTO provvigioni_calcoli (provvigione_id, attivo, agente_id, totale_cent, quota_agente_cent, quota_societa_cent, quota_capo_cent, piano_codice, piano_nome,
          percentuale_agente, lead_aziendale, regole_id, quota_capo_percentuale, mesi_bonus_reclutamento, capo_squadra_id, mesi_da_reclutamento, data_riferimento, calcolato_il, calcolato_da)
          VALUES (?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    provvigione.id, p.agente_id, r.totale_cent, r.quota_agente_cent, r.quota_societa_cent, r.quota_capo_cent, r.piano_codice, r.piano_nome,
    r.percentuale_agente, r.lead_aziendale ? 1 : 0, r.regole_id, r.quota_capo_percentuale, r.mesi_bonus_reclutamento, r.capo_squadra_id,
    r.mesi_da_reclutamento, r.data_riferimento, ora(), u.id);
  return r;
}

export function registraProvvigione(db, u, d) {
  soloAdmin(u);
  const p = db.one(`SELECT * FROM pratiche WHERE id = ?`, d.pratica_id);
  if (!p) throw new E("Pratica non trovata.", 404);
  if (p.stato === "annullata") throw new E("La pratica è annullata.");
  if (db.one(`SELECT 1 AS c FROM provvigioni WHERE pratica_id = ?`, p.id)) throw new E("Per questa pratica la provvigione è già registrata.");
  const id = nuovoId();
  db.run(`INSERT INTO provvigioni (id, pratica_id, importo_venditore_cent, importo_acquirente_cent, stato, creato_il, aggiornato_il) VALUES (?, ?, ?, ?, 'da_incassare', ?, ?)`,
    id, p.id, intero(d.importo_venditore_cent, "provvigione venditore", { obbligatorio: true }),
    intero(d.importo_acquirente_cent, "provvigione acquirente", { obbligatorio: true }), ora(), ora());
  calcolaESalva(db, u, db.one(`SELECT * FROM provvigioni WHERE id = ?`, id));
  registra(db, u.id, "provvigione.registrata", "provvigioni", id);
  return id;
}

export function aggiornaImportiProvvigione(db, u, id, d) {
  soloAdmin(u);
  const pv = db.one(`SELECT * FROM provvigioni WHERE id = ?`, id);
  if (!pv) throw new E("Provvigione non trovata.", 404);
  if (pv.stato === "agente_pagato") throw new E("La provvigione è già stata pagata all'agente: non si può ricalcolare.");
  db.run(`UPDATE provvigioni SET importo_venditore_cent = ?, importo_acquirente_cent = ?, aggiornato_il = ? WHERE id = ?`,
    intero(d.importo_venditore_cent, "provvigione venditore", { obbligatorio: true }), intero(d.importo_acquirente_cent, "provvigione acquirente", { obbligatorio: true }), ora(), id);
  calcolaESalva(db, u, db.one(`SELECT * FROM provvigioni WHERE id = ?`, id));
  registra(db, u.id, "provvigione.ricalcolata", "provvigioni", id);
}

export function cambiaStatoProvvigione(db, u, id, d) {
  soloAdmin(u);
  const pv = db.one(`SELECT * FROM provvigioni WHERE id = ?`, id);
  if (!pv) throw new E("Provvigione non trovata.", 404);
  const stato = scelta(d.stato, ["da_incassare", "incassata", "agente_pagato"], "stato");
  const quando = data(d.data || oggi(), "data", { obbligatoria: true });
  if (stato === "agente_pagato" && pv.stato === "da_incassare") throw new E("Prima segna la provvigione come incassata.");
  db.run(`UPDATE provvigioni SET stato = ?, data_incasso = ?, data_pagamento_agente = ?, aggiornato_il = ? WHERE id = ?`, stato,
    stato === "da_incassare" ? null : stato === "incassata" ? quando : pv.data_incasso ?? quando,
    stato === "agente_pagato" ? quando : null, ora(), id);
  registra(db, u.id, `provvigione.${stato}`, "provvigioni", id);
}

/** Mostra a ciascuno solo le quote che gli spettano. */
function formaProvvigione(u, r) {
  const base = {
    id: r.id, pratica_id: r.pratica_id, indirizzo: r.indirizzo, comune: r.comune, data_rogito: r.data_rogito, stato: r.stato,
    data_incasso: r.data_incasso, data_pagamento_agente: r.data_pagamento_agente, agente_id: r.agente_id, agente_nome: r.agente_nome,
    piano_nome: r.piano_nome, lead_aziendale: Boolean(r.lead_aziendale),
  };
  if (u.ruolo === "admin" || u.ruolo === "manager") {
    return { ...base, ...pick(r, ["importo_venditore_cent", "importo_acquirente_cent", "totale_cent", "quota_agente_cent", "quota_societa_cent", "quota_capo_cent",
      "percentuale_agente", "quota_capo_percentuale", "capo_squadra_id", "capo_nome", "mesi_da_reclutamento", "mesi_bonus_reclutamento", "regole_id", "calcolato_il"]), completa: true };
  }
  if (r.agente_id === u.id) {
    return { ...base, totale_cent: r.totale_cent, quota_mia_cent: r.quota_agente_cent, percentuale_agente: r.percentuale_agente, mia: "agente" };
  }
  if (u.ruolo === "capo_squadra" && r.capo_squadra_id === u.id) {
    return { ...base, quota_mia_cent: r.quota_capo_cent, mia: "capo" };
  }
  return { ...base, mia: null };
}
const pick = (o, chiavi) => Object.fromEntries(chiavi.map((k) => [k, o[k]]));

const SELECT_PROVVIGIONI = `
  SELECT pv.*, p.data_rogito, p.agente_id, i.indirizzo, i.comune, a.nome || ' ' || a.cognome AS agente_nome,
         c.totale_cent, c.quota_agente_cent, c.quota_societa_cent, c.quota_capo_cent, c.piano_nome, c.percentuale_agente, c.lead_aziendale,
         c.quota_capo_percentuale, c.capo_squadra_id, c.mesi_da_reclutamento, c.mesi_bonus_reclutamento, c.regole_id, c.calcolato_il,
         k.nome || ' ' || k.cognome AS capo_nome
  FROM provvigioni pv JOIN pratiche p ON p.id = pv.pratica_id JOIN immobili i ON i.id = p.immobile_id JOIN utenti a ON a.id = p.agente_id
  LEFT JOIN provvigioni_calcoli c ON c.provvigione_id = pv.id AND c.attivo = 1
  LEFT JOIN utenti k ON k.id = c.capo_squadra_id`;

export function elencoProvvigioni(db, u, q = {}) {
  if (!vedeEconomia(u)) throw new E("Le provvigioni non sono visibili al back office.", 403);
  const f = filtroAgente(u, "p.agente_id");
  const p = [...f.p];
  let extra = "";
  if (q.stato && ["da_incassare", "incassata", "agente_pagato"].includes(q.stato)) { extra = "AND pv.stato = ?"; p.push(q.stato); }
  const righe = db.all(`${SELECT_PROVVIGIONI} WHERE ${f.w} ${extra} ORDER BY p.data_rogito DESC`, ...p).map((r) => formaProvvigione(u, r));
  // Pratiche chiuse senza provvigione: le vede l'admin per registrarle.
  const daRegistrare = u.ruolo === "admin"
    ? db.all(`SELECT p.id, p.data_rogito, i.indirizzo, i.comune, a.nome || ' ' || a.cognome AS agente_nome FROM pratiche p JOIN immobili i ON i.id = p.immobile_id
              JOIN utenti a ON a.id = p.agente_id WHERE p.stato != 'annullata' AND p.data_rogito IS NOT NULL AND p.id NOT IN (SELECT pratica_id FROM provvigioni) ORDER BY p.data_rogito DESC`)
    : [];
  return { provvigioni: righe, da_registrare: daRegistrare };
}

export function schedaProvvigione(db, u, id) {
  if (!vedeEconomia(u)) throw new E("Le provvigioni non sono visibili al back office.", 403);
  const f = filtroAgente(u, "p.agente_id");
  const r = db.one(`${SELECT_PROVVIGIONI} WHERE pv.id = ? AND ${f.w}`, id, ...f.p);
  if (!r) throw new E("Provvigione non trovata.", 404);
  const out = formaProvvigione(u, r);
  if (u.ruolo === "admin") {
    out.storico_calcoli = db.all(`SELECT id, attivo, totale_cent, quota_agente_cent, quota_societa_cent, quota_capo_cent, piano_nome, percentuale_agente, calcolato_il
                                  FROM provvigioni_calcoli WHERE provvigione_id = ? ORDER BY id DESC`, id);
  }
  return out;
}

// ---------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------
export function dashboard(db, u) {
  const g = oggi();
  const mese = g.slice(0, 7);
  const anno = g.slice(0, 4);
  const fi = filtroAgente(u, "i.agente_id");
  const fp = filtroAgente(u, "p.agente_id");
  const out = { oggi: g };

  out.immobili_attivi = db.one(`SELECT COUNT(*) AS n FROM immobili i WHERE i.stato IN ('attivo','in_trattativa') AND ${fi.w}`, ...fi.p).n;
  out.pratiche_aperte = db.one(`SELECT COUNT(*) AS n FROM pratiche p WHERE p.stato = 'aperta' AND ${fp.w}`, ...fp.p).n;
  out.incarichi_in_scadenza = db.all(
    `SELECT i.id, i.indirizzo, i.comune, i.incarico_scadenza, a.nome || ' ' || a.cognome AS agente_nome FROM immobili i JOIN utenti a ON a.id = i.agente_id
     WHERE i.stato IN ('attivo','in_acquisizione','in_trattativa') AND i.incarico_scadenza BETWEEN ? AND ? AND ${fi.w} ORDER BY i.incarico_scadenza LIMIT 10`,
    g, piuGiorni(g, 30), ...fi.p);
  out.voci_in_scadenza = db.all(
    `SELECT v.scadenza, m.etichetta, p.id AS pratica_id, i.indirizzo FROM pratica_voci v JOIN checklist_modelli m ON m.id = v.modello_id
     JOIN pratiche p ON p.id = v.pratica_id JOIN immobili i ON i.id = p.immobile_id
     WHERE p.stato = 'aperta' AND v.stato != 'fatto' AND v.scadenza IS NOT NULL AND v.scadenza <= ? AND ${fp.w} ORDER BY v.scadenza LIMIT 10`,
    piuGiorni(g, 7), ...fp.p);

  if (u.ruolo === "agente" || u.ruolo === "capo_squadra") {
    out.provvigioni_mie = db.one(
      `SELECT COALESCE(SUM(c.quota_agente_cent), 0) AS maturate, COALESCE(SUM(CASE WHEN pv.stato = 'agente_pagato' THEN c.quota_agente_cent END), 0) AS pagate
       FROM provvigioni pv JOIN provvigioni_calcoli c ON c.provvigione_id = pv.id AND c.attivo = 1 JOIN pratiche p ON p.id = pv.pratica_id
       WHERE p.agente_id = ? AND substr(p.data_rogito, 1, 4) = ?`, u.id, anno);
  }
  if (u.ruolo === "capo_squadra") {
    out.provvigioni_team = db.one(
      `SELECT COALESCE(SUM(c.quota_capo_cent), 0) AS maturate FROM provvigioni_calcoli c JOIN provvigioni pv ON pv.id = c.provvigione_id JOIN pratiche p ON p.id = pv.pratica_id
       WHERE c.attivo = 1 AND c.capo_squadra_id = ? AND substr(p.data_rogito, 1, 4) = ?`, u.id, anno).maturate;
    out.team = db.one(`SELECT COUNT(*) AS n FROM agenti WHERE reclutato_da = ? AND stato = 'attivo'`, u.id).n;
  }
  if (u.ruolo === "admin" || u.ruolo === "manager") {
    const fa = filtroAgente(u, "a.utente_id");
    out.agenti_per_piano = db.all(`SELECT p.nome AS piano, COUNT(a.utente_id) AS n FROM piani p LEFT JOIN agenti a ON a.piano_id = p.id AND a.stato = 'attivo' AND ${fa.w}
                                   GROUP BY p.id ORDER BY p.ordine`, ...fa.p);
    out.vendite_mese = db.one(`SELECT COUNT(*) AS n, COALESCE(SUM(p.prezzo_vendita_cent), 0) AS volume FROM pratiche p WHERE p.stato = 'chiusa' AND substr(p.data_rogito, 1, 7) = ? AND ${fp.w}`, mese, ...fp.p);
    out.incassi_societa_mese = db.one(
      `SELECT COALESCE(SUM(c.quota_societa_cent), 0) AS societa, COALESCE(SUM(c.totale_cent), 0) AS totale FROM provvigioni pv
       JOIN provvigioni_calcoli c ON c.provvigione_id = pv.id AND c.attivo = 1 JOIN pratiche p ON p.id = pv.pratica_id
       WHERE pv.stato IN ('incassata','agente_pagato') AND substr(pv.data_incasso, 1, 7) = ? AND ${fp.w}`, mese, ...fp.p);
    out.classifica = db.all(
      `SELECT a.id, a.nome || ' ' || a.cognome AS nome, COUNT(p.id) AS vendite, COALESCE(SUM(p.prezzo_vendita_cent), 0) AS volume
       FROM pratiche p JOIN utenti a ON a.id = p.agente_id WHERE p.stato = 'chiusa' AND substr(p.data_rogito, 1, 4) = ? AND ${fp.w}
       GROUP BY a.id ORDER BY vendite DESC, volume DESC LIMIT 10`, anno, ...fp.p);
  }
  if (u.ruolo === "backoffice" || u.ruolo === "admin") {
    out.aml_incompleti = db.all(
      `SELECT DISTINCT c.*, p.id AS pratica_id FROM pratica_parti pp JOIN clienti c ON c.id = pp.cliente_id JOIN pratiche p ON p.id = pp.pratica_id WHERE p.stato = 'aperta'`)
      .filter((c) => mancanzeAml(db, c).length).slice(0, 10).map((c) => ({ cliente_id: c.id, nome: nomeCliente(c), pratica_id: c.pratica_id, mancanze: mancanzeAml(db, c) }));
  }
  return out;
}

/** Dati per i menu a tendina dei moduli, già filtrati per ruolo. */
export function opzioni(db, u) {
  const fa = filtroAgente(u, "a.utente_id");
  return {
    agenti: db.all(`SELECT u.id, u.nome || ' ' || u.cognome AS nome, u.ruolo FROM agenti a JOIN utenti u ON u.id = a.utente_id WHERE a.stato = 'attivo' AND ${fa.w} ORDER BY u.cognome`, ...fa.p),
    capi: u.ruolo === "admin" ? db.all(`SELECT id, nome || ' ' || cognome AS nome FROM utenti WHERE ruolo = 'capo_squadra' ORDER BY cognome`) : [],
    manager: u.ruolo === "admin" ? db.all(`SELECT id, nome || ' ' || cognome AS nome FROM utenti WHERE ruolo = 'manager' ORDER BY cognome`) : [],
    territori: db.all(`SELECT id, nome FROM territori ORDER BY nome`),
    piani: elencoPiani(db, u),
    tipologie: TIPOLOGIE,
  };
}

// ---------------------------------------------------------------------
// Dati di prova per le sezioni (tutto inventato: nomi, codici fiscali, indirizzi)
// ---------------------------------------------------------------------
// PNG 1x1 grigio: sta al posto delle scansioni dei documenti nei dati di prova.
const PNG_FINTO = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

const PROVA_IMMOBILI = [
  ["Via Paolo Sarpi 14", "Milano", "Appartamento", 85, 3, 42000000],
  ["Viale Monza 220", "Milano", "Appartamento", 62, 2, 27900000],
  ["Via Italia 8", "Monza", "Attico", 140, 5, 69000000],
  ["Via Borgo Palazzo 51", "Bergamo", "Appartamento", 95, 4, 31500000],
  ["Via dei Mille 3", "Brescia", "Villetta a schiera", 160, 6, 44900000],
  ["Corso Garibaldi 77", "Milano", "Loft", 110, 3, 61000000],
  ["Via Roma 120", "Como", "Appartamento", 70, 3, 23000000],
  ["Via Manzoni 9", "Lecco", "Villa", 260, 8, 89000000],
  ["Via Tuscolana 410", "Roma", "Appartamento", 90, 4, 37900000],
  ["Via Appia Nuova 655", "Roma", "Appartamento", 75, 3, 31000000],
  ["Viale Marconi 180", "Roma", "Ufficio", 120, 5, 45000000],
  ["Via Cassia 1020", "Roma", "Villa", 300, 9, 125000000],
  ["Corso della Repubblica 44", "Latina", "Appartamento", 100, 4, 19800000],
  ["Via Garibaldi 22", "Viterbo", "Rustico", 180, 6, 21000000],
  ["Lungotevere Flaminio 16", "Roma", "Attico", 150, 5, 135000000],
  ["Via Prenestina 300", "Roma", "Box/Garage", 18, 1, 3500000],
];
const PROVA_CLIENTI = [
  ["Marco", "Rossi", "RSSMRC70A01F205X"], ["Laura", "Ferrari", "FRRLRA82B41F205Y"], ["Giorgio", "Esposito", "SPSGRG65C12H501Z"],
  ["Anna", "Romano", "RMNNNA90D52H501W"], ["Paola", "Gatti", "GTTPLA77E45F704V"], ["Roberto", "Villa", "VLLRRT60H10A794U"],
  ["Silvia", "Marchetti", "MRCSLV85L51H501T"], ["Andrea", "Ferri", "FRRNDR79M20F205S"], ["Carla", "Testa", "TSTCRL68P47H501R"],
  ["Fabio", "Leone", "LNEFBA88R03F205Q"],
];

/** Riempie le sezioni con dati finti coerenti. Non fa nulla se ci sono già immobili. */
export function caricaDatiProvaModuli(db, adminId) {
  if (db.one(`SELECT COUNT(*) AS n FROM immobili`).n > 0) return { immobili: 0 };
  const admin = { id: adminId, ruolo: "admin" };
  const g = oggi();
  const fa = (giorni) => piuGiorni(g, -giorni);
  const idDi = (email) => db.one(`SELECT id FROM utenti WHERE email = ?`, email)?.id;
  const capi = ["capo1@esempio.it", "capo2@esempio.it", "capo3@esempio.it"].map(idDi);
  const agenti = Array.from({ length: 12 }, (_, i) => idDi(`agente${i + 1}@esempio.it`));
  if (agenti.some((a) => !a) || capi.some((c) => !c)) return { immobili: 0 };

  const piani = ["starter", "pro", "elite", "partner", "pro", "starter", "elite", "pro", "starter", "partner", "pro", "elite"];
  capi.forEach((id, i) => aggiornaAgente(db, admin, id, {
    nuovo: true, piano_id: "elite", data_ingresso: fa(1500 + i * 90), piano_dal: fa(1500 + i * 90),
    numero_rea: `MI-${200100 + i}`, data_abilitazione: fa(3000), partita_iva: `0${1234567890 + i}`.slice(-11),
  }));
  agenti.forEach((id, i) => {
    const capo = i < 9 ? capi[Math.floor(i / 3)] : null;
    // Primo di ogni squadra reclutato da poco (capo prende la sua parte), terzo da più di 24 mesi.
    const reclutato = capo ? fa([300, 500, 900][i % 3]) : null;
    aggiornaAgente(db, admin, id, {
      nuovo: true, piano_id: piani[i], data_ingresso: reclutato ?? fa(700), piano_dal: reclutato ?? fa(700),
      reclutato_da: capo, data_reclutamento: reclutato, numero_rea: `${i < 6 ? "MI" : "RM"}-${300200 + i}`,
      data_abilitazione: fa(1200 + i * 30), partita_iva: `${9876543210 + i * 7}`.padStart(11, "0").slice(-11),
    });
  });

  const immobili = PROVA_IMMOBILI.map(([indirizzo, comune, tipologia, mq, locali, prezzo], i) => {
    const agente = agenti[i < 8 ? i % 6 : 6 + (i % 6)];
    return salvaImmobile(db, admin, null, {
      indirizzo, comune, tipologia, mq, locali, prezzo_cent: prezzo, agente_id: agente,
      descrizione: `${tipologia} di ${mq} mq a ${comune}, ${locali} locali. Descrizione di prova.`,
      esclusiva: i % 3 !== 2, incarico_inizio: fa(200 - i * 5), incarico_scadenza: piuGiorni(g, i % 4 === 0 ? 20 : 120 + i * 10),
      origine: i % 4 === 1 ? "lead_aziendale" : "agente", stato: i % 5 === 4 ? "in_acquisizione" : "attivo",
    });
  });

  const clienti = PROVA_CLIENTI.map(([nome, cognome, cf], i) => {
    const completo = i < 8;
    const id = salvaCliente(db, { id: agenti[i % 6], ruolo: "agente" }, null, {
      tipo: "persona", nome, cognome, codice_fiscale: cf, telefono: `+39 333 000 ${String(1000 + i)}`, email: `cliente${i + 1}@esempio.it`,
      documento_tipo: "Carta d'identità", documento_numero: `CA${String(10000 + i * 37)}XX`, documento_scadenza: piuGiorni(g, 900),
      profilo_rischio: completo ? ["basso", "medio", "basso", "alto"][i % 4] : null, data_verifica: completo ? fa(40 + i) : null,
    });
    if (completo) caricaDocumentoCliente(db, admin, id, { nome: "documento.png", tipo: "image/png", dati: PNG_FINTO });
    return id;
  });
  const societa = salvaCliente(db, admin, null, {
    tipo: "societa", ragione_sociale: "Immobiliare Esempio S.r.l.", codice_fiscale: "01234567890", partita_iva: "01234567890",
    profilo_rischio: "medio", data_verifica: fa(30), documento_tipo: "Visura camerale", documento_numero: "VC-0001",
    titolari: [{ nome: "Mario Esempio", codice_fiscale: "SMPMRA60A01F205A", quota: 100 }],
  });
  caricaDocumentoCliente(db, admin, societa, { nome: "visura.png", tipo: "image/png", dati: PNG_FINTO });

  // Pratiche: quattro chiuse (con provvigione), due aperte a metà.
  const chiuse = [
    [immobili[0], clienti[0], clienti[1], fa(10), 41000000, [1230000, 1230000], "incassata"],
    [immobili[1], clienti[2], clienti[3], fa(5), 27000000, [810000, 810000], "da_incassare"],
    [immobili[8], clienti[4], clienti[5], fa(60), 37000000, [1110000, 1110000], "agente_pagato"],
    [immobili[3], societa, clienti[6], fa(25), 30500000, [915000, 915000], "incassata"],
  ];
  let pratiche = 0;
  for (const [imm, venditore, acquirente, rogito, prezzo, importi, stato] of chiuse) {
    const pid = creaPratica(db, admin, { immobile_id: imm, venditori: [venditore], acquirenti: [acquirente], prezzo_vendita_cent: prezzo, data_rogito: rogito });
    db.run(`UPDATE pratica_voci SET stato = 'fatto', aggiornato_il = ? WHERE pratica_id = ?`, ora(), pid);
    chiudiPratica(db, admin, pid);
    const pv = registraProvvigione(db, admin, { pratica_id: pid, importo_venditore_cent: importi[0], importo_acquirente_cent: importi[1] });
    if (stato !== "da_incassare") cambiaStatoProvvigione(db, admin, pv, { stato: "incassata", data: piuGiorni(rogito, 3) > g ? g : piuGiorni(rogito, 3) });
    if (stato === "agente_pagato") cambiaStatoProvvigione(db, admin, pv, { stato: "agente_pagato", data: piuGiorni(rogito, 15) });
    pratiche++;
  }
  const aperte = [
    [immobili[2], clienti[7], clienti[8], piuGiorni(g, 25), 67500000, 6],
    [immobili[9], clienti[9], clienti[1], null, 30000000, 3],
  ];
  for (const [imm, venditore, acquirente, rogito, prezzo, fatte] of aperte) {
    const pid = creaPratica(db, admin, { immobile_id: imm, venditori: [venditore], acquirenti: [acquirente], prezzo_vendita_cent: prezzo, data_rogito: rogito });
    const voci = db.all(`SELECT v.id FROM pratica_voci v JOIN checklist_modelli m ON m.id = v.modello_id WHERE v.pratica_id = ? ORDER BY m.ordine`, pid);
    voci.forEach((v, i) => {
      const stato = i < fatte ? "fatto" : i === fatte ? "in_corso" : "da_fare";
      db.run(`UPDATE pratica_voci SET stato = ?, scadenza = ? WHERE id = ?`, stato, stato === "fatto" ? null : piuGiorni(g, 2 + i * 2), v.id);
    });
    pratiche++;
  }
  registra(db, adminId, "dati_prova_moduli_caricati", "immobili");
  return { immobili: immobili.length, clienti: clienti.length + 1, pratiche };
}
