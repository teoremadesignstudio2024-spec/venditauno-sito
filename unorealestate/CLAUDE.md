# Gestionale UNO Real Estate — bozza (MVP)

Gestionale per la rete UNO Real Estate (agenti indipendenti a partita IVA). Interfaccia in **italiano**, usata soprattutto **da telefono**. Indirizzo: **venditauno.it/unorealestate** (il vecchio /gestionale porta lì).

## Tecnologia: solo Cloudflare, dentro il worker del sito

Niente Supabase, niente Vercel, niente Next.js: decisione dell'utente (15/12/2026). Tutto gira nel worker `venditauno-sito`, come la dashboard vendite.

- `unorealestate/` (servita come file statici): `index.html`, `app.css`, `app.js`. Una sola pagina, le viste cambiano senza ricaricare. JavaScript semplice, nessuna build.
- `../gestionale-api.js`: instradamento nel worker (`/unorealestate/api/*` → archivio; altri indirizzi → `index.html`) e Durable Object `GestionaleStore`.
- `../gestionale-db.js`: schema SQLite (migrazioni), accesso, sessioni, utenti, dati di prova di base. Tutte le funzioni ricevono `db` = `{ all, one, run, script, transazione }`.
- `../gestionale-moduli.js`: le sezioni (agenti, impostazioni, immobili, file, clienti/AML, pratiche, provvigioni, dashboard) con i filtri per ruolo (`filtroAgente`, `filtroClienti`, `vedeDocumentiCliente`) e i dati di prova delle sezioni.
- `../gestionale-provvigioni.js`: calcolo puro della provvigione (nessun database).
- Le rotte API sono la tabella `ROTTE` in fondo a `gestionale-api.js`; ogni chiamata sincrona gira in una transazione (`transactionSync`): se un controllo fallisce non resta nulla a metà.
- File (foto, documenti, allegati): JSON base64 fino a 8 MB, salvati a pezzi da 1 MB in `file_parti`; si leggono da `GET /unorealestate/api/file/:id` con controllo dei permessi. Le foto vengono ridotte a 1800 px nel browser prima dell'invio.
- Archivio: Durable Object `GestionaleStore` con SQLite (binding `GESTIONALE`, migrazione `v6` in `../wrangler.toml`), un'unica istanza `idFromName("uno")`.
- Test: `node --test 'tests/gestionale/*.test.mjs'` (Node 22, `node:sqlite`, nessuna dipendenza).
- Prova locale: `npx wrangler dev` dalla cartella del sito, poi http://127.0.0.1:8787/unorealestate/

## Regole

1. **Permessi sul server.** Ogni lettura passa da un filtro per ruolo (`filtroUtenti` in `gestionale-db.js`, `filtroAgente`/`filtroClienti` in `gestionale-moduli.js`). `app.js` decide solo cosa mostrare. Ogni nuova tabella: filtro + test per ogni ruolo.
2. **Niente dati personali nei log** né nel `registro_attivita` (solo id e nomi di azione). Errori all'utente generici.
3. Password: PBKDF2 100.000 iterazioni (massimo dei Workers). Sessioni: token casuale nel cookie `uno_gest` (Path=/unorealestate, HttpOnly, Secure, SameSite=Lax), nel database solo il suo SHA-256. 5 tentativi sbagliati = blocco 15 minuti.
4. Modifiche solo via POST JSON con Origin uguale al sito (protezione CSRF in `handleGestionale`).
5. **Primo accesso**: se non ci sono utenti, il gestionale chiede di creare l'admin con un codice di attivazione monouso (solo hash in `gestionale-api.js`, `ATTIVAZIONE_HASH`).
6. **Regole di calcolo configurabili** dall'admin (piani, percentuali, soglie) in tabelle, mai nel codice; ogni calcolo salva una fotografia immutabile. **Importi in centesimi interi**; il centesimo di resto va alla società.
7. Test automatici per tutto il calcolo provvigioni.
8. Date nel fuso `Europe/Rome`.
9. Nuovi file del server: aggiungerli a `.assetsignore` (i file `/gestionale-*` sono già bloccati anche in `worker.js`).
10. Fuori dalla bozza: Stripe, GoHighLevel, feed portali, WhatsApp, Google Calendar. Prevista la tabella `riferimenti_esterni`.
11. Nuove migrazioni: aggiungere un elemento in fondo a `MIGRAZIONI` in `gestionale-db.js`, mai modificare quelle già pubblicate.
12. Non aggiungere `[vars]` a `wrangler.toml`: al deploy cancellerebbe le variabili impostate nel pannello Cloudflare.

## Ruoli

admin (tutto) · manager (il suo territorio) · capo_squadra (sé e il suo team) · agente (solo il suo) · backoffice (tutte le pratiche e l'antiriciclaggio, non i dati economici della società).

## Ipotesi approvate ("vai con le tue ipotesi")

- Team del capo squadra = agenti che ha reclutato.
- La regola team (24 mesi) vale anche sui lead aziendali; i mesi si contano fino al rogito.
- L'agente vede solo la propria quota; il capo squadra la sua quota sulle vendite del team; manager e admin tutto; il back office nessun dato economico.
- Il piano usato per il calcolo è quello valido alla data del rogito (`storico_piani_agente`); le regole sono versionate per data (`regole_provvigioni.valida_dal`).
- Documenti privati del cliente (CF, documento, titolari): admin, back office, chi ha creato il cliente e l'agente delle sue pratiche. Gli altri vedono solo nome, contatti ed esito della verifica.
- Chiusura pratica bloccata se: una voce obbligatoria non è "fatto", manca venditore o acquirente, l'AML di una parte è incompleto (documento caricato e non scaduto, CF, profilo di rischio, data verifica, titolare effettivo per le società) o manca la data del rogito.
- Solo l'admin registra e ricalcola le provvigioni e ne cambia lo stato (da incassare → incassata → agente pagato).
- Se il capo squadra non è attivo alla data del rogito, la sua quota torna alla società.

## Design

Montserrat. Notte `#0a1638` (navigazione, intestazioni), Blu UNO `#2f6bff` (azioni), Ottone `#c8a24a` (solo dettagli di pregio), sfondo `#f1f3f8`. Segno distintivo: la planimetria a linee, in un solo punto per schermata (login, intestazione della Home). Telefono: barra fluttuante in basso (max 5 voci), campi alti 48px con testo 16px.

## Stato dei moduli

- [x] 0. Base: accesso, primo accesso, ruoli, territori, layout, dati di prova, test
- [x] 1. Agenti e team (+ piani, regole, checklist, territori, utenti in Impostazioni)
- [x] 2. Immobili (con foto)
- [x] 3. Clienti e antiriciclaggio
- [x] 4. Pratiche (checklist, allegati, blocco chiusura)
- [x] 5. Provvigioni (calcolo, fotografie, storico, stati)
- [x] 6. Dashboard per ruolo (Home)

Test: `accesso.test.mjs` (10), `provvigioni.test.mjs` (14), `moduli.test.mjs` (13, permessi per ruolo e flussi).
