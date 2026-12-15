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

Object.assign(ICONE, {
  piu: '<path d="M5 12h14"/><path d="M12 5v14"/>',
  indietro: '<path d="m15 18-6-6 6-6"/>',
  foto: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>',
  file: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/>',
  spunta: '<path d="M20 6 9 17l-5-5"/>',
  matita: '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/>',
  cerca: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  lucchetto: '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  scudo: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>',
  calendario: '<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>',
});

// ---------------------------------------------------------------------
// Formati ed etichette
// ---------------------------------------------------------------------
const fmtEuro = new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const fmtEuroCent = new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR", minimumFractionDigits: 2 });
const euro = (c) => (c == null ? "—" : (c % 100 ? fmtEuroCent : fmtEuro).format(c / 100));
const inEuro = (c) => (c == null ? "" : String(c / 100));
const cent = (v) => (v === "" || v == null ? null : Math.round(Number(String(v).replace(",", ".")) * 100));
const fmtData = (d) => (d ? new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${d.slice(0, 10)}T12:00:00Z`)) : "—");
const oggiIso = () => new Intl.DateTimeFormat("en-CA", { timeZone: FUSO }).format(new Date());
const nomeUtente = (u) => `${u.nome} ${u.cognome}`;

const ST = {
  immobile: { in_acquisizione: ["In acquisizione", "grigio"], attivo: ["Attivo", "blu"], in_trattativa: ["In trattativa", "ambra"], venduto: ["Venduto", "verde"], ritirato: ["Ritirato", "grigio"] },
  pratica: { aperta: ["Aperta", "blu"], chiusa: ["Chiusa", "verde"], annullata: ["Annullata", "grigio"] },
  provvigione: { da_incassare: ["Da incassare", "ambra"], incassata: ["Incassata", "blu"], agente_pagato: ["Agente pagato", "verde"] },
  voce: { da_fare: ["Da fare", "grigio"], in_corso: ["In corso", "ambra"], fatto: ["Fatto", "verde"] },
  rischio: { basso: ["Rischio basso", "verde"], medio: ["Rischio medio", "ambra"], alto: ["Rischio alto", "rosso"] },
  agente: { attivo: ["Attivo", "verde"], sospeso: ["Sospeso", "ambra"], uscito: ["Uscito", "grigio"] },
};
const badge = (gruppo, chiave) => {
  const [t, c] = ST[gruppo][chiave] ?? [chiave, "grigio"];
  return `<span class="badge ${c}">${esc(t)}</span>`;
};
const ORIGINE = { agente: "Acquisito dall'agente", lead_aziendale: "Lead aziendale" };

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
  { path: "/impostazioni", nome: "Impostazioni", icona: "impostazioni", ruoli: ["admin"], descr: "Piani, regole di calcolo, checklist e utenti" },
];
const menuPer = (ruolo) => MENU.filter((v) => v.ruoli.includes(ruolo));

// ---------------------------------------------------------------------
// Stato e navigazione
// ---------------------------------------------------------------------
const stato = { utente: null, primoAccesso: false, opzioni: null };
const ruolo = () => stato.utente?.ruolo;
const eAdmin = () => ruolo() === "admin";

function percorsoCorrente() {
  const p = location.pathname.slice(BASE.length).replace(/\/+$/, "");
  return p || "/";
}
const parametro = (k) => new URLSearchParams(location.search).get(k) ?? "";

function vai(percorso, { sostituisci = false } = {}) {
  const url = BASE + (percorso === "/" ? "/" : percorso);
  if (sostituisci) history.replaceState(null, "", url);
  else history.pushState(null, "", url);
  disegna();
}

document.addEventListener("click", (e) => {
  const a = e.target.closest("a[data-nav]");
  if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault();
  vai(a.getAttribute("data-nav"));
});
window.addEventListener("popstate", () => disegna());

async function opzioni() {
  if (!stato.opzioni) stato.opzioni = await api("/opzioni");
  return stato.opzioni;
}

let timerAvviso;
function avvisa(testo) {
  let el = document.getElementById("toast");
  if (!el) {
    el = document.createElement("div");
    el.id = "toast";
    el.setAttribute("role", "status");
    document.body.append(el);
  }
  el.textContent = testo;
  el.classList.add("visibile");
  clearTimeout(timerAvviso);
  timerAvviso = setTimeout(() => el.classList.remove("visibile"), 2600);
}

// ---------------------------------------------------------------------
// Pezzi di interfaccia
// ---------------------------------------------------------------------
function campo(nome, etichetta, o = {}) {
  const v = o.valore ?? "";
  const id = `c-${nome}-${Math.random().toString(36).slice(2, 7)}`;
  const req = o.richiesto ? "required" : "";
  let input;
  if (o.opzioni) {
    const vuota = o.vuota !== undefined ? `<option value="">${esc(o.vuota)}</option>` : "";
    input = `<select id="${id}" name="${nome}" ${req}>${vuota}${o.opzioni.map(([val, t]) =>
      `<option value="${esc(val)}" ${String(val) === String(v) ? "selected" : ""}>${esc(t)}</option>`).join("")}</select>`;
  } else if (o.tipo === "textarea") {
    input = `<textarea id="${id}" name="${nome}" rows="${o.righe ?? 4}" ${req}>${esc(v)}</textarea>`;
  } else if (o.tipo === "euro") {
    input = `<div class="con-unita"><input id="${id}" name="${nome}" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(v)}" ${req}><span>€</span></div>`;
  } else if (o.tipo === "percentuale") {
    input = `<div class="con-unita"><input id="${id}" name="${nome}" type="number" min="0" max="100" step="0.01" inputmode="decimal" value="${esc(v)}" ${req}><span>%</span></div>`;
  } else {
    const extra = o.tipo === "number" ? 'inputmode="numeric" min="0"' : "";
    input = `<input id="${id}" name="${nome}" type="${o.tipo ?? "text"}" value="${esc(v)}" ${extra} ${req} ${o.attr ?? ""}>`;
  }
  return `<div class="campo ${o.largo ? "largo" : ""}"><label for="${id}">${esc(etichetta)}</label>${input}${o.aiuto ? `<span class="aiuto">${esc(o.aiuto)}</span>` : ""}</div>`;
}
const spunta = (nome, testo, attivo) => `<label class="spunta largo"><input type="checkbox" name="${nome}" ${attivo ? "checked" : ""}><span>${esc(testo)}</span></label>`;

function intestazione(titolo, { sotto = "", indietro = "", azione = "" } = {}) {
  return `<header class="titolo-pagina">
    ${indietro ? `<a class="indietro" href="${BASE}${indietro}" data-nav="${indietro}">${icona("indietro")}Indietro</a>` : ""}
    <div class="titolo-riga"><div><h1>${esc(titolo)}</h1>${sotto ? `<p>${sotto}</p>` : ""}</div>${azione}</div>
  </header>`;
}
const bottoneNuovo = (path, testo) => `<a class="bottone" href="${BASE}${path}" data-nav="${path}">${icona("piu")}<span>${esc(testo)}</span></a>`;

function filtri(base, valori, attuale) {
  return `<nav class="filtri" aria-label="Filtra">${[["", "Tutti"], ...valori].map(([v, t]) =>
    `<a href="${BASE}${base}${v ? `?stato=${v}` : ""}" data-nav="${base}${v ? `?stato=${v}` : ""}" ${attuale === v ? 'aria-current="true"' : ""}>${esc(t)}</a>`).join("")}</nav>`;
}

const vuoto = (titolo, testo, azione = "") =>
  `<div class="vuoto"><span class="tondo">${icona("cerca")}</span><b>${esc(titolo)}</b><p>${esc(testo)}</p>${azione}</div>`;

function righe(lista) {
  return `<ul class="schede">${lista.map((r) => `<li><a href="${BASE}${r.path}" data-nav="${r.path}">
    ${r.media ?? ""}
    <span class="testi"><b>${r.titolo}</b><span>${r.sotto ?? ""}</span></span>
    <span class="destra">${r.destra ?? ""}</span>${icona("freccia", "icona freccia")}</a></li>`).join("")}</ul>`;
}

