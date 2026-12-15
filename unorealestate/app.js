// Gestionale UNO: una sola pagina, le viste cambiano senza ricaricare.
// I permessi veri li controlla il server (gestionale-db.js): qui decidiamo solo cosa mostrare.

const BASE = "/unorealestate";
const app = document.getElementById("app");

// ---------------------------------------------------------------------
// Utilità
// ---------------------------------------------------------------------
const esc = (v) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

async function api(percorso, dati) {
  const opzioni = dati === undefined
    ? { credentials: "same-origin" }
    : { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(dati) };
  let res;
  try {
    res = await fetch(`${BASE}/api${percorso}`, opzioni);
  } catch {
    throw new Error("Connessione assente. Controlla la rete e riprova.");
  }
  const corpo = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && stato.utente) { stato.utente = null; vai("/"); }
    throw new Error(corpo.errore || "Qualcosa è andato storto. Riprova tra poco.");
  }
  return corpo;
}

const FUSO = "Europe/Rome";
function saluto() {
  const h = Number(new Intl.DateTimeFormat("it-IT", { hour: "numeric", hourCycle: "h23", timeZone: FUSO }).format(new Date()));
  return h < 13 ? "Buongiorno" : h < 18 ? "Buon pomeriggio" : "Buonasera";
}
function dataLunga() {
  const s = new Intl.DateTimeFormat("it-IT", { weekday: "long", day: "numeric", month: "long", timeZone: FUSO }).format(new Date());
  return s.charAt(0).toUpperCase() + s.slice(1);
}
const iniziali = (u) => `${u.nome?.[0] ?? ""}${u.cognome?.[0] ?? ""}`.toUpperCase() || "?";

