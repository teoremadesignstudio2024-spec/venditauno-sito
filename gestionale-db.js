// Gestionale UNO: database e regole di accesso.
// Gira dentro il Durable Object GestionaleStore (SQLite di Cloudflare) e, nei test, su node:sqlite.
// Tutte le funzioni ricevono `db`, un piccolo adattatore: { all, one, run, script }.
//
// Regole:
// - Ogni lettura passa da un filtro per ruolo (vedi "Permessi"): nessuna query senza filtro.
// - Niente dati personali nei log o nel registro attività: solo id e nomi di azione.
// - Password solo come hash PBKDF2; sessioni come hash SHA-256 del token.

export const RUOLI = ["admin", "manager", "capo_squadra", "agente", "backoffice"];

const SESSIONE_GIORNI = 30;
const MAX_TENTATIVI = 5;
const BLOCCO_MINUTI = 15;
const PBKDF2_ITERAZIONI = 100000; // massimo consentito dai Workers

// ---------------------------------------------------------------------
// Schema
// ---------------------------------------------------------------------
const MIGRAZIONI = [
  // 1 · base
  `
  CREATE TABLE territori (
    id TEXT PRIMARY KEY,
    nome TEXT NOT NULL UNIQUE,
    manager_id TEXT,
    creato_il TEXT NOT NULL,
    aggiornato_il TEXT NOT NULL
  );
  CREATE TABLE utenti (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    nome TEXT NOT NULL,
    cognome TEXT NOT NULL,
    telefono TEXT,
    ruolo TEXT NOT NULL CHECK (ruolo IN ('admin','manager','capo_squadra','agente','backoffice')),
    territorio_id TEXT REFERENCES territori(id),
    attivo INTEGER NOT NULL DEFAULT 1,
    password_hash TEXT NOT NULL,
    password_salt TEXT NOT NULL,
    creato_il TEXT NOT NULL,
    aggiornato_il TEXT NOT NULL
  );
  CREATE INDEX utenti_territorio ON utenti(territorio_id);
  CREATE TABLE sessioni (
    token_hash TEXT PRIMARY KEY,
    utente_id TEXT NOT NULL REFERENCES utenti(id) ON DELETE CASCADE,
    scade_il TEXT NOT NULL,
    creata_il TEXT NOT NULL
  );
  CREATE TABLE tentativi_login (
    email TEXT PRIMARY KEY,
    falliti INTEGER NOT NULL DEFAULT 0,
    bloccato_fino TEXT
  );
  CREATE TABLE registro_attivita (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    utente_id TEXT,
    azione TEXT NOT NULL,
    tabella TEXT NOT NULL,
    record_id TEXT,
    creato_il TEXT NOT NULL
  );
  -- Pronta per le integrazioni future (GoHighLevel, portali, Stripe, Calendar): nessuna è attiva.
  CREATE TABLE riferimenti_esterni (
    id TEXT PRIMARY KEY,
    entita TEXT NOT NULL,
    entita_id TEXT NOT NULL,
    sistema TEXT NOT NULL CHECK (sistema IN ('ghl','immobiliare','idealista','stripe','gcal')),
    id_esterno TEXT NOT NULL,
    ultima_sincronizzazione TEXT,
    UNIQUE (entita, entita_id, sistema)
  );
  `,
];

export function inizializza(db) {
  db.script(`CREATE TABLE IF NOT EXISTS meta (chiave TEXT PRIMARY KEY, valore TEXT NOT NULL)`);
  const riga = db.one(`SELECT valore FROM meta WHERE chiave = 'versione_schema'`);
  let versione = riga ? Number(riga.valore) : 0;
  while (versione < MIGRAZIONI.length) {
    db.script(MIGRAZIONI[versione]);
    versione++;
    db.run(`INSERT INTO meta (chiave, valore) VALUES ('versione_schema', ?) ON CONFLICT(chiave) DO UPDATE SET valore = excluded.valore`, String(versione));
  }
}

// ---------------------------------------------------------------------
// Utilità
// ---------------------------------------------------------------------
const ora = () => new Date().toISOString();
const id = () => crypto.randomUUID();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

export class ErroreGestionale extends Error {
  constructor(messaggio, stato = 400) {
    super(messaggio);
    this.stato = stato;
  }
}

function normalizzaEmail(email) {
  return String(email || "").trim().toLowerCase();
}

function validaEmail(email) {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ErroreGestionale("Scrivi un'email valida.");
}

function validaPassword(password) {
  if (String(password || "").length < 8) throw new ErroreGestionale("La password deve avere almeno 8 caratteri.");
}

export async function hashPassword(password, salt) {
  const chiave = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(salt), iterations: PBKDF2_ITERAZIONI },
    chiave,
    256,
  );
  return hex(bits);
}

async function sha256(testo) {
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(testo)));
}