const dati = (coppie) => `<dl class="dati">${coppie.filter(Boolean).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v ?? "—"}</dd></div>`).join("")}</dl>`;
const blocco = (titolo, corpo, azione = "") => `<section class="blocco"><div class="blocco-testa"><h2>${esc(titolo)}</h2>${azione}</div>${corpo}</section>`;

// ---------------------------------------------------------------------
// File: lettura dal telefono, foto ridotte prima dell'invio
// ---------------------------------------------------------------------
const MAX_FILE = 8 * 1024 * 1024;
const leggiDataUrl = (blob) => new Promise((ok, ko) => {
  const r = new FileReader();
  r.onload = () => ok(r.result);
  r.onerror = () => ko(new Error("Il file non si legge."));
  r.readAsDataURL(blob);
});

async function preparaFile(file, { soloImmagini = false } = {}) {
  const immagine = ["image/jpeg", "image/png", "image/webp"].includes(file.type);
  if (soloImmagini && !immagine) throw new Error("Carica una foto (JPG, PNG o WEBP).");
  if (!immagine && file.type !== "application/pdf") throw new Error("Formato non ammesso. Usa una foto o un PDF.");
  let blob = file;
  let tipo = file.type;
  let nome = file.name;
  if (immagine && (file.size > 600 * 1024 || soloImmagini)) {
    // Lato lungo massimo 1800 px, JPEG: le foto del telefono passano da 4-8 MB a qualche centinaio di KB.
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
    const tela = document.createElement("canvas");
    tela.width = Math.round(bmp.width * k);
    tela.height = Math.round(bmp.height * k);
    tela.getContext("2d").drawImage(bmp, 0, 0, tela.width, tela.height);
    blob = await new Promise((ok) => tela.toBlob(ok, "image/jpeg", 0.82));
    tipo = "image/jpeg";
    nome = nome.replace(/\.\w+$/, "") + ".jpg";
  }
  if (blob.size > MAX_FILE) throw new Error("Il file supera 8 MB. Riducilo e riprova.");
  const url = await leggiDataUrl(blob);
  return { nome: nome.slice(0, 180), tipo, dati: url.slice(url.indexOf(",") + 1) };
}

function caricatore(etichetta, endpoint, { soloImmagini = false, multiplo = false, accetta } = {}) {
  const acc = accetta ?? (soloImmagini ? "image/*" : "image/*,application/pdf");
  return `<label class="caricatore" data-carica="${esc(endpoint)}" data-solo-immagini="${soloImmagini ? 1 : ""}">
    ${icona(soloImmagini ? "foto" : "file")}<span>${esc(etichetta)}</span>
    <input type="file" accept="${acc}" ${multiplo ? "multiple" : ""} class="nascosto"></label>`;
}

app.addEventListener("change", async (e) => {
  const input = e.target;
  const box = input.closest("[data-carica]");
  if (!box || input.type !== "file" || !input.files.length) return;
  const testo = box.querySelector("span");
  const prima = testo.textContent;
  box.classList.add("in-corso");
  try {
    const files = [...input.files];
    for (let i = 0; i < files.length; i++) {
      testo.textContent = files.length > 1 ? `Caricamento ${i + 1} di ${files.length}…` : "Caricamento…";
      await api(box.dataset.carica, await preparaFile(files[i], { soloImmagini: Boolean(box.dataset.soloImmagini) }));
    }
    avvisa(files.length > 1 ? "File caricati" : "File caricato");
    disegna({ mantieniScroll: true });
  } catch (err) {
    avvisa(err.message);
    testo.textContent = prima;
    box.classList.remove("in-corso");
  }
});

// Bottoni che fanno una sola chiamata: data-post="/percorso" (+ data-conferma, data-dopo)
app.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-post]");
  if (!b) return;
  if (b.dataset.conferma && !confirm(b.dataset.conferma)) return;
  b.disabled = true;
  try {
    const dati = b.dataset.corpo ? JSON.parse(b.dataset.corpo) : {};
    await api(b.dataset.post, dati);
    avvisa(b.dataset.fatto || "Fatto");
    if (b.dataset.dopo) vai(b.dataset.dopo);
    else disegna({ mantieniScroll: true });
  } catch (err) {
    avvisa(err.message);
    b.disabled = false;
  }
});

// ---------------------------------------------------------------------
// Viste di accesso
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
    stato.opzioni = null;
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
      <label class="spunta"><input type="checkbox" name="datiProva" checked><span>Carica dati di prova finti (agenti, immobili, clienti, pratiche e provvigioni). Gli utenti di prova avranno la tua stessa password.</span></label>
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

// ---------------------------------------------------------------------
// Struttura
// ---------------------------------------------------------------------
function shell() {
  const u = stato.utente;
  const voci = menuPer(u.ruolo);
  const attuale = percorsoCorrente();
  const attiva = (v) => (v.path === "/" ? attuale === "/" : attuale === v.path || attuale.startsWith(`${v.path}/`));
  const link = (v) => `<a href="${BASE}${v.path === "/" ? "/" : v.path}" data-nav="${v.path}" ${attiva(v) ? 'aria-current="page"' : ""}>${icona(v.icona)}${v.nome}</a>`;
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
    <div class="contenuto"><div class="contenuto-interno" id="pagina"><div class="attesa"><span></span></div></div></div>
    <nav class="menu-basso" aria-label="Menu"><ul>${voci.slice(0, 5).map((v) => `<li>${link(v)}</li>`).join("")}</ul></nav>
  </div>`;
}

// ---------------------------------------------------------------------
// Home con il riepilogo per ruolo
// ---------------------------------------------------------------------
function numero(valore, etichetta, { path, nota } = {}) {
  const dentro = `<b class="cifre">${valore}</b><span>${esc(etichetta)}</span>${nota ? `<small>${esc(nota)}</small>` : ""}`;
  return path ? `<a class="numero" href="${BASE}${path}" data-nav="${path}">${dentro}</a>` : `<div class="numero">${dentro}</div>`;
}

async function vistaHome() {
  const u = stato.utente;
  const d = await api("/dashboard");
  const r = u.ruolo;
  const anno = d.oggi.slice(0, 4);
  const mese = new Intl.DateTimeFormat("it-IT", { month: "long", timeZone: "UTC" }).format(new Date(`${d.oggi}T12:00:00Z`));
  const numeri = [];
  if (r === "admin" || r === "manager") {
    numeri.push(numero(d.vendite_mese.n, `Vendite di ${mese}`, { nota: euro(d.vendite_mese.volume) + " di valore", path: "/pratiche?stato=chiusa" }));
    numeri.push(numero(euro(d.incassi_societa_mese.societa), `Incassi società di ${mese}`, { nota: `su ${euro(d.incassi_societa_mese.totale)} di provvigioni`, path: "/provvigioni" }));
  }
  if (r === "agente" || r === "capo_squadra") {
    numeri.push(numero(euro(d.provvigioni_mie.maturate), `Provvigioni maturate nel ${anno}`, { nota: `${euro(d.provvigioni_mie.pagate)} già pagate`, path: "/provvigioni" }));
  }
  if (r === "capo_squadra") numeri.push(numero(euro(d.provvigioni_team), `La tua quota sul team nel ${anno}`, { nota: `${d.team} agenti attivi nel team`, path: "/agenti" }));
  numeri.push(numero(d.immobili_attivi, "Immobili attivi", { path: "/immobili" }));
  numeri.push(numero(d.pratiche_aperte, "Pratiche aperte", { path: "/pratiche?stato=aperta" }));

  const blocchi = [];
  if (d.agenti_per_piano) {
    const max = Math.max(1, ...d.agenti_per_piano.map((p) => p.n));
    const tot = d.agenti_per_piano.reduce((s, p) => s + p.n, 0);
    blocchi.push(blocco(`Agenti attivi per piano · ${tot}`, `<ul class="barre">${d.agenti_per_piano.map((p) =>
      `<li><span>${esc(p.piano)}</span><span class="barra"><i style="width:${(p.n / max) * 100}%"></i></span><b class="cifre">${p.n}</b></li>`).join("")}</ul>`));
    blocchi.push(blocco(`Classifica agenti ${anno}`, d.classifica.length
      ? `<ol class="classifica">${d.classifica.map((c, i) => `<li><span class="pos">${i + 1}</span><span class="nome">${esc(c.nome)}</span><span class="cifre">${c.vendite} ${c.vendite === 1 ? "vendita" : "vendite"}</span><b class="cifre">${euro(c.volume)}</b></li>`).join("")}</ol>`
      : `<p class="nota-blocco">Nessuna vendita chiusa quest'anno.</p>`));
  }
  if (d.aml_incompleti) {
    blocchi.push(blocco("Antiriciclaggio da completare", d.aml_incompleti.length
      ? `<ul class="elenco">${d.aml_incompleti.map((a) => `<li><a href="${BASE}/clienti/${a.cliente_id}" data-nav="/clienti/${a.cliente_id}"><b>${esc(a.nome)}</b><span>Manca: ${esc(a.mancanze.join(", "))}</span></a></li>`).join("")}</ul>`
      : `<p class="nota-blocco">Tutte le verifiche delle pratiche aperte sono complete.</p>`));
  }
  const scadenze = [
    ...d.voci_in_scadenza.map((v) => ({ data: v.scadenza, path: `/pratiche/${v.pratica_id}`, titolo: v.etichetta, sotto: v.indirizzo })),
    ...d.incarichi_in_scadenza.map((i) => ({ data: i.incarico_scadenza, path: `/immobili/${i.id}`, titolo: "Scadenza incarico", sotto: `${i.indirizzo}, ${i.comune}` })),
  ].sort((a, b) => a.data.localeCompare(b.data));
  blocchi.push(blocco("Scadenze vicine", scadenze.length
    ? `<ul class="elenco">${scadenze.map((s) => `<li><a href="${BASE}${s.path}" data-nav="${s.path}"><b>${esc(s.titolo)}</b><span>${esc(s.sotto)}</span><time class="${s.data < d.oggi ? "scaduta" : ""}">${fmtData(s.data)}</time></a></li>`).join("")}</ul>`
    : `<p class="nota-blocco">Niente in scadenza nei prossimi giorni.</p>`));

  const sezioni = menuPer(r).filter((v) => v.path !== "/");
  return `<section class="eroe">
      ${planimetria({ etichette: false, classe: "sfondo-pianta" })}
      <div class="eroe-alto">${logo(true)}
        <div class="utente"><span class="iniziali">${esc(iniziali(u))}</span><button type="button" data-esci aria-label="Esci">${icona("esci")}</button></div>
      </div>
      <div class="eroe-testo">
        <p class="data">${dataLunga()}</p>
        <h1>${saluto()},<br>${esc(u.nome)}</h1>
        <span class="ruolo">${RUOLO[r]}</span>
      </div>
    </section>
    <section class="foglio">
      <div class="numeri">${numeri.join("")}</div>
      <div class="colonne">${blocchi.join("")}</div>
      <h2 class="sezioni-titolo">Sezioni</h2>
      <ul class="lista">${sezioni.map((s) => `<li><a href="${BASE}${s.path}" data-nav="${s.path}">
        <span class="tondo">${icona(s.icona)}</span>
        <span class="testi"><b>${s.nome}</b><span>${s.descr}</span></span>${icona("freccia", "icona freccia")}</a></li>`).join("")}</ul>
    </section>`;
}