// ---------------------------------------------------------------------
// Icone (tratti di Lucide, licenza ISC)
// ---------------------------------------------------------------------
const ICONE = {
  home: '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  immobili: '<path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z"/><path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2"/><path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2"/><path d="M10 6h4"/><path d="M10 10h4"/><path d="M10 14h4"/><path d="M10 18h4"/>',
  pratiche: '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/><path d="m9 13 2 2 4-4"/>',
  clienti: '<circle cx="12" cy="8" r="5"/><path d="M20 21a8 8 0 0 0-16 0"/>',
  provvigioni: '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
  agenti: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  impostazioni: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
  esci: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
  freccia: '<path d="m9 18 6-6-6-6"/>',
  lavori: '<path d="m15 12-8.373 8.373a1 1 0 1 1-3-3L12 9"/><path d="m18 15 4-4"/><path d="m21.5 11.5-1.914-1.914A2 2 0 0 1 19 8.172V7l-2.26-1.13a2 2 0 0 0-.89-.21H13l.69.69a1 1 0 0 1 .3.7v1.09a1 1 0 0 1-.3.71L12 10"/>',
};
const icona = (nome, cls = "icona") => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONE[nome]}</svg>`;

// ---------------------------------------------------------------------
// Planimetria: il segno grafico del gestionale (un solo punto per schermata)
// ---------------------------------------------------------------------
const MURI = ["M300 20 H20 V280 H380 V20 H340", "M230 20 V95 M230 135 V160", "M20 160 H95 M135 160 H200 M240 160 H300 M340 160 H380", "M175 160 V280 M300 160 V280"];
const PORTE = ["M230 95 A40 40 0 0 1 270 135", "M95 160 A40 40 0 0 0 135 200", "M200 160 A40 40 0 0 1 240 200", "M300 160 A40 40 0 0 0 340 200", "M340 20 A40 40 0 0 1 300 60"];
const FINESTRE = ["M60 14 H150 M60 26 H150", "M14 195 V250 M26 195 V250", "M250 274 H285 M250 286 H285", "M374 60 V120 M386 60 V120"];
const STANZE = [[125, 92, "Soggiorno", "32 m²"], [305, 92, "Cucina", "14 m²"], [97, 232, "Camera", "16 m²"], [237, 232, "Bagno", "7 m²"], [340, 232, "Studio", "9 m²"]];

function planimetria({ animata = false, etichette = true, classe = "" } = {}) {
  let i = 0;
  const tratti = (lista, w, op) =>
    `<g opacity="${op}">${lista.map((d) => `<path class="tratto" d="${d}" pathLength="1" stroke-width="${w}" style="--i:${i++}"/>`).join("")}</g>`;
  const testi = etichette
    ? `<g fill="currentColor" stroke="none" text-anchor="middle">${STANZE.map(([x, y, n, mq]) =>
        `<g class="etichetta"><text x="${x}" y="${y}" font-size="11" font-weight="600">${n}</text><text x="${x}" y="${y + 15}" font-size="10" opacity=".6">${mq}</text></g>`).join("")}</g>`
    : "";
  return `<svg class="planimetria ${animata ? "animata" : ""} ${classe}" viewBox="0 0 400 300" fill="none" stroke="currentColor" stroke-linecap="square" aria-hidden="true">
    ${tratti(MURI, 4, 1)}${tratti(PORTE, 1.25, 0.55)}${tratti(FINESTRE, 1.25, 0.8)}${testi}</svg>`;
}

const logo = (chiaro) => `<span class="logo ${chiaro ? "chiaro" : ""}"><b>UNO</b>Real Estate</span>`;

// ---------------------------------------------------------------------
// Ruoli e menu (solo interfaccia)
// ---------------------------------------------------------------------
const RUOLO = { admin: "Admin", manager: "Manager di territorio", capo_squadra: "Capo squadra", agente: "Agente", backoffice: "Back office" };
const TUTTI = Object.keys(RUOLO);
const MENU = [
  { path: "/", nome: "Home", icona: "home", ruoli: TUTTI },
  { path: "/immobili", nome: "Immobili", icona: "immobili", ruoli: TUTTI, descr: "Schede, foto e scadenze degli incarichi" },
  { path: "/pratiche", nome: "Pratiche", icona: "pratiche", ruoli: TUTTI, descr: "La checklist di ogni vendita fino al rogito" },
  { path: "/clienti", nome: "Clienti", icona: "clienti", ruoli: TUTTI, descr: "Anagrafiche e verifiche antiriciclaggio" },
  { path: "/provvigioni", nome: "Provvigioni", icona: "provvigioni", ruoli: ["admin", "manager", "capo_squadra", "agente"], descr: "Quanto hai maturato e cosa è stato pagato" },
  { path: "/agenti", nome: "Agenti", icona: "agenti", ruoli: ["admin", "manager", "capo_squadra", "backoffice"], descr: "La rete: piani, team e territori" },
  { path: "/impostazioni", nome: "Impostazioni", icona: "impostazioni", ruoli: ["admin"], descr: "Piani e regole di calcolo delle provvigioni" },
];
const menuPer = (ruolo) => MENU.filter((v) => v.ruoli.includes(ruolo));

// ---------------------------------------------------------------------
// Stato e navigazione
// ---------------------------------------------------------------------
const stato = { utente: null, primoAccesso: false };

function percorsoCorrente() {
  const p = location.pathname.slice(BASE.length).replace(/\/+$/, "");
  return p || "/";
}

function vai(percorso) {
  history.pushState(null, "", BASE + (percorso === "/" ? "/" : percorso));
  disegna();
}

document.addEventListener("click", (e) => {
  const a = e.target.closest("a[data-nav]");
  if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault();
  vai(a.getAttribute("data-nav"));
});
window.addEventListener("popstate", () => disegna());

// ---------------------------------------------------------------------
// Viste
// ---------------------------------------------------------------------
function vistaAccesso({ titolo, sotto, moduloHtml }) {
  return `<main class="accesso">
    <section class="accesso-lato">
      ${logo(true)}
      <div class="accesso-disegno">${planimetria({ animata: true })}</div>
      <div><h2>Ogni casa, ogni pratica, ogni provvigione.</h2><p>Il gestionale degli agenti della rete UNO.</p></div>
    </section>
    <section class="accesso-modulo"><div>
      <h1>${titolo}</h1><p class="sotto">${sotto}</p>${moduloHtml}
    </div></section>
  </main>`;
}

function disegnaLogin() {
  app.innerHTML = vistaAccesso({
    titolo: "Accedi",
    sotto: "Con l'email e la password ricevute dall'amministrazione.",
    moduloHtml: `<form class="modulo" id="f" novalidate>
      <div class="campo"><label for="email">Email</label><input id="email" name="email" type="email" autocomplete="email" inputmode="email" required placeholder="nome@unorealestate.it"></div>
      <div class="campo"><label for="password">Password</label><input id="password" name="password" type="password" autocomplete="current-password" required></div>
      <div id="msg"></div>
      <button class="bottone grande" type="submit">Accedi</button>
    </form>`,
  });
  invia("#f", "Accesso in corso…", async (d) => {
    const r = await api("/accedi", { email: d.email, password: d.password });
    stato.utente = r.utente;
    vai("/");
  });
}

function disegnaPrimoAccesso() {
  app.innerHTML = vistaAccesso({
    titolo: "Primo accesso",
    sotto: "Crea l'account dell'amministratore. Serve una volta sola.",
    moduloHtml: `<form class="modulo" id="f" novalidate>
      <div class="campo"><label for="codice">Codice di attivazione</label><input id="codice" name="codice" type="password" required autocomplete="off">
        <span class="aiuto">Il codice che ti ha dato Claude, nel formato UNO-XXXX-XXXX.</span></div>
      <div class="campo"><label for="nome">Nome</label><input id="nome" name="nome" required autocomplete="given-name"></div>
      <div class="campo"><label for="cognome">Cognome</label><input id="cognome" name="cognome" required autocomplete="family-name"></div>
      <div class="campo"><label for="email">Email</label><input id="email" name="email" type="email" required autocomplete="email" inputmode="email"></div>
      <div class="campo"><label for="password">Password</label><input id="password" name="password" type="password" required minlength="8" autocomplete="new-password">
        <span class="aiuto">Almeno 8 caratteri.</span></div>
      <label class="spunta"><input type="checkbox" name="datiProva" checked><span>Carica dati di prova finti (territori, manager, capi squadra e agenti). Avranno la tua stessa password.</span></label>
      <div id="msg"></div>
      <button class="bottone grande" type="submit">Crea l'account e accedi</button>
    </form>`,
  });
  invia("#f", "Creazione in corso…", async (d) => {
    const r = await api("/primo-accesso", { ...d, datiProva: d.datiProva === "on" });
    stato.utente = r.utente;
    stato.primoAccesso = false;
    vai("/");
  });
}

function shell(contenuto) {
  const u = stato.utente;
  const voci = menuPer(u.ruolo);
  const attuale = percorsoCorrente();
  const link = (v) => `<a href="${BASE}${v.path === "/" ? "/" : v.path}" data-nav="${v.path}" ${attuale === v.path ? 'aria-current="page"' : ""}>${icona(v.icona)}${v.nome}</a>`;
  return `<div class="app">
    <aside class="laterale">
      ${logo(true)}
      <nav>${voci.map(link).join("")}</nav>
      <div class="utente-box">
        <span class="iniziali">${esc(iniziali(u))}</span>
        <div class="chi"><b>${esc(u.nome)} ${esc(u.cognome)}</b><span>${RUOLO[u.ruolo]}</span></div>
        <button type="button" data-esci aria-label="Esci">${icona("esci")}</button>
      </div>
    </aside>
    <div class="contenuto"><div class="contenuto-interno">${contenuto}</div></div>
    <nav class="menu-basso" aria-label="Menu"><ul>${voci.slice(0, 5).map((v) => `<li>${link(v)}</li>`).join("")}</ul></nav>
  </div>`;
}

function vistaHome() {
  const u = stato.utente;
  const sezioni = menuPer(u.ruolo).filter((v) => v.path !== "/");
  return `<section class="eroe">
      ${planimetria({ etichette: false, classe: "sfondo-pianta" })}
      <div class="eroe-alto">${logo(true)}
        <div class="utente"><span class="iniziali">${esc(iniziali(u))}</span><button type="button" data-esci aria-label="Esci">${icona("esci")}</button></div>
      </div>
      <div class="eroe-testo">
        <p class="data">${dataLunga()}</p>
        <h1>${saluto()},<br>${esc(u.nome)}</h1>
        <span class="ruolo">${RUOLO[u.ruolo]}</span>
      </div>
    </section>
    <section class="foglio">
      <h2>Le tue sezioni</h2>
      <ul class="lista">${sezioni.map((s) => `<li><a href="${BASE}${s.path}" data-nav="${s.path}">
        <span class="tondo">${icona(s.icona)}</span>
        <span class="testi"><b>${s.nome}</b><span>${s.descr}</span></span>
        <span class="stato">In arrivo</span>${icona("freccia", "icona freccia")}</a></li>`).join("")}</ul>
      <p class="nota">Questa è la bozza: le sezioni si attivano una alla volta. Qui arriverà il riepilogo di immobili, pratiche aperte e provvigioni.</p>
    </section>`;
}

function vistaInCostruzione(voce) {
  return `<div class="titolo-pagina"><h1>${voce.nome}</h1></div>
    <div class="vuoto"><span class="tondo">${icona("lavori")}</span><b>Sezione in costruzione</b><p>Arriva in uno dei prossimi passi della bozza.</p></div>`;
}

// ---------------------------------------------------------------------
// Moduli: invio con stato di attesa e messaggio d'errore
// ---------------------------------------------------------------------
function invia(selettore, testoAttesa, azione) {
  const form = app.querySelector(selettore);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const bottone = form.querySelector('button[type="submit"]');
    const testo = bottone.textContent;
    const msg = form.querySelector("#msg");
    msg.innerHTML = "";
    bottone.disabled = true;
    bottone.textContent = testoAttesa;
    try {
      await azione(Object.fromEntries(new FormData(form)));
    } catch (err) {
      msg.innerHTML = `<p class="avviso errore" role="alert">${esc(err.message)}</p>`;
      bottone.disabled = false;
      bottone.textContent = testo;
    }
  });
}

async function esciDalGestionale() {
  await api("/esci", {}).catch(() => {});
  stato.utente = null;
  vai("/");
}
app.addEventListener("click", (e) => {
  if (e.target.closest("[data-esci]")) esciDalGestionale();
});

// ---------------------------------------------------------------------
// Disegno della vista giusta
// ---------------------------------------------------------------------
function disegna() {
  window.scrollTo(0, 0);
  if (!stato.utente) {
    if (percorsoCorrente() !== "/") history.replaceState(null, "", `${BASE}/`);
    document.title = "Accedi · UNO Gestionale";
    return stato.primoAccesso ? disegnaPrimoAccesso() : disegnaLogin();
  }
  const voce = menuPer(stato.utente.ruolo).find((v) => v.path === percorsoCorrente());
  if (!voce) return vai("/");
  document.title = voce.path === "/" ? "UNO Gestionale" : `${voce.nome} · UNO Gestionale`;
  app.innerHTML = shell(voce.path === "/" ? vistaHome() : vistaInCostruzione(voce));
}

async function avvia() {
  app.innerHTML = `<div class="caricamento">${logo(true)}</div>`;
  try {
    const s = await api("/sessione");
    stato.utente = s.utente;
    stato.primoAccesso = s.primoAccesso;
  } catch (err) {
    app.innerHTML = `<div class="caricamento"><p class="avviso errore" style="margin:24px">${esc(err.message)}</p></div>`;
    return;
  }
  disegna();
}

avvia();