function confrontoSicuro(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function registra(db, utenteId, azione, tabella, recordId = null) {
  db.run(
    `INSERT INTO registro_attivita (utente_id, azione, tabella, record_id, creato_il) VALUES (?, ?, ?, ?, ?)`,
    utenteId, azione, tabella, recordId, ora(),
  );
}

// Profilo "pubblico" di un utente: mai hash, salt o sessioni.
function profilo(riga) {
  if (!riga) return null;
  return {
    id: riga.id,
    email: riga.email,
    nome: riga.nome,
    cognome: riga.cognome,
    telefono: riga.telefono ?? null,
    ruolo: riga.ruolo,
    territorio_id: riga.territorio_id ?? null,
    attivo: Boolean(riga.attivo),
  };
}

// ---------------------------------------------------------------------
// Utenti e territori
// ---------------------------------------------------------------------
export function creaTerritorio(db, nome) {
  const nuovo = id();
  db.run(`INSERT INTO territori (id, nome, creato_il, aggiornato_il) VALUES (?, ?, ?, ?)`, nuovo, String(nome).trim(), ora(), ora());
  return nuovo;
}

export async function creaUtente(db, dati) {
  const email = normalizzaEmail(dati.email);
  validaEmail(email);
  validaPassword(dati.password);
  if (!RUOLI.includes(dati.ruolo)) throw new ErroreGestionale("Ruolo non valido.");
  const nome = String(dati.nome || "").trim();
  const cognome = String(dati.cognome || "").trim();
  if (!nome || !cognome) throw new ErroreGestionale("Scrivi nome e cognome.");
  if (db.one(`SELECT 1 AS c FROM utenti WHERE email = ?`, email)) throw new ErroreGestionale("Esiste già un utente con questa email.");

  const nuovo = id();
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  const hash = await hashPassword(dati.password, salt);
  db.run(
    `INSERT INTO utenti (id, email, nome, cognome, telefono, ruolo, territorio_id, attivo, password_hash, password_salt, creato_il, aggiornato_il)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`,
    nuovo, email, nome, cognome, dati.telefono ?? null, dati.ruolo, dati.territorio_id ?? null, hash, salt, ora(), ora(),
  );
  return nuovo;
}

export function serveDiPrimoAccesso(db) {
  return !db.one(`SELECT 1 AS c FROM utenti LIMIT 1`);
}

// ---------------------------------------------------------------------
// Accesso
// ---------------------------------------------------------------------
const ERRORE_ACCESSO = "Email o password non corretti.";

export async function accedi(db, emailGrezza, password, adesso = new Date()) {
  const email = normalizzaEmail(emailGrezza);
  const tentativo = db.one(`SELECT falliti, bloccato_fino FROM tentativi_login WHERE email = ?`, email);
  if (tentativo?.bloccato_fino && new Date(tentativo.bloccato_fino) > adesso) {
    throw new ErroreGestionale(`Troppi tentativi sbagliati. Riprova tra ${BLOCCO_MINUTI} minuti.`, 429);
  }

  const utente = db.one(`SELECT * FROM utenti WHERE email = ?`, email);
  // Calcolo l'hash anche se l'utente non esiste: i tempi di risposta non rivelano quali email ci sono.
  const hash = await hashPassword(String(password || ""), utente?.password_salt ?? "nessun-utente");
  const ok = Boolean(utente) && confrontoSicuro(hash, utente.password_hash);

  if (!ok) {
    const falliti = (tentativo?.falliti ?? 0) + 1;
    const blocco = falliti >= MAX_TENTATIVI ? new Date(adesso.getTime() + BLOCCO_MINUTI * 60000).toISOString() : null;
    db.run(
      `INSERT INTO tentativi_login (email, falliti, bloccato_fino) VALUES (?, ?, ?)
       ON CONFLICT(email) DO UPDATE SET falliti = excluded.falliti, bloccato_fino = excluded.bloccato_fino`,
      email, blocco ? 0 : falliti, blocco,
    );
    throw new ErroreGestionale(ERRORE_ACCESSO, 401);
  }
  if (!utente.attivo) throw new ErroreGestionale("Il tuo account non è attivo. Chiedi all'amministrazione di riattivarlo.", 403);

  db.run(`DELETE FROM tentativi_login WHERE email = ?`, email);
  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  const scade = new Date(adesso.getTime() + SESSIONE_GIORNI * 86400000).toISOString();
  db.run(`INSERT INTO sessioni (token_hash, utente_id, scade_il, creata_il) VALUES (?, ?, ?, ?)`, await sha256(token), utente.id, scade, adesso.toISOString());
  db.run(`DELETE FROM sessioni WHERE scade_il < ?`, adesso.toISOString());
  registra(db, utente.id, "accesso", "utenti", utente.id);
  return { token, scade, utente: profilo(utente) };
}

/** Utente collegato dal token del cookie; null se la sessione non vale o l'utente è disattivato. */
export async function utenteDaToken(db, token, adesso = new Date()) {
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return null;
  const riga = db.one(
    `SELECT u.* FROM sessioni s JOIN utenti u ON u.id = s.utente_id
     WHERE s.token_hash = ? AND s.scade_il > ? AND u.attivo = 1`,
    await sha256(token), adesso.toISOString(),
  );
  return profilo(riga);
}

export async function esci(db, token) {
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return;
  db.run(`DELETE FROM sessioni WHERE token_hash = ?`, await sha256(token));
}

// ---------------------------------------------------------------------
// Permessi: chi vede quali utenti
// ---------------------------------------------------------------------
// Ogni modulo aggiunge qui il suo filtro (immobili, pratiche, clienti, provvigioni).
export function filtroUtenti(utente) {
  switch (utente?.ruolo) {
    case "admin":
    case "backoffice":
      return { where: "1 = 1", params: [] };
    case "manager":
      return { where: "(u.id = ? OR (u.territorio_id IS NOT NULL AND u.territorio_id = ?))", params: [utente.id, utente.territorio_id] };
    // capo_squadra: sé stesso + il suo team (si aggiunge col modulo Agenti)
    case "capo_squadra":
    case "agente":
      return { where: "u.id = ?", params: [utente.id] };
    default:
      return { where: "0 = 1", params: [] };
  }
}

export function utentiVisibili(db, utente) {
  const f = filtroUtenti(utente);
  return db
    .all(`SELECT u.* FROM utenti u WHERE ${f.where} ORDER BY u.cognome, u.nome`, ...f.params)
    .map(profilo);
}

export function soloAdmin(utente) {
  if (utente?.ruolo !== "admin") throw new ErroreGestionale("Questa operazione è riservata all'amministrazione.", 403);
}

// ---------------------------------------------------------------------
// Primo accesso e dati di prova
// ---------------------------------------------------------------------
export async function creaPrimoAdmin(db, dati) {
  if (!serveDiPrimoAccesso(db)) throw new ErroreGestionale("Il gestionale è già stato configurato.", 409);
  const adminId = await creaUtente(db, { ...dati, ruolo: "admin" });
  registra(db, adminId, "primo_accesso", "utenti", adminId);
  return adminId;
}

// Nomi finti, email @esempio.it: nessun dato reale.
const PROVA_TERRITORI = ["Lombardia", "Lazio"];
const PROVA_UTENTI = [
  ["backoffice@esempio.it", "Sara", "Gallo", "backoffice", null],
  ["manager.lombardia@esempio.it", "Paolo", "Conti", "manager", "Lombardia"],
  ["manager.lazio@esempio.it", "Elena", "Marini", "manager", "Lazio"],
  ["capo1@esempio.it", "Luca", "Moretti", "capo_squadra", "Lombardia"],
  ["capo2@esempio.it", "Chiara", "Fontana", "capo_squadra", "Lombardia"],
  ["capo3@esempio.it", "Davide", "Rinaldi", "capo_squadra", "Lazio"],
  ...[
    ["Giulia", "Bianchi", "Lombardia"], ["Matteo", "Colombo", "Lombardia"], ["Francesca", "Ricci", "Lombardia"],
    ["Alessandro", "Greco", "Lombardia"], ["Martina", "Bruno", "Lombardia"], ["Simone", "Costa", "Lombardia"],
    ["Valentina", "Giordano", "Lazio"], ["Federico", "Mancini", "Lazio"], ["Alice", "Lombardi", "Lazio"],
    ["Riccardo", "Barbieri", "Lazio"], ["Elisa", "Santoro", "Lazio"], ["Stefano", "Caruso", "Lazio"],
  ].map(([n, c, t], i) => [`agente${i + 1}@esempio.it`, n, c, "agente", t]),
];

/** Carica utenti e territori finti. Tutti gli utenti di prova hanno la password scelta dall'admin. */
export async function caricaDatiProva(db, password, adminId) {
  validaPassword(password);
  const territori = new Map();
  for (const nome of PROVA_TERRITORI) {
    const esistente = db.one(`SELECT id FROM territori WHERE nome = ?`, nome);
    territori.set(nome, esistente?.id ?? creaTerritorio(db, nome));
  }
  let creati = 0;
  for (const [email, nome, cognome, ruolo, territorio] of PROVA_UTENTI) {
    if (db.one(`SELECT 1 AS c FROM utenti WHERE email = ?`, email)) continue;
    const nuovo = await creaUtente(db, { email, nome, cognome, ruolo, password, territorio_id: territorio ? territori.get(territorio) : null });
    if (ruolo === "manager") db.run(`UPDATE territori SET manager_id = ? WHERE id = ?`, nuovo, territori.get(territorio));
    creati++;
  }
  registra(db, adminId, "dati_prova_caricati", "utenti");
  return { territori: territori.size, utenti: creati };
}