// ---------------------------------------------------------------------
// Immobili
// ---------------------------------------------------------------------
const miniatura = (fotoId) => fotoId
  ? `<span class="miniatura"><img src="${BASE}/api/file/${fotoId}" alt="" loading="lazy"></span>`
  : `<span class="miniatura vuota">${icona("immobili")}</span>`;

async function vistaImmobili() {
  const st = parametro("stato");
  const cerca = parametro("cerca");
  const q = new URLSearchParams({ ...(st && { stato: st }), ...(cerca && { cerca }) });
  const { immobili } = await api(`/immobili?${q}`);
  const azione = ruolo() !== "backoffice" ? bottoneNuovo("/immobili/nuovo", "Nuovo immobile") : "";
  return `${intestazione("Immobili", { sotto: `${immobili.length} ${immobili.length === 1 ? "immobile" : "immobili"}`, azione })}
    <div class="pagina">
      ${filtri("/immobili", Object.entries(ST.immobile).map(([k, [t]]) => [k, t]), st)}
      ${immobili.length ? righe(immobili.map((i) => ({
        path: `/immobili/${i.id}`, media: miniatura(i.foto_id),
        titolo: esc(i.indirizzo), sotto: `${esc(i.comune)} · ${esc(i.tipologia)}${i.mq ? ` · ${i.mq} m²` : ""}${ruolo() !== "agente" ? ` · ${esc(i.agente_nome)}` : ""}`,
        destra: `<b class="cifre">${euro(i.prezzo_cent)}</b>${badge("immobile", i.stato)}`,
      }))) : vuoto("Nessun immobile", st ? "Nessun immobile in questo stato." : "Aggiungi il primo immobile con il bottone in alto.")}
    </div>`;
}

async function formImmobile(id) {
  const [o, i] = await Promise.all([opzioni(), id ? api(`/immobili/${id}`) : Promise.resolve({})]);
  const nuovo = !id;
  const agenti = ruolo() === "agente" ? "" : campo("agente_id", "Agente", {
    opzioni: o.agenti.map((a) => [a.id, a.nome]), valore: i.agente_id ?? (ruolo() === "capo_squadra" ? stato.utente.id : ""), vuota: "Scegli l'agente", richiesto: true,
  });
  const html = `${intestazione(nuovo ? "Nuovo immobile" : "Modifica immobile", { indietro: nuovo ? "/immobili" : `/immobili/${id}` })}
    <div class="pagina"><form class="modulo carta griglia" id="f" novalidate>
      ${campo("indirizzo", "Indirizzo", { valore: i.indirizzo, richiesto: true, largo: true })}
      ${campo("comune", "Comune", { valore: i.comune, richiesto: true })}
      ${campo("tipologia", "Tipologia", { opzioni: o.tipologie.map((t) => [t, t]), valore: i.tipologia ?? "Appartamento" })}
      ${campo("mq", "Superficie (m²)", { tipo: "number", valore: i.mq })}
      ${campo("locali", "Locali", { tipo: "number", valore: i.locali })}
      ${campo("prezzo", "Prezzo richiesto", { tipo: "euro", valore: inEuro(i.prezzo_cent) })}
      ${campo("stato", "Stato", { opzioni: Object.entries(ST.immobile).map(([k, [t]]) => [k, t]), valore: i.stato ?? "in_acquisizione" })}
      ${campo("origine", "Origine", { opzioni: Object.entries(ORIGINE), valore: i.origine ?? "agente", aiuto: "Sui lead aziendali la provvigione si divide 50/50, qualunque sia il piano." })}
      ${agenti}
      ${campo("incarico_inizio", "Inizio incarico", { tipo: "date", valore: i.incarico_inizio })}
      ${campo("incarico_scadenza", "Scadenza incarico", { tipo: "date", valore: i.incarico_scadenza })}
      ${spunta("esclusiva", "Incarico in esclusiva", i.esclusiva)}
      ${campo("descrizione", "Descrizione", { tipo: "textarea", valore: i.descrizione, largo: true, righe: 5 })}
      <div id="msg" class="largo"></div>
      <div class="azioni largo"><button class="bottone" type="submit">${nuovo ? "Crea immobile" : "Salva modifiche"}</button></div>
    </form></div>`;
  return { html, dopo: () => invia("#f", "Salvataggio…", async (d) => {
    const r = await api(nuovo ? "/immobili" : `/immobili/${id}`, { ...d, prezzo_cent: cent(d.prezzo), esclusiva: d.esclusiva === "on" });
    avvisa(nuovo ? "Immobile creato" : "Modifiche salvate");
    vai(`/immobili/${r.id}`, { sostituisci: true });
  }) };
}

