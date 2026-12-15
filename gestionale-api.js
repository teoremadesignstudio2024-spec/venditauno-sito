// Gestionale UNO su venditauno.it/unorealestate (il vecchio /gestionale porta lì)
// - Pagine: file statici in unorealestate/ (index.html, app.js, app.css), una sola pagina che cambia vista.
// - Dati: Durable Object GestionaleStore con SQLite (un unico archivio per tutta la rete).
// - Logica e permessi: gestionale-db.js (testato in tests/gestionale/).

import {
  ErroreGestionale, accedi, hashPassword, caricaDatiProva, creaPrimoAdmin, esci, inizializza,
  serveDiPrimoAccesso, soloAdmin, utenteDaToken, utentiVisibili,
} from "./gestionale-db.js";
import * as M from "./gestionale-moduli.js";

export const GEST_PATH = "/unorealestate";
const VECCHIO_PATH = "/gestionale";
const COOKIE = "uno_gest";

// Codice di attivazione del primo accesso: salvato solo come hash PBKDF2.
// Vale solo finché non esiste nessun utente. Per un codice nuovo chiedi a Claude un nuovo hash.
const ATTIVAZIONE_SALT = "a5fb2eb187a5a8740b9ec43ecf29c652";
const ATTIVAZIONE_HASH = "acf81a7d4fa338f27a48cff8bd526466821c48510e65435cf5d06e0569433254";

async function codiceAttivazioneValido(codice) {
  const pulito = String(codice || "").toUpperCase().replace(/[\s-]/g, "").replace(/^UNO/, "");
  return (await hashPassword(pulito, ATTIVAZIONE_SALT)) === ATTIVAZIONE_HASH;
}
const SESSIONE_SECONDI = 30 * 86400;

const INTESTAZIONI_SICUREZZA = {
  "X-Robots-Tag": "noindex, nofollow",
  "X-Frame-Options": "DENY",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "same-origin",
};

export function isGestionale(pathname) {
  return [GEST_PATH, VECCHIO_PATH].some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

function json(dati, stato = 200, extra = {}) {
  return new Response(JSON.stringify(dati), {
    status: stato,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...INTESTAZIONI_SICUREZZA, ...extra },
  });
}

function leggiCookie(request) {
  const m = (request.headers.get("Cookie") || "").match(new RegExp(`(?:^|;\\s*)${COOKIE}=([0-9a-f]{64})`));
  return m ? m[1] : null;
}

