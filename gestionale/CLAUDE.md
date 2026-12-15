# Gestionale UNO Real Estate — bozza (MVP)

Gestionale web per la rete UNO Real Estate: agenti immobiliari indipendenti (partita IVA, senza uffici). Interfaccia e testi in **italiano**. Usato soprattutto **da telefono**.

Questo progetto vive nella cartella `gestionale/` del repository del sito, ma è indipendente: il suo codice non è tra i file del sito (`gestionale` è in `../.assetsignore`).

**Indirizzo pubblico: venditauno.it/gestionale.** L'app gira su Vercel (root directory `gestionale`) con `basePath: "/gestionale"`; il worker del sito (`../worker.js` → `../gestionale-proxy.js`) inoltra `/gestionale/*` all'indirizzo Vercel scritto nella variabile Cloudflare `GESTIONALE_ORIGIN`. Senza quella variabile `/gestionale` mostra "Gestionale in preparazione". I link interni vanno scritti senza `/gestionale` (lo aggiunge Next); le Server Actions accettano l'origine venditauno.it grazie a `experimental.serverActions.allowedOrigins`. Non aggiungere `[vars]` a `../wrangler.toml`: al deploy cancellerebbe le variabili impostate nel pannello Cloudflare.

@AGENTS.md

## Tecnologia

- Next.js 16 (App Router) + TypeScript + Tailwind 4. In Next 16 il middleware si chiama `proxy.ts`; `cookies()`, `params`, `searchParams` sono asincroni. Prima di usare un'API di Next leggi `node_modules/next/dist/docs/`.
- `cacheComponents` è **spento di proposito**: ogni pagina dipende dall'utente e dalla RLS, quindi niente cache dei dati lato server.
- Componenti in stile shadcn/ui in `components/ui` (scritti a mano: la CLI di shadcn non raggiunge il suo registro da questo ambiente; si può usare normalmente in locale).
- Supabase: Postgres, Auth (email + password), Storage. Client in `lib/supabase/` (`server.ts`, `client.ts`, `proxy.ts`).
- Test: Vitest. I test del database girano su un Postgres locale con una piccola imitazione di Supabase (`supabase/tests/supabase-stub.sql`).

## Regole (non negoziabili)

1. **RLS su TUTTE le tabelle.** Ogni nuova tabella nasce con `enable row level security` e le sue policy nella stessa migrazione, e con test in `supabase/tests/*.rls.test.ts` per ogni ruolo.
2. **L'app usa solo la sessione dell'utente** (chiave anon). La service role key serve solo a `scripts/seed.ts`, mai nell'app.
3. **Permessi nel database, non nell'interfaccia.** `lib/permessi.ts` decide solo cosa mostrare nel menu. Le Server Actions rileggono l'utente (`utenteCorrente()`), non si fidano del client.
4. **Niente dati personali nei log**: niente nomi, email, codici fiscali, documenti in `console.*`, errori o `registro_attivita` (solo id e nomi di azione). I messaggi di errore all'utente sono generici.
5. **Regole di calcolo configurabili**: percentuali, piani e soglie stanno in tabelle modificabili dall'admin, mai scritte nel codice. Ogni calcolo salva una fotografia immutabile di piano e percentuali usate.
6. **Importi in centesimi interi** (`bigint`), mai float. Il centesimo di resto va alla società.
7. **Test automatici** per tutto il calcolo provvigioni (`lib/provvigioni/*.test.ts`) e per la RLS.
8. Date e saluti nel fuso `Europe/Rome` (`lib/data-ora.ts`): Vercel gira in UTC.
9. Si lavora **un modulo alla volta** e ci si ferma a fine modulo per la prova dell'utente.
10. Fuori dalla bozza (NON svilupparli): Stripe, GoHighLevel, feed Immobiliare.it/Idealista, WhatsApp, Google Calendar. Il database li prevede: `riferimenti_esterni`, `piani.stripe_price_id`.

## Ruoli

| Ruolo | Vede |
|---|---|
| `admin` (soci) | tutto, modifica tutto |
| `manager` | il suo territorio (`profili.territorio_id`, `territori.manager_id`) |
| `capo_squadra` | sé e gli agenti del suo team |
| `agente` | solo i suoi immobili, pratiche, provvigioni |
| `backoffice` | tutte le pratiche e l'antiriciclaggio, **non** i dati economici della società |