async function vistaImmobile(id) {
  const i = await api(`/immobili/${id}`);
  const foto = i.foto.length
    ? `<div class="galleria">${i.foto.map((f) => `<figure><a href="${BASE}/api/file/${f.id}" target="_blank" rel="noopener"><img src="${BASE}/api/file/${f.id}" alt="" loading="lazy"></a>
        ${i.modificabile ? `<button type="button" class="togli" data-post="/immobili/${id}/foto/${f.id}/elimina" data-conferma="Eliminare questa foto?" data-fatto="Foto eliminata" aria-label="Elimina foto">×</button>` : ""}</figure>`).join("")}</div>`
    : `<p class="nota-blocco">Nessuna foto.</p>`;
  const pratica = i.pratiche.find((p) => p.stato === "aperta");
  const azione = i.modificabile ? `<a class="bottone secondario" href="${BASE}/immobili/${id}/modifica" data-nav="/immobili/${id}/modifica">${icona("matita")}<span>Modifica</span></a>` : "";
  return `${intestazione(i.indirizzo, { sotto: `${esc(i.comune)} · ${esc(i.tipologia)}`, indietro: "/immobili", azione })}
    <div class="pagina colonne">
      <div>
        ${blocco("Foto", foto + (i.modificabile ? caricatore("Aggiungi foto", `/immobili/${id}/foto`, { soloImmagini: true, multiplo: true }) : ""))}
        ${blocco("Descrizione", `<p class="testo-lungo">${esc(i.descrizione || "Nessuna descrizione.")}</p>`)}
      </div>
      <div>
        ${blocco("Scheda", dati([
          ["Stato", badge("immobile", i.stato)],
          ["Prezzo", `<span class="cifre">${euro(i.prezzo_cent)}</span>`],
          ["Superficie", i.mq ? `${i.mq} m²` : null],
          ["Locali", i.locali],
          ["Agente", esc(i.agente_nome)],
          ["Origine", ORIGINE[i.origine]],
          ["Esclusiva", i.esclusiva ? "Sì" : "No"],
          ["Incarico", i.incarico_inizio || i.incarico_scadenza ? `${fmtData(i.incarico_inizio)} → ${fmtData(i.incarico_scadenza)}` : null],
        ]))}
        ${blocco("Pratica", pratica
          ? `<a class="collegamento" href="${BASE}/pratiche/${pratica.id}" data-nav="/pratiche/${pratica.id}">${icona("pratiche")}<span>Apri la pratica in corso</span>${icona("freccia", "icona freccia")}</a>`
          : i.pratiche.length ? i.pratiche.map((p) => `<a class="collegamento" href="${BASE}/pratiche/${p.id}" data-nav="/pratiche/${p.id}">${icona("pratiche")}<span>Pratica ${ST.pratica[p.stato][0].toLowerCase()}${p.data_rogito ? ` · rogito ${fmtData(p.data_rogito)}` : ""}</span>${icona("freccia", "icona freccia")}</a>`).join("")
          : ["attivo", "in_acquisizione"].includes(i.stato) ? `<p class="nota-blocco">Quando c'è una proposta, apri la pratica di vendita.</p><a class="bottone" href="${BASE}/pratiche/nuova?immobile=${id}" data-nav="/pratiche/nuova?immobile=${id}">${icona("piu")}<span>Apri pratica</span></a>`
          : `<p class="nota-blocco">Nessuna pratica.</p>`)}
      </div>
    </div>`;
}

// ---------------------------------------------------------------------
// Clienti e antiriciclaggio
// ---------------------------------------------------------------------
async function vistaClienti() {
  const cerca = parametro("cerca");
  const { clienti } = await api(`/clienti${cerca ? `?cerca=${encodeURIComponent(cerca)}` : ""}`);
  return `${intestazione("Clienti", { sotto: `${clienti.length} ${clienti.length === 1 ? "cliente" : "clienti"}`, azione: bottoneNuovo("/clienti/nuovo", "Nuovo cliente") })}
    <div class="pagina">
      <form class="cerca" id="cerca" role="search">${icona("cerca")}<input name="cerca" type="search" placeholder="Cerca per nome o codice fiscale" value="${esc(cerca)}" aria-label="Cerca"></form>
      ${clienti.length ? righe(clienti.map((c) => ({
        path: `/clienti/${c.id}`,
        media: `<span class="miniatura tonda">${esc((c.nome.match(/\b\p{L}/gu) || ["?"]).slice(0, 2).join("").toUpperCase())}</span>`,
        titolo: esc(c.nome), sotto: c.tipo === "societa" ? "Società" : esc(c.telefono || c.email || "Persona fisica"),
        destra: c.aml_completo ? `<span class="badge verde">${icona("scudo")}Verificato</span>` : `<span class="badge ambra">Da verificare</span>`,
      }))) : vuoto("Nessun cliente", cerca ? "Nessun risultato per questa ricerca." : "Aggiungi venditori e acquirenti delle tue pratiche.")}
    </div>`;
}

async function formCliente(id) {
  const c = id ? await api(`/clienti/${id}`) : { tipo: "persona", titolari: [] };
  const nuovo = !id;
  const titolari = [...(c.titolari ?? []), {}, {}].slice(0, Math.max(3, (c.titolari?.length ?? 0) + 1));
  const html = `${intestazione(nuovo ? "Nuovo cliente" : "Modifica cliente", { indietro: nuovo ? "/clienti" : `/clienti/${id}` })}
    <div class="pagina"><form class="modulo carta griglia" id="f" novalidate data-tipo="${esc(c.tipo)}">
      <fieldset class="scelta largo"><legend>Tipo di cliente</legend>
        <label><input type="radio" name="tipo" value="persona" ${c.tipo === "persona" ? "checked" : ""}><span>Persona fisica</span></label>
        <label><input type="radio" name="tipo" value="societa" ${c.tipo === "societa" ? "checked" : ""}><span>Società</span></label>
      </fieldset>
      <div class="solo-persona contenitore">${campo("nome", "Nome", { valore: c.nome })}${campo("cognome", "Cognome", { valore: c.cognome })}</div>
      <div class="solo-societa contenitore">${campo("ragione_sociale", "Ragione sociale", { valore: c.ragione_sociale, largo: true })}${campo("partita_iva", "Partita IVA", { valore: c.partita_iva })}</div>
      ${campo("codice_fiscale", "Codice fiscale", { valore: c.codice_fiscale, attr: 'autocapitalize="characters"' })}
      ${campo("telefono", "Telefono", { tipo: "tel", valore: c.telefono })}
      ${campo("email", "Email", { tipo: "email", valore: c.email })}
      <h3 class="largo sottotitolo">${icona("scudo")}Antiriciclaggio</h3>
      ${campo("documento_tipo", "Documento", { opzioni: ["Carta d'identità", "Passaporto", "Patente", "Visura camerale"].map((t) => [t, t]), valore: c.documento_tipo, vuota: "Scegli" })}
      ${campo("documento_numero", "Numero del documento", { valore: c.documento_numero })}
      ${campo("documento_scadenza", "Scadenza del documento", { tipo: "date", valore: c.documento_scadenza })}
      ${campo("profilo_rischio", "Profilo di rischio", { opzioni: [["basso", "Basso"], ["medio", "Medio"], ["alto", "Alto"]], valore: c.profilo_rischio, vuota: "Da valutare" })}
      ${campo("data_verifica", "Data della verifica", { tipo: "date", valore: c.data_verifica, aiuto: "Il giorno in cui hai identificato il cliente." })}
      <div class="solo-societa largo titolari"><h3 class="sottotitolo">Titolari effettivi</h3>
        ${titolari.map((t, n) => `<div class="riga-titolare">
          ${campo(`t_nome_${n}`, "Nome e cognome", { valore: t.nome })}${campo(`t_cf_${n}`, "Codice fiscale", { valore: t.codice_fiscale })}${campo(`t_quota_${n}`, "Quota", { tipo: "percentuale", valore: t.quota })}
        </div>`).join("")}
      </div>
      ${nuovo ? `<p class="nota largo">Il documento d'identità si carica dalla scheda del cliente, dopo averlo creato.</p>` : ""}
      <div id="msg" class="largo"></div>
      <div class="azioni largo"><button class="bottone" type="submit">${nuovo ? "Crea cliente" : "Salva modifiche"}</button></div>
    </form></div>`;
  return { html, dopo: () => {
    const f = app.querySelector("#f");
    f.addEventListener("change", (e) => { if (e.target.name === "tipo") f.dataset.tipo = e.target.value; });
    invia("#f", "Salvataggio…", async (d) => {
      const titolariOut = titolari.map((_, n) => ({ nome: d[`t_nome_${n}`], codice_fiscale: d[`t_cf_${n}`], quota: d[`t_quota_${n}`] })).filter((t) => t.nome);
      const r = await api(nuovo ? "/clienti" : `/clienti/${id}`, { ...d, titolari: titolariOut });
      avvisa(nuovo ? "Cliente creato" : "Modifiche salvate");
      vai(`/clienti/${r.id}`, { sostituisci: true });
    });
  } };
}

async function vistaCliente(id) {
  const c = await api(`/clienti/${id}`);
  const completo = !c.mancanze_aml.length;
  const aml = `<div class="esito ${completo ? "ok" : "attenzione"}">${icona(completo ? "spunta" : "scudo")}<div><b>${completo ? "Verifica completa" : "Verifica da completare"}</b>
      ${completo ? `<span>Verificato il ${fmtData(c.data_verifica)}${c.verificato_da_nome ? ` da ${esc(c.verificato_da_nome)}` : ""}</span>` : `<span>Manca: ${esc(c.mancanze_aml.join(", "))}</span>`}</div></div>`;
  const privati = c.documenti_visibili
    ? dati([
        ["Codice fiscale", esc(c.codice_fiscale)],
        c.tipo === "societa" ? ["Partita IVA", esc(c.partita_iva)] : null,
        ["Documento", c.documento_tipo ? `${esc(c.documento_tipo)} ${esc(c.documento_numero ?? "")}` : null],
        ["Scadenza documento", c.documento_scadenza ? fmtData(c.documento_scadenza) : null],
        ["Profilo di rischio", c.profilo_rischio ? badge("rischio", c.profilo_rischio) : "Da valutare"],
      ]) + (c.documento
        ? `<a class="collegamento" href="${BASE}/api/file/${c.documento.id}" target="_blank" rel="noopener">${icona("file")}<span>${esc(c.documento.nome)}</span>${icona("freccia", "icona freccia")}</a>`
        : "") + caricatore(c.documento ? "Sostituisci il documento" : "Carica il documento d'identità", `/clienti/${id}/documento`)
      + (c.tipo === "societa" ? `<h3 class="sottotitolo">Titolari effettivi</h3>${c.titolari.length
        ? `<ul class="elenco">${c.titolari.map((t) => `<li><div><b>${esc(t.nome)}</b><span>${esc(t.codice_fiscale ?? "")}${t.quota != null ? ` · ${t.quota}%` : ""}</span></div></li>`).join("")}</ul>`
        : `<p class="nota-blocco">Nessun titolare effettivo indicato.</p>`}` : "")
    : `<div class="riservato">${icona("lucchetto")}<p>Documenti e codice fiscale sono riservati: li vedono l'agente della pratica, il back office e l'amministrazione.</p></div>`;
  const azione = c.documenti_visibili ? `<a class="bottone secondario" href="${BASE}/clienti/${id}/modifica" data-nav="/clienti/${id}/modifica">${icona("matita")}<span>Modifica</span></a>` : "";
  return `${intestazione(c.nome_visualizzato, { sotto: c.tipo === "societa" ? "Società" : "Persona fisica", indietro: "/clienti", azione })}
    <div class="pagina colonne">
      <div>${blocco("Antiriciclaggio", aml + privati)}</div>
      <div>
        ${blocco("Contatti", dati([["Telefono", c.telefono ? `<a href="tel:${esc(c.telefono)}">${esc(c.telefono)}</a>` : null], ["Email", c.email ? `<a href="mailto:${esc(c.email)}">${esc(c.email)}</a>` : null]]))}
        ${blocco("Pratiche", c.pratiche.length ? `<ul class="elenco">${c.pratiche.map((p) => `<li><a href="${BASE}/pratiche/${p.id}" data-nav="/pratiche/${p.id}"><b>${esc(p.indirizzo)}</b><span>${p.ruolo === "venditore" ? "Venditore" : "Acquirente"} · ${esc(p.comune)}</span>${badge("pratica", p.stato)}</a></li>`).join("")}</ul>` : `<p class="nota-blocco">Non è ancora parte di una pratica.</p>`)}
      </div>
    </div>`;
}

// ---------------------------------------------------------------------
// Pratiche
// ---------------------------------------------------------------------
async function vistaPratiche() {
  const st = parametro("stato");
  const { pratiche } = await api(`/pratiche${st ? `?stato=${st}` : ""}`);
  return `${intestazione("Pratiche", { sotto: `${pratiche.length} ${pratiche.length === 1 ? "pratica" : "pratiche"}`, azione: bottoneNuovo("/pratiche/nuova", "Nuova pratica") })}
    <div class="pagina">
      ${filtri("/pratiche", Object.entries(ST.pratica).map(([k, [t]]) => [k, t]), st)}
      ${pratiche.length ? righe(pratiche.map((p) => ({
        path: `/pratiche/${p.id}`,
        media: `<span class="anello" style="--p:${p.voci_totali ? p.voci_fatte / p.voci_totali : 0}"><b class="cifre">${p.voci_fatte}/${p.voci_totali}</b></span>`,
        titolo: esc(p.indirizzo),
        sotto: `${esc(p.comune)}${ruolo() !== "agente" ? ` · ${esc(p.agente_nome)}` : ""}${p.data_rogito ? ` · rogito ${fmtData(p.data_rogito)}` : ""}`,
        destra: `${p.prossima_scadenza && p.stato === "aperta" ? `<span class="piccolo ${p.prossima_scadenza < oggiIso() ? "scaduta" : ""}">${icona("calendario")}${fmtData(p.prossima_scadenza)}</span>` : ""}${badge("pratica", p.stato)}`,
      }))) : vuoto("Nessuna pratica", "Apri una pratica quando un immobile ha una proposta d'acquisto.")}
    </div>`;
}

async function campiParti(p = {}) {
  const { clienti } = await api("/clienti");
  const opz = clienti.map((c) => [c.id, c.nome]);
  const vend = (p.parti ?? []).filter((x) => x.ruolo === "venditore").map((x) => x.cliente_id);
  const acq = (p.parti ?? []).filter((x) => x.ruolo === "acquirente").map((x) => x.cliente_id);
  return `${campo("venditore_1", "Venditore", { opzioni: opz, valore: vend[0], vuota: "Scegli il cliente" })}
    ${campo("acquirente_1", "Acquirente", { opzioni: opz, valore: acq[0], vuota: "Scegli il cliente" })}
    ${campo("venditore_2", "Secondo venditore", { opzioni: opz, valore: vend[1], vuota: "Nessuno" })}
    ${campo("acquirente_2", "Secondo acquirente", { opzioni: opz, valore: acq[1], vuota: "Nessuno" })}
    <p class="nota largo">Il cliente non c'è? <a href="${BASE}/clienti/nuovo" data-nav="/clienti/nuovo">Crealo prima tra i clienti</a>.</p>`;
}
const parti = (d) => ({ venditori: [d.venditore_1, d.venditore_2].filter(Boolean), acquirenti: [d.acquirente_1, d.acquirente_2].filter(Boolean) });