function cookieSessione(token) {
  return `${COOKIE}=${token}; Path=${GEST_PATH}; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSIONE_SECONDI}`;
}
const COOKIE_CANCELLATO = `${COOKIE}=; Path=${GEST_PATH}; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;

// ---------------------------------------------------------------------
// Worker: pagine e inoltro delle richieste dati all'archivio
// ---------------------------------------------------------------------
export async function handleGestionale(request, env, url) {
  if (url.pathname === VECCHIO_PATH || url.pathname.startsWith(`${VECCHIO_PATH}/`)) {
    return Response.redirect(`${url.origin}${GEST_PATH}/`, 301);
  }
  if (url.pathname === GEST_PATH) return Response.redirect(`${url.origin}${GEST_PATH}/${url.search}`, 301);

  if (url.pathname.startsWith(`${GEST_PATH}/api/`)) {
    if (request.method !== "GET") {
      // Protezione CSRF: le modifiche arrivano solo dalle pagine del gestionale, in JSON.
      const origin = request.headers.get("Origin");
      if (origin && origin !== url.origin) return json({ errore: "Richiesta non consentita." }, 403);
      if (!(request.headers.get("Content-Type") || "").includes("application/json")) {
        return json({ errore: "Richiesta non consentita." }, 415);
      }
    }
    if (!env.GESTIONALE) return json({ errore: "Archivio del gestionale non configurato." }, 500);
    const stub = env.GESTIONALE.get(env.GESTIONALE.idFromName("uno"));
    return stub.fetch(request);
  }

  // File (con estensione) così come sono; ogni altro indirizzo apre l'app (index.html).
  const ultimo = url.pathname.split("/").pop();
  const res = ultimo.includes(".")
    ? await env.ASSETS.fetch(request)
    : await env.ASSETS.fetch(new Request(`${url.origin}${GEST_PATH}/`, request));
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(INTESTAZIONI_SICUREZZA)) out.headers.set(k, v);
  out.headers.set("Cache-Control", "no-cache");
  return out;
}

// ---------------------------------------------------------------------
// Durable Object: l'archivio del gestionale
// ---------------------------------------------------------------------
export class GestionaleStore {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    const sql = ctx.storage.sql;
    this.db = {
      all: (q, ...p) => sql.exec(q, ...p).toArray(),
      one: (q, ...p) => sql.exec(q, ...p).toArray()[0] ?? null,
      // I BLOB vanno passati come ArrayBuffer.
      run: (q, ...p) => { sql.exec(q, ...p.map((v) => (v instanceof Uint8Array ? v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength) : v))); },
      script: (q) => { sql.exec(q); },
      // Tutto o niente: se un controllo fallisce a metà, non resta nessuna scrittura parziale.
      transazione: (fn) => ctx.storage.transactionSync(fn),
    };
    ctx.blockConcurrencyWhile(async () => inizializza(this.db));
  }

  async fetch(request) {
    try {
      return await this.instrada(request);
    } catch (e) {
      if (e instanceof ErroreGestionale) return json({ errore: e.message }, e.stato);
      // Niente dati personali nei log: solo il tipo di errore.
      console.error("gestionale: errore interno", e?.name);
      return json({ errore: "Qualcosa è andato storto. Riprova tra poco." }, 500);
    }
  }

  async instrada(request) {
    const url = new URL(request.url);
    const percorso = url.pathname.slice(`${GEST_PATH}/api`.length);
    const metodo = request.method;
    const db = this.db;
    const corpo = metodo === "POST" ? await request.json().catch(() => ({})) : {};
    const token = leggiCookie(request);
    const utente = await utenteDaToken(db, token);

    if (metodo === "GET" && percorso === "/sessione") {
      return json({ primoAccesso: serveDiPrimoAccesso(db), utente });
    }

    if (metodo === "POST" && percorso === "/primo-accesso") {
      if (!serveDiPrimoAccesso(db)) throw new ErroreGestionale("Il gestionale è già stato configurato.", 409);
      // Solo chi ha il codice di attivazione può creare il primo amministratore.
      if (!(await codiceAttivazioneValido(corpo.codice))) {
        throw new ErroreGestionale("Il codice di attivazione non è corretto.", 403);
      }
      const adminId = await creaPrimoAdmin(db, { email: corpo.email, nome: corpo.nome, cognome: corpo.cognome, password: corpo.password });
      let datiProva = null;
      if (corpo.datiProva) {
        datiProva = await caricaDatiProva(db, corpo.password, adminId);
        Object.assign(datiProva, db.transazione(() => M.caricaDatiProvaModuli(db, adminId)));
      }
      const sessione = await accedi(db, corpo.email, corpo.password);
      return json({ utente: sessione.utente, datiProva }, 200, { "Set-Cookie": cookieSessione(sessione.token) });
    }

    if (metodo === "POST" && percorso === "/accedi") {
      const sessione = await accedi(db, corpo.email, corpo.password);
      return json({ utente: sessione.utente }, 200, { "Set-Cookie": cookieSessione(sessione.token) });
    }

    if (metodo === "POST" && percorso === "/esci") {
      await esci(db, token);
      return json({ ok: true }, 200, { "Set-Cookie": COOKIE_CANCELLATO });
    }

    // Da qui in poi serve essere collegati.
    if (!utente) return json({ errore: "Sessione scaduta. Accedi di nuovo." }, 401, { "Set-Cookie": COOKIE_CANCELLATO });

    const risposta = await instradaModuli(db, utente, metodo, percorso, corpo, url);
    if (risposta) return risposta;

    if (metodo === "POST" && percorso === "/dati-prova") {
      soloAdmin(utente);
      const esito = await caricaDatiProva(db, corpo.password, utente.id);
      return json({ ...esito, ...db.transazione(() => M.caricaDatiProvaModuli(db, utente.id)) });
    }

    return json({ errore: "Indirizzo non trovato." }, 404);
  }
}

// ---------------------------------------------------------------------
// Sezioni: agenti, impostazioni, immobili, clienti, pratiche, provvigioni, dashboard
// ---------------------------------------------------------------------
const ROTTE = [
  ["GET", "/opzioni", (db, u) => M.opzioni(db, u)],
  ["GET", "/dashboard", (db, u) => M.dashboard(db, u)],

  ["GET", "/agenti", (db, u) => ({ agenti: M.elencoAgenti(db, u) })],
  ["POST", "/agenti", async (db, u, c) => ({ id: await M.creaAgente(db, u, c) })],
  ["GET", "/agenti/:id", (db, u, c, [id]) => M.schedaAgente(db, u, id)],
  ["POST", "/agenti/:id", (db, u, c, [id]) => (M.aggiornaAgente(db, u, id, c), { id })],

  ["GET", "/utenti", (db, u) => ({ utenti: u.ruolo === "admin" ? M.elencoUtenti(db, u) : utentiVisibili(db, u) })],
  ["POST", "/utenti", async (db, u, c) => ({ id: await M.creaUtenteDaAdmin(db, u, c) })],
  ["POST", "/utenti/:id", async (db, u, c, [id]) => (await M.aggiornaUtente(db, u, id, c), { id })],
  ["GET", "/territori", (db) => ({ territori: M.elencoTerritori(db) })],
  ["POST", "/territori", (db, u, c) => ({ id: M.salvaTerritorio(db, u, null, c) })],
  ["POST", "/territori/:id", (db, u, c, [id]) => ({ id: M.salvaTerritorio(db, u, id, c) })],
  ["GET", "/piani", (db, u) => ({ piani: M.elencoPiani(db, u) })],
  ["POST", "/piani/:id", (db, u, c, [id]) => (M.aggiornaPiano(db, u, id, c), { id })],
  ["GET", "/regole", (db, u) => M.elencoRegole(db, u)],
  ["POST", "/regole", (db, u, c) => (M.nuoveRegole(db, u, c), { ok: true })],
  ["GET", "/checklist-modelli", (db) => ({ modelli: M.elencoModelli(db) })],
  ["POST", "/checklist-modelli/:id", (db, u, c, [id]) => (M.aggiornaModello(db, u, id, c), { id })],

  ["GET", "/immobili", (db, u, c, p, q) => ({ immobili: M.elencoImmobili(db, u, q) })],
  ["POST", "/immobili", (db, u, c) => ({ id: M.salvaImmobile(db, u, null, c) })],
  ["GET", "/immobili/:id", (db, u, c, [id]) => M.schedaImmobile(db, u, id)],
  ["POST", "/immobili/:id", (db, u, c, [id]) => ({ id: M.salvaImmobile(db, u, id, c) })],
  ["POST", "/immobili/:id/foto", (db, u, c, [id]) => ({ id: M.aggiungiFotoImmobile(db, u, id, c) })],
  ["POST", "/immobili/:id/foto/:fid/elimina", (db, u, c, [id, fid]) => (M.eliminaFotoImmobile(db, u, id, fid), { ok: true })],

  ["GET", "/clienti", (db, u, c, p, q) => ({ clienti: M.elencoClienti(db, u, q) })],
  ["POST", "/clienti", (db, u, c) => ({ id: M.salvaCliente(db, u, null, c) })],
  ["GET", "/clienti/:id", (db, u, c, [id]) => M.schedaCliente(db, u, id)],
  ["POST", "/clienti/:id", (db, u, c, [id]) => ({ id: M.salvaCliente(db, u, id, c) })],
  ["POST", "/clienti/:id/documento", (db, u, c, [id]) => ({ id: M.caricaDocumentoCliente(db, u, id, c) })],

  ["GET", "/pratiche", (db, u, c, p, q) => ({ pratiche: M.elencoPratiche(db, u, q) })],
  ["POST", "/pratiche", (db, u, c) => ({ id: M.creaPratica(db, u, c) })],
  ["GET", "/pratiche/:id", (db, u, c, [id]) => M.schedaPratica(db, u, id)],
  ["POST", "/pratiche/:id", (db, u, c, [id]) => (M.aggiornaPratica(db, u, id, c), { id })],
  ["POST", "/pratiche/:id/voci/:vid", (db, u, c, [id, vid]) => (M.aggiornaVoce(db, u, id, vid, c), { ok: true })],
  ["POST", "/pratiche/:id/voci/:vid/allegato", (db, u, c, [id, vid]) => ({ id: M.allegaAVoce(db, u, id, vid, c) })],
  ["POST", "/pratiche/:id/chiudi", (db, u, c, [id]) => (M.chiudiPratica(db, u, id), { ok: true })],
  ["POST", "/pratiche/:id/annulla", (db, u, c, [id]) => (M.annullaPratica(db, u, id), { ok: true })],

  ["GET", "/provvigioni", (db, u, c, p, q) => M.elencoProvvigioni(db, u, q)],
  ["POST", "/provvigioni", (db, u, c) => ({ id: M.registraProvvigione(db, u, c) })],
  ["GET", "/provvigioni/:id", (db, u, c, [id]) => M.schedaProvvigione(db, u, id)],
  ["POST", "/provvigioni/:id", (db, u, c, [id]) => (M.aggiornaImportiProvvigione(db, u, id, c), { id })],
  ["POST", "/provvigioni/:id/stato", (db, u, c, [id]) => (M.cambiaStatoProvvigione(db, u, id, c), { id })],
].map(([metodo, schema, fn]) => [metodo, new RegExp(`^${schema.replace(/:[a-z]+/g, "([0-9a-zA-Z-]{1,64})")}$`), fn]);

async function instradaModuli(db, utente, metodo, percorso, corpo, url) {
  const file = metodo === "GET" && percorso.match(/^\/file\/([0-9a-f-]{36})$/);
  if (file) {
    const f = M.leggiFile(db, utente, file[1]);
    const nomeSicuro = f.nome.replace(/[^\w.\- ]/g, "_");
    return new Response(f.bytes, {
      headers: {
        "Content-Type": f.tipo,
        "Content-Disposition": `inline; filename="${nomeSicuro}"`,
        "Cache-Control": "private, max-age=3600",
        "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'",
        ...INTESTAZIONI_SICUREZZA,
      },
    });
  }
  const query = Object.fromEntries([...url.searchParams].map(([k, v]) => [k, v.slice(0, 100)]));
  for (const [m, re, fn] of ROTTE) {
    if (m !== metodo) continue;
    const r = percorso.match(re);
    if (!r) continue;
    const esegui = () => fn(db, utente, corpo, r.slice(1), query);
    return json(fn.constructor.name === "AsyncFunction" ? await esegui() : db.transazione(esegui));
  }
  return null;
}
