# Gestionale UNO Real Estate — bozza (MVP)

Gestionale per la rete UNO Real Estate (agenti indipendenti a partita IVA). Interfaccia in **italiano**, usata soprattutto **da telefono**. Indirizzo: **venditauno.it/unorealestate** (il vecchio /gestionale porta lì).

## Tecnologia: solo Cloudflare, dentro il worker del sito

Niente Supabase, niente Vercel, niente Next.js: decisione dell'utente (15/12/2026). Tutto gira nel worker `venditauno-sito`, come la dashboard vendite.

- `unorealestate/` (servita come file statici): `index.html`, `app.css`, `app.js`. Una sola pagina, le viste cambiano senza ricaricare. JavaScript semplice, nessuna build.
- `../gestionale-api.js`: instradamento nel worker (`/unorealestate/api/*` → archivio; altri indirizzi → `index.html`) e Durable Object `GestionaleStore`.
- `../gestionale-db.js`: schema SQLite, accesso, permessi, dati di prova. Tutte le funzioni ricevono `db` = `{ all, one, run, script }`.
- Archivio: Durable Object `GestionaleStore` con SQLite (binding `GESTIONALE`, migrazione `v6` in `../wrangler.toml`), un'unica istanza `idFromName("uno")`.
- Test: `node --test 'tests/gestionale/*.test.mjs'` (Node 22, `node:sqlite`, nessuna dipendenza).
- Prova locale: `npx wrangler dev` dalla cartella del sito, poi http://127.0.0.1:8787/unorealestate/

## Regole

1. **Permessi sul server.** Ogni lettura passa da un filtro per ruolo in `gestionale-db.js` (es. `filtroUtenti`). `app.js` decide solo cosa mostrare. Ogni nuova tabella: filtro + test per ogni ruolo.
2. **Niente dati personali nei log** né nel `registro_attivita` (solo id e nomi di azione). Errori all'utente generici.
3. Password: PBKDF2 100.000 iterazioni (massimo dei Workers). Sessioni: token casuale nel cookie `uno_gest` (Path=/unorealestate, HttpOnly, Secure, SameSite=Lax), nel database solo il suo SHA-256. 5 tentativi sbagliati = blocco 15 minuti.
4. Modifiche solo via POST JSON con Origin uguale al sito (protezione CSRF in `handleGestionale`).
5. **Primo accesso**: se non ci sono utenti, il gestionale chiede di creare l'admin con un codice di attivazione monouso (solo hash in `gestionale-api.js`, `ATTIVAZIONE_HASH`).
6. **Regole di calcolo configurabili** dall'admin (piani, percentuali, soglie) in tabelle, mai nel codice; ogni calcolo salva una fotografia immutabile. **Importi in centesimi interi**; il centesimo di resto va alla società.
7. Test automatici per tutto il calcolo provvigioni.
8. Date nel fuso `Europe/Rome`.
9. Un modulo alla volta, fermarsi a fine modulo per la prova dell'utente.
10. Fuori dalla bozza: Stripe, GoHighLevel, feed portali, WhatsApp, Google Calendar. Prevista la tabella `riferimenti_esterni`.
11. Nuove migrazioni: aggiungere un elemento in fondo a `MIGRAZIONI` in `gestionale-db.js`, mai modificare quelle già pubblicate.
12. Non aggiungere `[vars]` a `wrangler.toml`: al deploy cancellerebbe le variabili impostate nel pannello Cloudflare.

## Ruoli

admin (tutto) · manager (il suo territorio) · capo_squadra (sé e il suo team) · agente (solo il suo) · backoffice (tutte le pratiche e l'antiriciclaggio, non i dati economici della società).

## Ipotesi approvate ("vai con le tue ipotesi")

- Team del capo squadra = agenti che ha reclutato.
- La regola team (24 mesi) vale anche sui lead aziendali; i mesi si contano fino al rogito.
- L'agente vede solo la propria quota.
- Se il capo squadra non è attivo alla data del rogito, la sua quota torna alla società.

## Design

Montserrat. Notte `#0a1638` (navigazione, intestazioni), Blu UNO `#2f6bff` (azioni), Ottone `#c8a24a` (solo dettagli di pregio), sfondo `#f1f3f8`. Segno distintivo: la planimetria a linee, in un solo punto per schermata (login, intestazione della Home). Telefono: barra fluttuante in basso (max 5 voci), campi alti 48px con testo 16px.

## Stato dei moduli

- [x] 0. Base: accesso, primo accesso, ruoli, territori, layout, dati di prova, test
- [ ] 1. Agenti e team (+ piani e regole configurabili)
- [ ] 2. Immobili
- [ ] 3. Clienti e antiriciclaggio
- [ ] 4. Pratiche (checklist, blocco chiusura)
- [ ] 5. Provvigioni (calcolo, test, storico)
- [ ] 6. Dashboard