async function formPratica() {
  const { immobili } = await api("/immobili");
  const liberi = immobili.filter((i) => ["attivo", "in_acquisizione"].includes(i.stato));
  const scelto = parametro("immobile");
  const html = `${intestazione("Nuova pratica", { indietro: "/pratiche", sotto: "Si crea la checklist di vendita con tutte le voci." })}
    <div class="pagina"><form class="modulo carta griglia" id="f" novalidate>
      ${campo("immobile_id", "Immobile", { opzioni: liberi.map((i) => [i.id, `${i.indirizzo}, ${i.comune}`]), valore: scelto, vuota: liberi.length ? "Scegli l'immobile" : "Nessun immobile attivo", richiesto: true, largo: true })}
      ${await campiParti()}
      ${campo("prezzo", "Prezzo di vendita", { tipo: "euro" })}
      ${campo("data_rogito", "Data del rogito", { tipo: "date", aiuto: "Se non è ancora fissata, la aggiungi dopo." })}
      <div id="msg" class="largo"></div>
      <div class="azioni largo"><button class="bottone" type="submit">Apri la pratica</button></div>
    </form></div>`;
  return { html, dopo: () => invia("#f", "Creazione…", async (d) => {
    const r = await api("/pratiche", { immobile_id: d.immobile_id, ...parti(d), prezzo_vendita_cent: cent(d.prezzo), data_rogito: d.data_rogito });
    avvisa("Pratica aperta");
    vai(`/pratiche/${r.id}`, { sostituisci: true });
  }) };
}

async function vistaPratica(id) {
  const p = await api(`/pratiche/${id}`);
  const fatte = p.voci.filter((v) => v.stato === "fatto").length;
  const persone = p.responsabili.map((r) => [r.id, `${r.nome} (${RUOLO[r.ruolo]})`]);
  const voce = (v) => `<li class="voce ${v.stato}">
    <details>
      <summary>
        <span class="segno">${v.stato === "fatto" ? icona("spunta") : ""}</span>
        <span class="testi"><b>${esc(v.etichetta)}${v.obbligatoria ? "" : ' <em>facoltativa</em>'}</b>
          <span>${ST.voce[v.stato][0]}${v.responsabile_nome ? ` · ${esc(v.responsabile_nome)}` : ""}${v.scadenza ? ` · entro ${fmtData(v.scadenza)}` : ""}${v.allegato_nome ? ` · ${icona("file", "icona mini")}` : ""}</span></span>
        ${p.modificabile && v.stato !== "fatto" ? `<button type="button" class="segna" data-post="/pratiche/${id}/voci/${v.id}" data-corpo='${JSON.stringify({ stato: "fatto" })}' data-fatto="Voce completata">Fatto</button>` : ""}
      </summary>
      <div class="voce-corpo">
        ${p.modificabile ? `<form class="modulo griglia" data-voce="${v.id}">
          ${campo("stato", "Stato", { opzioni: Object.entries(ST.voce).map(([k, [t]]) => [k, t]), valore: v.stato })}
          ${campo("responsabile_id", "Responsabile", { opzioni: persone, valore: v.responsabile_id, vuota: "Nessuno" })}
          ${campo("scadenza", "Scadenza", { tipo: "date", valore: v.scadenza })}
          ${campo("note", "Note", { valore: v.note })}
          <div class="azioni largo"><button class="bottone secondario" type="submit">Salva</button></div>
        </form>` : v.note ? `<p class="testo-lungo">${esc(v.note)}</p>` : ""}
        ${v.allegato_id ? `<a class="collegamento" href="${BASE}/api/file/${v.allegato_id}" target="_blank" rel="noopener">${icona("file")}<span>${esc(v.allegato_nome)}</span>${icona("freccia", "icona freccia")}</a>`
          : v.allegato_nome ? `<p class="nota-blocco">${icona("lucchetto", "icona mini")} Allegato riservato.</p>` : ""}
        ${p.modificabile ? caricatore(v.allegato_id ? "Carica una nuova versione" : "Allega un file", `/pratiche/${id}/voci/${v.id}/allegato`) : ""}
      </div>
    </details></li>`;
  const blocchi = p.motivi_blocco.length
    ? `<div class="esito attenzione">${icona("lucchetto")}<div><b>Per chiudere la pratica manca:</b><ul>${p.motivi_blocco.map((m) => `<li>${esc(m)}</li>`).join("")}</ul></div></div>`
    : p.stato === "aperta" ? `<div class="esito ok">${icona("spunta")}<div><b>Tutto pronto</b><span>Checklist e antiriciclaggio completi: puoi chiudere la pratica.</span></div></div>` : "";
  const azioniPratica = p.stato === "aperta" ? `<div class="azioni">
      <button type="button" class="bottone" ${p.motivi_blocco.length ? "disabled" : ""} data-post="/pratiche/${id}/chiudi" data-conferma="Chiudere la pratica? L'immobile passa a venduto e la pratica non si potrà più modificare." data-fatto="Pratica chiusa">Chiudi pratica</button>
      ${["admin", "backoffice"].includes(ruolo()) ? `<button type="button" class="bottone pericolo" data-post="/pratiche/${id}/annulla" data-conferma="Annullare la pratica? L'immobile torna attivo." data-fatto="Pratica annullata">Annulla pratica</button>` : ""}
    </div>` : "";
  const parteHtml = (x) => `<li><a href="${BASE}/clienti/${x.cliente_id}" data-nav="/clienti/${x.cliente_id}"><b>${esc(x.nome)}</b>
      <span>${x.ruolo === "venditore" ? "Venditore" : "Acquirente"}</span>
      ${x.mancanze_aml.length ? `<span class="badge ambra">AML incompleto</span>` : `<span class="badge verde">${icona("scudo")}AML ok</span>`}</a></li>`;
  const datiPratica = p.modificabile
    ? `<form class="modulo griglia" id="f-dati">${await campiParti(p)}
        ${campo("prezzo", "Prezzo di vendita", { tipo: "euro", valore: inEuro(p.prezzo_vendita_cent) })}
        ${campo("data_rogito", "Data del rogito", { tipo: "date", valore: p.data_rogito })}
        <div id="msg" class="largo"></div>
        <div class="azioni largo"><button class="bottone secondario" type="submit">Salva</button></div></form>`
    : dati([["Prezzo di vendita", `<span class="cifre">${euro(p.prezzo_vendita_cent)}</span>`], ["Rogito", fmtData(p.data_rogito)], ["Chiusa il", p.chiusa_il ? fmtData(p.chiusa_il) : null]]);
  const html = `${intestazione(p.immobile.indirizzo, { sotto: `${esc(p.immobile.comune)} · ${esc(p.agente_nome)}`, indietro: "/pratiche", azione: badge("pratica", p.stato) })}
    <div class="pagina colonne">
      <div>
        ${blocco(`Checklist · ${fatte} di ${p.voci.length}`, `<div class="progresso"><i style="width:${(fatte / p.voci.length) * 100}%"></i></div><ul class="checklist">${p.voci.map(voce).join("")}</ul>`)}
      </div>
      <div>
        ${blocco("Chiusura", blocchi + azioniPratica + (p.stato === "chiusa" ? `<p class="nota-blocco">Pratica chiusa il ${fmtData(p.chiusa_il)}.</p>` : ""))}
        ${blocco("Venditori e acquirenti", p.parti.length ? `<ul class="elenco">${p.parti.map(parteHtml).join("")}</ul>` : `<p class="nota-blocco">Nessun cliente collegato.</p>`)}
        ${blocco("Dati della vendita", datiPratica)}
        ${p.provvigione_id ? blocco("Provvigione", `<a class="collegamento" href="${BASE}/provvigioni/${p.provvigione_id}" data-nav="/provvigioni/${p.provvigione_id}">${icona("provvigioni")}<span>Vedi la provvigione</span>${icona("freccia", "icona freccia")}</a>`) : ""}
        ${blocco("Immobile", `<a class="collegamento" href="${BASE}/immobili/${p.immobile.id}" data-nav="/immobili/${p.immobile.id}">${icona("immobili")}<span>${esc(p.immobile.indirizzo)} · ${ORIGINE[p.immobile.origine]}</span>${icona("freccia", "icona freccia")}</a>`)}
      </div>
    </div>`;
  return { html, dopo: () => {
    app.querySelectorAll("form[data-voce]").forEach((f) => f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const b = f.querySelector("button");
      b.disabled = true;
      try {
        await api(`/pratiche/${id}/voci/${f.dataset.voce}`, Object.fromEntries(new FormData(f)));
        avvisa("Voce aggiornata");
        disegna({ mantieniScroll: true });
      } catch (err) { avvisa(err.message); b.disabled = false; }
    }));
    if (p.modificabile) invia("#f-dati", "Salvataggio…", async (d) => {
      await api(`/pratiche/${id}`, { ...parti(d), prezzo_vendita_cent: cent(d.prezzo), data_rogito: d.data_rogito });
      avvisa("Dati salvati");
      disegna({ mantieniScroll: true });
    });
  } };
}