Il ruolo si assegna in `auth.users.raw_app_meta_data.ruolo` (scrivibile solo lato server); il trigger `app.crea_profilo_da_auth` crea il profilo. Funzioni di permesso nello schema `app` (non esposto): `app.ruolo()`, `app.e_admin()`, `app.e_backoffice()`, `app.territorio_gestito()`.

## Ipotesi decise con l'utente (15/12/2026: "vai con le tue ipotesi")

- Il team di un capo squadra = gli agenti che ha reclutato (`reclutato_da`).
- La regola team (24 mesi) vale anche sui lead aziendali.
- I 24 mesi si contano fino alla **data del rogito**.
- L'agente vede solo la propria quota, non quella della società o del capo squadra.
- Se il capo squadra non è attivo alla data del rogito, la sua quota torna alla società.

## Design

- Font Montserrat (`next/font`). Colori in `app/globals.css`: Notte `#0a1638` (navigazione, intestazioni), Blu UNO `#2f6bff` (azioni), Ottone `#c8a24a` (solo dettagli di pregio, es. esclusiva), sfondo `#f1f3f8`.
- Segno distintivo: la planimetria a linee (`components/planimetria.tsx`). Usarla in **un solo punto per schermata** (login, intestazione della Home); il resto resta sobrio.
- Telefono prima di tutto: barra fluttuante in basso (max 5 voci), campi alti 48px, `text-base` negli input (iOS non zooma). Su schermo grande barra laterale.
- Testi: frasi brevi, verbi semplici, maiuscola solo a inizio frase. Gli errori dicono cosa fare.

## Struttura

```
app/login/            accesso (Server Action accedi/esci)
app/(app)/            area riservata: layout con AppShell + una cartella per modulo
components/ui/        componenti base (button, input, label, card, badge)
components/layout/    AppShell, navigazione, intestazione, icone
lib/auth.ts           utenteCorrente(): sessione verificata + profilo
lib/permessi.ts       ruoli e voci di menu (solo interfaccia)
lib/supabase/         client server/browser/proxy
proxy.ts              rinnovo sessione e redirect al login
supabase/migrations/  schema, RLS, trigger (SQL, in ordine di nome)
supabase/tests/       test del database e della RLS
scripts/seed.ts       dati di prova finti
docs/screenshot/      screenshot per le revisioni del design
```

## Comandi

```bash
npm run dev          # sviluppo su http://localhost:3000/gestionale
npm test             # tutti i test (serve Postgres locale, vedi sotto)
npm run typecheck
npm run lint
npm run build
npm run seed         # dati di prova sul progetto Supabase di sviluppo
```

I test del database usano `TEST_DATABASE_URL` (default `postgres://postgres:postgres@localhost:5432`): ogni file crea e ricrea il proprio database.

## Collegare Supabase

1. Crea un progetto su supabase.com (piano gratuito, regione UE).
2. Copia `.env.example` in `.env.local` e inserisci URL, anon key e service role key (Project Settings → API).
3. Applica le migrazioni di `supabase/migrations/` in ordine: dallo SQL Editor (incollandole una per una) oppure con `npx supabase db push --db-url "<connection string del database>"`.
4. In Authentication → Providers lascia attivo solo Email; disattiva le registrazioni libere (gli utenti li crea l'admin).
5. In Authentication → URL Configuration imposta Site URL `https://venditauno.it/gestionale`.
6. `npm run seed`, poi `npm run dev` e apri http://localhost:3000/gestionale con `admin@esempio.it` e la password di prova.

## Pubblicare su venditauno.it/gestionale

1. Vercel: importa il repository, Root Directory `gestionale`, framework Next.js; variabili `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_ANON_KEY` (la service role NON va su Vercel).
2. Cloudflare: nel worker `venditauno-sito` → Settings → Variables aggiungi `GESTIONALE_ORIGIN` = indirizzo Vercel di produzione (es. `https://uno-gestionale.vercel.app`, senza barra finale).
3. Il codice del worker va su `main` del repository perché Cloudflare lo pubblichi.

## Stato dei moduli

- [x] 0. Base: progetto, login, ruoli, layout, RLS di base, test
- [ ] 1. Agenti e team (+ piani e regole configurabili)
- [ ] 2. Immobili
- [ ] 3. Clienti e antiriciclaggio
- [ ] 4. Pratiche (checklist, blocco chiusura)
- [ ] 5. Provvigioni (calcolo, test, storico)
- [ ] 6. Dashboard
