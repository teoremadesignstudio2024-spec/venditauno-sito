// Gestionale UNO su venditauno.it/unorealestate (il vecchio /gestionale porta lì)
// - Pagine: file statici in unorealestate/ (index.html, app.js, app.css), una sola pagina che cambia vista.
// - Dati: Durable Object GestionaleStore con SQLite (un unico archivio per tutta la rete).
// - Logica e permessi: gestionale-db.js (testato in tests/gestionale/).

import {
  ErroreGestionale, accedi, hashPassword, caricaDatiProva, creaPrimoAdmin, esci, inizializza,
  serveDiPrimoAccesso, soloAdmin, utenteDaToken, utentiVisibili,
} from "./gestionale-db.js";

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
      run: (q, ...p) => { sql.exec(q, ...p); },
      script: (q) => { sql.exec(q); },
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
      if (corpo.datiProva) datiProva = await caricaDatiProva(db, corpo.password, adminId);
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

    if (metodo === "GET" && percorso === "/utenti") {
      return json({ utenti: utentiVisibili(db, utente) });
    }

    if (metodo === "POST" && percorso === "/dati-prova") {
      soloAdmin(utente);
      return json(await caricaDatiProva(db, corpo.password, utente.id));
    }

    return json({ errore: "Indirizzo non trovato." }, 404);
  }
}