// ---------------------------------------------------------------------
// Provvigioni
// ---------------------------------------------------------------------
function importoRiga(p) {
  if (p.completa) return `<b class="cifre">${euro(p.totale_cent)}</b><span class="piccolo">agente ${euro(p.quota_agente_cent)}</span>`;
  if (p.mia === "agente") return `<b class="cifre">${euro(p.quota_mia_cent)}</b><span class="piccolo">la tua quota</span>`;
  if (p.mia === "capo") return `<b class="cifre">${euro(p.quota_mia_cent)}</b><span class="piccolo">quota capo squadra</span>`;
  return `<span class="piccolo">Vendita del team</span>`;
}

async function vistaProvvigioni() {
  const st = parametro("stato");
  const { provvigioni, da_registrare } = await api(`/provvigioni${st ? `?stato=${st}` : ""}`);
  const tot = provvigioni.reduce((s, p) => s + (p.completa ? p.totale_cent : p.quota_mia_cent ?? 0), 0);
  const registra = da_registrare.length ? blocco("Da registrare", `<p class="nota-blocco">Pratiche con rogito ma senza provvigione. Inserisci quanto pagano venditore e acquirente: la divisione è automatica.</p>
    <ul class="elenco registra">${da_registrare.map((r) => `<li><div><b>${esc(r.indirizzo)}</b><span>${esc(r.comune)} · ${esc(r.agente_nome)} · rogito ${fmtData(r.data_rogito)}</span></div>
      <form class="modulo in-linea" data-registra="${r.id}">${campo("venditore", "Dal venditore", { tipo: "euro", richiesto: true })}${campo("acquirente", "Dall'acquirente", { tipo: "euro", richiesto: true })}
      <button class="bottone" type="submit">Calcola</button></form></li>`).join("")}</ul>`) : "";
  const html = `${intestazione("Provvigioni", { sotto: `${provvigioni.length} vendite · ${euro(tot)} ${eAdmin() || ruolo() === "manager" ? "in totale" : "per te"}` })}
    <div class="pagina">
      ${registra}
      ${filtri("/provvigioni", Object.entries(ST.provvigione).map(([k, [t]]) => [k, t]), st)}
      ${provvigioni.length ? righe(provvigioni.map((p) => ({
        path: `/provvigioni/${p.id}`,
        titolo: esc(p.indirizzo),
        sotto: `${esc(p.comune)}${ruolo() !== "agente" ? ` · ${esc(p.agente_nome)}` : ""} · rogito ${fmtData(p.data_rogito)}`,
        destra: `<span class="importo">${importoRiga(p)}</span>${badge("provvigione", p.stato)}`,
      }))) : vuoto("Nessuna provvigione", "Le provvigioni compaiono quando l'amministrazione registra una vendita.")}
    </div>`;
  return { html, dopo: () => app.querySelectorAll("form[data-registra]").forEach((f) => f.addEventListener("submit", async (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(f));
    try {
      const r = await api("/provvigioni", { pratica_id: f.dataset.registra, importo_venditore_cent: cent(d.venditore), importo_acquirente_cent: cent(d.acquirente) });
      avvisa("Provvigione calcolata");
      vai(`/provvigioni/${r.id}`);
    } catch (err) { avvisa(err.message); }
  })) };
}

async function vistaProvvigione(id) {
  const p = await api(`/provvigioni/${id}`);
  let corpo;
  if (p.completa) {
    const quote = [["Agente", p.agente_nome, p.quota_agente_cent, "blu"], ["Capo squadra", p.capo_nome, p.quota_capo_cent, "ottone"], ["Società", "UNO Real Estate", p.quota_societa_cent, "notte"]].filter((q) => q[2] > 0 || q[0] !== "Capo squadra");
    corpo = `<div class="divisione">${quote.map((q) => `<i class="${q[3]}" style="flex:${Math.max(q[2], 1)}"></i>`).join("")}</div>
      <ul class="quote">${quote.map((q) => `<li><span class="punto ${q[3]}"></span><div><b>${q[0]}</b><span>${esc(q[1] ?? "")}</span></div><b class="cifre">${euro(q[2])}</b></li>`).join("")}
        <li class="totale"><div><b>Totale</b><span>venditore ${euro(p.importo_venditore_cent)} + acquirente ${euro(p.importo_acquirente_cent)}</span></div><b class="cifre">${euro(p.totale_cent)}</b></li></ul>`;
  } else {
    corpo = `<div class="grande-cifra"><span>${p.mia === "capo" ? "La tua quota da capo squadra" : "La tua quota"}</span><b class="cifre">${euro(p.quota_mia_cent)}</b>
      ${p.mia === "agente" ? `<small>${p.percentuale_agente}% di ${euro(p.totale_cent)}</small>` : ""}</div>`;
  }
  const regola = p.completa ? dati([
    ["Piano alla data del rogito", esc(p.piano_nome)],
    ["Quota agente", `${p.percentuale_agente}%${p.lead_aziendale ? " (lead aziendale)" : ""}`],
    ["Capo squadra", p.capo_squadra_id ? `${esc(p.capo_nome)}: ${p.quota_capo_percentuale}% della quota società (reclutato da ${p.mesi_da_reclutamento} mesi)` : p.mesi_da_reclutamento != null ? `Nessuna quota (reclutato da ${p.mesi_da_reclutamento} mesi, soglia ${p.mesi_bonus_reclutamento})` : "Nessuno"],
    ["Calcolato il", fmtData(p.calcolato_il)],
  ]) : dati([["Piano", esc(p.piano_nome)], ["Lead aziendale", p.lead_aziendale ? "Sì" : "No"]]);
  const prossimo = { da_incassare: ["incassata", "Segna come incassata"], incassata: ["agente_pagato", "Segna agente pagato"] }[p.stato];
  const admin = eAdmin() ? blocco("Gestione", `${prossimo ? `<button type="button" class="bottone" data-post="/provvigioni/${id}/stato" data-corpo='${JSON.stringify({ stato: prossimo[0], data: oggiIso() })}' data-fatto="Stato aggiornato">${prossimo[1]}</button>` : ""}
      ${p.stato !== "agente_pagato" ? `<form class="modulo griglia" id="f">${campo("venditore", "Dal venditore", { tipo: "euro", valore: inEuro(p.importo_venditore_cent) })}${campo("acquirente", "Dall'acquirente", { tipo: "euro", valore: inEuro(p.importo_acquirente_cent) })}
        <div id="msg" class="largo"></div><div class="azioni largo"><button class="bottone secondario" type="submit">Correggi e ricalcola</button></div></form>` : ""}
      ${p.storico_calcoli.length > 1 ? `<h3 class="sottotitolo">Calcoli precedenti</h3><ul class="elenco">${p.storico_calcoli.filter((c) => !c.attivo).map((c) => `<li><div><b class="cifre">${euro(c.totale_cent)}</b><span>${fmtData(c.calcolato_il)} · ${esc(c.piano_nome)} ${c.percentuale_agente}% · agente ${euro(c.quota_agente_cent)}</span></div></li>`).join("")}</ul>` : ""}`) : "";
  const html = `${intestazione(p.indirizzo, { sotto: `${esc(p.comune)} · ${esc(p.agente_nome)} · rogito ${fmtData(p.data_rogito)}`, indietro: "/provvigioni", azione: badge("provvigione", p.stato) })}
    <div class="pagina colonne">
      <div>${blocco("Divisione", corpo)}${blocco("Come è calcolata", regola)}</div>
      <div>${blocco("Pagamenti", dati([["Incassata il", p.data_incasso ? fmtData(p.data_incasso) : null], ["Pagata all'agente il", p.data_pagamento_agente ? fmtData(p.data_pagamento_agente) : null]]))}${admin}
        ${blocco("Pratica", `<a class="collegamento" href="${BASE}/pratiche/${p.pratica_id}" data-nav="/pratiche/${p.pratica_id}">${icona("pratiche")}<span>Apri la pratica</span>${icona("freccia", "icona freccia")}</a>`)}</div>
    </div>`;
  return { html, dopo: () => app.querySelector("#f") && invia("#f", "Ricalcolo…", async (d) => {
    await api(`/provvigioni/${id}`, { importo_venditore_cent: cent(d.venditore), importo_acquirente_cent: cent(d.acquirente) });
    avvisa("Provvigione ricalcolata");
    disegna({ mantieniScroll: true });
  }) };
}

// ---------------------------------------------------------------------
// Agenti e team
// ---------------------------------------------------------------------
async function vistaAgenti() {
  const { agenti } = await api("/agenti");
  const st = parametro("stato");
  const lista = st ? agenti.filter((a) => a.stato === st) : agenti;
  return `${intestazione(ruolo() === "capo_squadra" ? "Il tuo team" : "Agenti", { sotto: `${lista.length} ${lista.length === 1 ? "agente" : "agenti"}`, azione: eAdmin() ? bottoneNuovo("/agenti/nuovo", "Nuovo agente") : "" })}
    <div class="pagina">
      ${filtri("/agenti", Object.entries(ST.agente).map(([k, [t]]) => [k, t]), st)}
      ${lista.length ? righe(lista.map((a) => ({
        path: `/agenti/${a.id}`,
        media: `<span class="miniatura tonda">${esc(iniziali(a))}</span>`,
        titolo: `${esc(nomeUtente(a))}${a.ruolo === "capo_squadra" ? ' <span class="badge ottone">Capo squadra</span>' : ""}`,
        sotto: `${esc(a.territorio_nome ?? "Senza territorio")} · ${a.immobili_attivi} immobili · ${a.vendite_anno} vendite quest'anno${a.reclutato_da_nome ? ` · team ${esc(a.reclutato_da_nome)}` : ""}`,
        destra: `<span class="badge blu">${esc(a.piano_nome)}</span>${a.stato !== "attivo" ? badge("agente", a.stato) : ""}`,
      }))) : vuoto("Nessun agente", "Non ci sono agenti in questo elenco.")}
    </div>`;
}

async function formAgente(id) {
  const [o, a] = await Promise.all([opzioni(), id ? api(`/agenti/${id}`) : Promise.resolve({ stato: "attivo", piano_id: "starter", ruolo: "agente" })]);
  const nuovo = !id;
  const html = `${intestazione(nuovo ? "Nuovo agente" : `Modifica ${a.nome} ${a.cognome}`, { indietro: nuovo ? "/agenti" : `/agenti/${id}` })}
    <div class="pagina"><form class="modulo carta griglia" id="f" novalidate>
      ${campo("nome", "Nome", { valore: a.nome, richiesto: true })}
      ${campo("cognome", "Cognome", { valore: a.cognome, richiesto: true })}
      ${nuovo ? campo("email", "Email", { tipo: "email", richiesto: true }) + campo("password", "Password iniziale", { tipo: "text", richiesto: true, aiuto: "Almeno 8 caratteri. Comunicala all'agente: potrà accedere subito." }) : ""}
      ${campo("telefono", "Telefono", { tipo: "tel", valore: a.telefono })}
      ${campo("territorio_id", "Territorio", { opzioni: o.territori.map((t) => [t.id, t.nome]), valore: a.territorio_id, vuota: "Nessuno" })}
      ${campo("ruolo", "Ruolo", { opzioni: [["agente", "Agente"], ["capo_squadra", "Capo squadra"]], valore: a.ruolo })}
      ${campo("stato", "Stato", { opzioni: Object.entries(ST.agente).map(([k, [t]]) => [k, t]), valore: a.stato, aiuto: "Un agente sospeso o uscito non può più accedere." })}
      <h3 class="largo sottotitolo">Piano</h3>
      ${campo("piano_id", "Piano", { opzioni: o.piani.map((p) => [p.id, `${p.nome} · ${p.percentuale_agente}% all'agente`]), valore: a.piano_id })}
      ${campo("piano_dal", "Piano valido dal", { tipo: "date", valore: nuovo ? "" : oggiIso(), aiuto: nuovo ? "Se vuoto, dalla data di ingresso." : "Conta solo se cambi piano. Le vendite prima di questa data restano col piano vecchio." })}
      <h3 class="largo sottotitolo">Dati professionali</h3>
      ${campo("numero_rea", "Numero REA", { valore: a.numero_rea })}
      ${campo("data_abilitazione", "Data di abilitazione", { tipo: "date", valore: a.data_abilitazione })}
      ${campo("partita_iva", "Partita IVA", { valore: a.partita_iva, attr: 'inputmode="numeric" maxlength="11"' })}
      ${campo("data_ingresso", "Data di ingresso in UNO", { tipo: "date", valore: a.data_ingresso ?? (nuovo ? oggiIso() : "") })}
      <h3 class="largo sottotitolo">Reclutamento</h3>
      ${campo("reclutato_da", "Reclutato da", { opzioni: o.capi.filter((c) => c.id !== id).map((c) => [c.id, c.nome]), valore: a.reclutato_da, vuota: "Nessun capo squadra" })}
      ${campo("data_reclutamento", "Data di reclutamento", { tipo: "date", valore: a.data_reclutamento, aiuto: "Per 24 mesi il capo squadra prende metà della quota società sulle sue vendite." })}
      <div id="msg" class="largo"></div>
      <div class="azioni largo"><button class="bottone" type="submit">${nuovo ? "Crea agente" : "Salva modifiche"}</button></div>
    </form></div>`;
  return { html, dopo: () => invia("#f", "Salvataggio…", async (d) => {
    const corpo = { ...d, piano_dal: d.piano_dal || d.data_ingresso || oggiIso() };
    const r = await api(nuovo ? "/agenti" : `/agenti/${id}`, corpo);
    stato.opzioni = null;
    avvisa(nuovo ? "Agente creato" : "Modifiche salvate");
    vai(`/agenti/${r.id}`, { sostituisci: true });
  }) };
}

async function vistaAgente(id) {
  const a = await api(`/agenti/${id}`);
  const azione = eAdmin() ? `<a class="bottone secondario" href="${BASE}/agenti/${id}/modifica" data-nav="/agenti/${id}/modifica">${icona("matita")}<span>Modifica</span></a>` : "";
  return `${intestazione(nomeUtente(a), { sotto: `${a.ruolo === "capo_squadra" ? "Capo squadra" : "Agente"} · ${esc(a.territorio_nome ?? "Senza territorio")}`, indietro: "/agenti", azione })}
    <div class="pagina colonne">
      <div>
        ${blocco("Scheda", dati([
          ["Stato", badge("agente", a.stato)],
          ["Piano", `<span class="badge blu">${esc(a.piano_nome)}</span>`],
          ["Email", `<a href="mailto:${esc(a.email)}">${esc(a.email)}</a>`],
          ["Telefono", a.telefono ? `<a href="tel:${esc(a.telefono)}">${esc(a.telefono)}</a>` : null],
          ["Numero REA", esc(a.numero_rea ?? "")],
          ["Abilitazione", a.data_abilitazione ? fmtData(a.data_abilitazione) : null],
          ["Partita IVA", esc(a.partita_iva ?? "")],
          ["In UNO dal", a.data_ingresso ? fmtData(a.data_ingresso) : null],
          ["Reclutato da", a.reclutato_da_nome ? `${esc(a.reclutato_da_nome)} il ${fmtData(a.data_reclutamento)}` : null],
        ]))}
      </div>
      <div>
        ${blocco("Attività", `<div class="numeri piccoli">${numero(a.immobili_attivi, "Immobili attivi")}${numero(a.vendite_anno, "Vendite quest'anno")}</div>`)}
        ${blocco("Storico dei piani", `<ul class="elenco">${a.storico_piani.map((s) => `<li><div><b>${esc(s.piano_nome)}</b><span>dal ${fmtData(s.dal)}</span></div></li>`).join("")}</ul>`)}
        ${a.ruolo === "capo_squadra" ? blocco("Team", a.team.length ? `<ul class="elenco">${a.team.map((t) => `<li><a href="${BASE}/agenti/${t.id}" data-nav="/agenti/${t.id}"><b>${esc(nomeUtente(t))}</b><span>reclutato il ${fmtData(t.data_reclutamento)}</span>${badge("agente", t.stato)}</a></li>`).join("")}</ul>` : `<p class="nota-blocco">Nessun agente reclutato.</p>`) : ""}
      </div>
    </div>`;
}

// ---------------------------------------------------------------------
// Impostazioni (solo admin)
// ---------------------------------------------------------------------
async function vistaImpostazioni() {
  const [{ piani }, regole, { modelli }, { territori }, { utenti }, o] = await Promise.all([
    api("/piani"), api("/regole"), api("/checklist-modelli"), api("/territori"), api("/utenti"), opzioni(),
  ]);
  const r = regole.attuali;
  const ufficio = utenti.filter((u) => !["agente", "capo_squadra"].includes(u.ruolo));
  const html = `${intestazione("Impostazioni", { sotto: "Le regole valgono per i calcoli nuovi: quelli già fatti restano com'erano." })}
    <div class="pagina">
      ${blocco("Piani degli agenti", `<div class="piani">${piani.map((p) => `<form class="modulo carta-chiara" data-api="/piani/${p.id}" data-conv="piano">
        <div class="piano-testa"><b>${esc(p.nome)}</b>${p.attivo ? "" : '<span class="badge grigio">Non attivo</span>'}</div>
        ${campo("nome", "Nome", { valore: p.nome })}
        ${campo("canone", "Canone mensile", { tipo: "euro", valore: inEuro(p.canone_mensile_cent) })}
        ${campo("percentuale_agente", "Quota all'agente", { tipo: "percentuale", valore: p.percentuale_agente })}
        ${spunta("attivo", "Piano attivo", p.attivo)}
        <button class="bottone secondario" type="submit">Salva</button></form>`).join("")}</div>`)}
      <div class="colonne">
        ${blocco("Regole di calcolo", `${dati([
          ["Quota agente sui lead aziendali", `${r.split_lead_aziendale_agente}%`],
          ["Quota capo squadra sulla parte della società", `${r.quota_capo_squadra_su_societa}%`],
          ["Per quanti mesi dal reclutamento", `${r.mesi_bonus_reclutamento} mesi`],
          ["In vigore dal", fmtData(r.valida_dal)],
        ])}
          <form class="modulo griglia" data-api="/regole" data-conv="regole"><h3 class="largo sottotitolo">Nuova versione delle regole</h3>
            ${campo("split_lead_aziendale_agente", "Quota agente sui lead", { tipo: "percentuale", valore: r.split_lead_aziendale_agente })}
            ${campo("quota_capo_squadra_su_societa", "Quota capo squadra", { tipo: "percentuale", valore: r.quota_capo_squadra_su_societa })}
            ${campo("mesi_bonus_reclutamento", "Mesi dal reclutamento", { tipo: "number", valore: r.mesi_bonus_reclutamento })}
            ${campo("valida_dal", "Valide per i rogiti dal", { tipo: "date", valore: oggiIso() })}
            <div class="azioni largo"><button class="bottone secondario" type="submit">Salva nuova versione</button></div></form>
          ${regole.storico.length > 1 ? `<h3 class="sottotitolo">Versioni precedenti</h3><ul class="elenco">${regole.storico.slice(1).map((v) => `<li><div><b>dal ${fmtData(v.valida_dal)}</b><span>lead ${v.split_lead_aziendale_agente}% · capo ${v.quota_capo_squadra_su_societa}% per ${v.mesi_bonus_reclutamento} mesi</span></div></li>`).join("")}</ul>` : ""}`)}
        ${blocco("Checklist delle pratiche", `<p class="nota-blocco">Vale per le pratiche nuove. L'antiriciclaggio è sempre obbligatorio.</p><ul class="elenco">${modelli.map((m) => `<li><form class="modulo in-linea" data-api="/checklist-modelli/${m.id}" data-conv="modello">
            ${campo("etichetta", "Voce", { valore: m.etichetta })}
            <label class="spunta"><input type="checkbox" name="obbligatoria" ${m.obbligatoria ? "checked" : ""} ${m.id.startsWith("aml_") ? "disabled" : ""}><span>Obbligatoria</span></label>
            <button class="bottone secondario" type="submit">Salva</button></form></li>`).join("")}</ul>`)}
      </div>
      <div class="colonne">
        ${blocco("Territori", `<ul class="elenco">${territori.map((t) => `<li><form class="modulo in-linea" data-api="/territori/${t.id}" data-conv="territorio">
            ${campo("nome", "Territorio", { valore: t.nome })}
            ${campo("manager_id", "Manager", { opzioni: o.manager.map((m) => [m.id, m.nome]), valore: t.manager_id, vuota: "Nessuno" })}
            <button class="bottone secondario" type="submit">Salva</button></form><span class="nota">${t.agenti} agenti attivi</span></li>`).join("")}</ul>
          <form class="modulo in-linea" data-api="/territori" data-conv="territorio">${campo("nome", "Nuovo territorio", { richiesto: true })}<button class="bottone" type="submit">Aggiungi</button></form>`)}
        ${blocco("Utenti dell'ufficio", `<p class="nota-blocco">Admin, manager e back office. Gli agenti si gestiscono dalla sezione Agenti.</p>
          <ul class="elenco">${ufficio.map((u) => `<li><details><summary><div><b>${esc(nomeUtente(u))}</b><span>${RUOLO[u.ruolo]} · ${esc(u.email)}${u.territorio_nome ? ` · ${esc(u.territorio_nome)}` : ""}</span></div>${u.attivo ? "" : '<span class="badge grigio">Disattivato</span>'}</summary>
            <form class="modulo griglia" data-api="/utenti/${u.id}" data-conv="utente">
              ${campo("ruolo", "Ruolo", { opzioni: Object.entries(RUOLO), valore: u.ruolo })}
              ${campo("territorio_id", "Territorio", { opzioni: o.territori.map((t) => [t.id, t.nome]), valore: u.territorio_id, vuota: "Nessuno" })}
              ${campo("password", "Nuova password", { aiuto: "Lascia vuoto per non cambiarla." })}
              ${spunta("attivo", "Può accedere", u.attivo)}
              <div class="azioni largo"><button class="bottone secondario" type="submit">Salva</button></div></form></details></li>`).join("")}</ul>
          <details class="nuovo-utente"><summary class="bottone secondario">${icona("piu")}<span>Nuovo utente</span></summary>
            <form class="modulo griglia" data-api="/utenti" data-conv="utente-nuovo">
              ${campo("nome", "Nome", { richiesto: true })}${campo("cognome", "Cognome", { richiesto: true })}
              ${campo("email", "Email", { tipo: "email", richiesto: true })}${campo("password", "Password iniziale", { richiesto: true })}
              ${campo("ruolo", "Ruolo", { opzioni: [["backoffice", "Back office"], ["manager", "Manager di territorio"], ["admin", "Admin"]] })}
              ${campo("territorio_id", "Territorio", { opzioni: o.territori.map((t) => [t.id, t.nome]), vuota: "Nessuno" })}
              <div class="azioni largo"><button class="bottone" type="submit">Crea utente</button></div></form></details>`)}
      </div>
      ${blocco("Dati di prova", `<p class="nota-blocco">Aggiunge agenti, immobili, clienti, pratiche e provvigioni inventati per provare il gestionale. Non tocca i dati veri e non duplica nulla se li hai già caricati. Gli utenti di prova nuovi avranno la password che scrivi qui.</p>
        <form class="modulo in-linea" data-api="/dati-prova" data-conv="prova">${campo("password", "Password per gli utenti di prova", { tipo: "password", richiesto: true })}<button class="bottone secondario" type="submit">Carica dati di prova</button></form>`)}
    </div>`;
  const conv = {
    piano: (d) => ({ nome: d.nome, canone_mensile_cent: cent(d.canone), percentuale_agente: d.percentuale_agente, attivo: d.attivo === "on" }),
    regole: (d) => d,
    modello: (d, f) => ({ etichetta: d.etichetta, obbligatoria: d.obbligatoria === "on" || f.querySelector("[name=obbligatoria]").disabled }),
    territorio: (d) => d,
    utente: (d) => ({ ...d, attivo: d.attivo === "on", password: d.password || undefined }),
    "utente-nuovo": (d) => d,
    prova: (d) => d,
  };
  return { html, dopo: () => app.querySelectorAll("form[data-api]").forEach((f) => f.addEventListener("submit", async (e) => {
    e.preventDefault();
    const b = f.querySelector("button[type=submit]");
    b.disabled = true;
    try {
      await api(f.dataset.api, conv[f.dataset.conv](Object.fromEntries(new FormData(f)), f));
      stato.opzioni = null;
      avvisa("Salvato");
      disegna({ mantieniScroll: true });
    } catch (err) { avvisa(err.message); b.disabled = false; }
  })) };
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
    if (msg) msg.innerHTML = "";
    bottone.disabled = true;
    bottone.textContent = testoAttesa;
    try {
      await azione(Object.fromEntries(new FormData(form)));
    } catch (err) {
      if (msg) msg.innerHTML = `<p class="avviso errore" role="alert">${esc(err.message)}</p>`;
      else avvisa(err.message);
      bottone.disabled = false;
      bottone.textContent = testo;
    }
  });
}

async function esciDalGestionale() {
  await api("/esci", {}).catch(() => {});
  stato.utente = null;
  stato.opzioni = null;
  vai("/");
}
app.addEventListener("click", (e) => {
  if (e.target.closest("[data-esci]")) esciDalGestionale();
});
app.addEventListener("submit", (e) => {
  if (e.target.id !== "cerca") return;
  e.preventDefault();
  const q = new FormData(e.target).get("cerca").trim();
  vai(`/clienti${q ? `?cerca=${encodeURIComponent(q)}` : ""}`);
});

// ---------------------------------------------------------------------
// Instradamento
// ---------------------------------------------------------------------
const ID = "([0-9a-f-]{36})";
const ROTTE = [
  [/^\/$/, "/", () => vistaHome()],
  [/^\/immobili$/, "/immobili", () => vistaImmobili()],
  [/^\/immobili\/nuovo$/, "/immobili", () => formImmobile(), "Nuovo immobile"],
  [new RegExp(`^/immobili/${ID}$`), "/immobili", (id) => vistaImmobile(id)],
  [new RegExp(`^/immobili/${ID}/modifica$`), "/immobili", (id) => formImmobile(id)],
  [/^\/clienti$/, "/clienti", () => vistaClienti()],
  [/^\/clienti\/nuovo$/, "/clienti", () => formCliente(), "Nuovo cliente"],
  [new RegExp(`^/clienti/${ID}$`), "/clienti", (id) => vistaCliente(id)],
  [new RegExp(`^/clienti/${ID}/modifica$`), "/clienti", (id) => formCliente(id)],
  [/^\/pratiche$/, "/pratiche", () => vistaPratiche()],
  [/^\/pratiche\/nuova$/, "/pratiche", () => formPratica(), "Nuova pratica"],
  [new RegExp(`^/pratiche/${ID}$`), "/pratiche", (id) => vistaPratica(id)],
  [/^\/provvigioni$/, "/provvigioni", () => vistaProvvigioni()],
  [new RegExp(`^/provvigioni/${ID}$`), "/provvigioni", (id) => vistaProvvigione(id)],
  [/^\/agenti$/, "/agenti", () => vistaAgenti()],
  [/^\/agenti\/nuovo$/, "/agenti", () => formAgente(), "Nuovo agente"],
  [new RegExp(`^/agenti/${ID}$`), "/agenti", (id) => vistaAgente(id)],
  [new RegExp(`^/agenti/${ID}/modifica$`), "/agenti", (id) => formAgente(id)],
  [/^\/impostazioni$/, "/impostazioni", () => vistaImpostazioni()],
];

let giro = 0;
async function disegna({ mantieniScroll = false } = {}) {
  const scroll = window.scrollY;
  if (!stato.utente) {
    if (percorsoCorrente() !== "/") history.replaceState(null, "", `${BASE}/`);
    document.title = "Accedi · UNO Gestionale";
    window.scrollTo(0, 0);
    return stato.primoAccesso ? disegnaPrimoAccesso() : disegnaLogin();
  }
  const percorso = percorsoCorrente();
  const voci = menuPer(stato.utente.ruolo);
  let rotta = null;
  let param = [];
  for (const r of ROTTE) {
    const m = percorso.match(r[0]);
    if (m && voci.some((v) => v.path === r[1])) { rotta = r; param = m.slice(1); break; }
  }
  if (!rotta) return vai("/", { sostituisci: true });
  const voce = voci.find((v) => v.path === rotta[1]);
  document.title = voce.path === "/" ? "UNO Gestionale" : `${rotta[3] ?? voce.nome} · UNO Gestionale`;
  const mio = ++giro;
  if (!mantieniScroll || !app.querySelector("#pagina")) app.innerHTML = shell();
  try {
    const out = await rotta[2](...param);
    if (mio !== giro) return;
    const { html, dopo } = typeof out === "string" ? { html: out } : out;
    app.querySelector("#pagina").innerHTML = html;
    dopo?.();
  } catch (err) {
    if (mio !== giro || !stato.utente) return;
    app.querySelector("#pagina").innerHTML = `${intestazione(voce.nome, { indietro: voce.path === "/" ? "" : voce.path })}<div class="pagina"><p class="avviso errore" role="alert">${esc(err.message)}</p></div>`;
  }
  window.scrollTo(0, mantieniScroll ? scroll : 0);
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
