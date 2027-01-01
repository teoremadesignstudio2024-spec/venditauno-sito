// Dashboard soldi/lead per l'ufficio (e per la TV), stile Liquid Glass con Napoleone di sfondo.
// Pagine: /dashboardvenditatop    = PC
//         /dashboardvenditatop/tv = TV, tutto in uno schermo (anche /tv)
// Tutti i numeri arrivano da GoHighLevel (vedi readGHL e readAds): niente inserimenti a mano.
// Il KV ACADEMY_PROGRESS serve solo per le sessioni di accesso.

export const DASH_PATH = "/dashboardvenditatop";
export const CLI_PATH = "/dashboardclienti";
export const TV_PATH = "/tv";

// Password di accesso: salvata solo come hash PBKDF2. Per cambiarla chiedi a Claude un nuovo hash.
const DASH_SALT = "9e9044f894432482c25c23ff5ec5dae1";
const DASH_HASH = "36730c95a86d44cafacceef5adfa2c275a1e6660222d264c9d6bdec7f94c98f4";
const DASH_COOKIE = "vu_dash_session";
const DASH_SESSION_DAYS = 365;

function toHex(buf) {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function checkDashPassword(password) {
  const clean = password.toLowerCase().replace(/[\s-]/g, "");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(clean), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(DASH_SALT), iterations: 100000 },
    key, 256
  );
  return toHex(bits) === DASH_HASH;
}

function getCookie(request, name) {
  const cookieHeader = request.headers.get("Cookie") || "";
  const match = cookieHeader.match(new RegExp(`${name}=([^;]+)`));
  return match ? match[1] : null;
}

// Le sessioni sono token casuali salvati nel KV, così non dipendono da segreti nel codice.
async function isLoggedIn(request, kv) {
  const token = getCookie(request, DASH_COOKIE);
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return false;
  return (await kv.get(`dashsess:${token}`)) !== null;
}

const ROME_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome" });
const romeDate = () => ROME_DAY.format(new Date());
const pad2 = (n) => String(n).padStart(2, "0");

function daysInMonth(ym) {
  const [y, m] = ym.split("-").map(Number);
  return new Date(y, m, 0).getDate();
}

function addDays(dateStr, delta) {
  const d = new Date(dateStr + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

const round2 = (n) => Math.round(n * 100) / 100;
const num = (n) => (isFinite(n) ? round2(n) : 0);

const MONTH_LABEL = new Intl.DateTimeFormat("it-IT", { month: "long", year: "numeric" });

function titleCase(s) {
  return s.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (m, p, c) => p + c.toUpperCase());
}

// GoHighLevel, sotto-account Vendita Uno. Il token è il segreto GHL_TOKEN del worker (Private Integration).
const GHL_API = "https://services.leadconnectorhq.com";
const GHL_LOCATION = "5Rz7mxEzHiMRzNoYTcXD";
const GHL_PIPELINE = "muKtKFvxMNIqxHkKrmDt"; // VENDITA PIPELINE: l'unica che si guarda (lead, chiamate, demo, vinte)
// Fasi della VENDITA PIPELINE mostrate in tabella, nell'ordine di GoHighLevel (da NUOVI LEAD a DEMO FISSATA).
// recall = da richiamare (soldi da prendere). I nomi si prendono da GoHighLevel, questi servono di riserva.
// owner: setting = Thomas (fino allo show in discovery), closing = Samuele (discovery, demo, chiusura).
// rank: fin dove è arrivato il lead nel funnel (serve per le percentuali).
const GHL_STAGES = [
  { id: "f852ed7f-e8c1-47ed-93fb-f08c32c28814", name: "NUOVI LEAD", toCall: true, owner: "setting", rank: 0 },
  { id: "499bfa5d-13a7-4ef1-9471-ad90f1177d3f", name: "NR 1", recall: true, owner: "setting", rank: 1 },
  { id: "348bef16-a14d-47d9-b500-89376bf97036", name: "NR 2", recall: true, owner: "setting", rank: 1 },
  { id: "195cae2f-ee26-4f35-a9d4-7ff60ed68ff4", name: "NR 3", recall: true, owner: "setting", rank: 1 },
  { id: "a1ff2013-67fe-4ad2-9d44-bc9e4ead3656", name: "CHIAMATO MA NON POTEVA RICHIAMARE", recall: true, owner: "setting", rank: 1 },
  { id: "dd5a6442-809e-4bc6-adac-cc3fcc6694c5", name: "NO SHOW DISCO", recall: true, owner: "setting", rank: 2 },
  { id: "8068e5d9-d1b9-488c-a9bf-108447133504", name: "DISCO FISSATA", owner: "closing", rank: 3 },
  { id: "79808f73-52c0-4221-a8e0-9caedb29fa41", name: "NO SHOW DEMO", recall: true, owner: "closing", rank: 4 },
  { id: "f529954b-d016-4d25-8269-0b96bfd84b77", name: "DEMO FISSATA", owner: "closing", rank: 5 },
];
// Fasi dei chiusi: CHIUSO VINTO MESE, 5 incarichi presi e CHIUSO 2 contano come chiusi anche se l'opportunità non è segnata won.
// Scontrino medio: vale per i lead aperti senza valore su GoHighLevel. Chi ha avuto l'offerta da 200 € resta a 200.
const SCONTRINO_MEDIO = 2500;
const GHL_WON_STAGE = "13142cf4-d73b-4088-917d-2be4a7364651";
// Fasi dopo la vendita, sulla stessa opportunità: "5 incarichi presi" e "CHIUSO 2" (upsell chiuso).
// Il cliente resta chiuso; i soldi dell'upsell arrivano dalla dashboard ("Chiudi upsell"), non da qui.
const GHL_5INC_STAGE = "5710267f-315b-44b8-9895-4674b933a515";
const GHL_UPSELL_STAGE = "b65e1a5f-39b8-4a99-baa5-ade85325f83a";
const GHL_AFTER_SALE = [GHL_WON_STAGE, GHL_5INC_STAGE, GHL_UPSELL_STAGE];
const STAGE_RANK = Object.fromEntries(GHL_STAGES.map((st) => [st.id, st.rank]));
STAGE_RANK[GHL_WON_STAGE] = 6;
STAGE_RANK[GHL_UPSELL_STAGE] = 6;
STAGE_RANK[GHL_5INC_STAGE] = 6;
// COLD CALL: la pipeline di Thomas. I suoi contatti si contano a parte, non tra i lead delle ads.
const GHL_COLD_PIPELINE = "15edhbr6MppcAMiFaQHI";
// Le fasi si riconoscono dal nome, con la stessa scala delle ads (1 chiamato, 3 disco fissata, 5 demo, 6 chiuso).
function coldRank(name) {
  const n = String(name || "").trim().toLowerCase();
  if (n === "lead") return 0;
  if (/^chiuso/.test(n)) return 6;
  if (/^no show demo/.test(n)) return 4;
  if (/^demo/.test(n)) return 5;
  if (/^no show disco/.test(n)) return 2;
  if (/^(fissato|disco)/.test(n)) return 3;
  if (/^(nr ?\d|non interessato|richiamare)/.test(n)) return 1;
  return null; // PERSO o fase nuova: vale l'ultima fase raggiunta
}
// Contatti di Thomas messi a mano nella VENDITA PIPELINE: da dicembre 2026, senza provenienza Facebook o Instagram.
const COLD_FROM = "2026-12-01";
const isColdInSales = (o) => !String(o.source || "").trim() && !/facebook|instagram/i.test(String(o.name || "") + String((o.contact && o.contact.name) || "")) &&
  ROME_DAY.format(new Date(o.createdAt)) >= COLD_FROM;
// Obiettivi di chiusi per mese e provvigione di Thomas sulle vendite nate dalle sue chiamate.
const GOALS = { "2027-01": { ads: 12, cold: 12 } };
const COLD_FEE = 0.1;
const ROME_MONTH = (iso) => ROME_DAY.format(new Date(iso)).slice(0, 7);

// Fin dove è arrivato ogni lead, salvato nel KV: quando un lead finisce in PERSO o FUORI TARGET
// GoHighLevel non dice più se aveva fatto la discovery o la demo. Si scrive solo quando un lead avanza.
const RANK_KEY = "dash:fasi";
let rankMem = { at: 0, map: null };
async function trackRanks(env, opps, rankNow) {
  const kv = env.ACADEMY_PROGRESS;
  if (!kv) return {};
  try {
    if (!rankMem.map || Date.now() - rankMem.at > 600000) rankMem = { at: Date.now(), map: JSON.parse((await kv.get(RANK_KEY)) || "{}") };
    const ups = {};
    for (const o of opps) {
      const r = rankNow(o);
      if (r != null && r > (rankMem.map[o.id] ?? -1)) ups[o.id] = r;
    }
    if (Object.keys(ups).length) {
      const stored = JSON.parse((await kv.get(RANK_KEY)) || "{}");
      for (const id in ups) if (ups[id] > (stored[id] ?? -1)) stored[id] = ups[id];
      for (const id in rankMem.map) if (rankMem.map[id] > (stored[id] ?? -1)) stored[id] = rankMem.map[id];
      await kv.put(RANK_KEY, JSON.stringify(stored));
      rankMem = { at: Date.now(), map: stored };
    }
  } catch (e) { if (!rankMem.map) rankMem = { at: 0, map: {} }; }
  return rankMem.map;
}

// Giorno in cui ogni contatto delle cold call ha raggiunto un passo (c chiamato, b disco fissata, d disco fatta, e demo).
// Si salva nel KV la prima volta, così resta nel mese giusto anche quando il contatto va avanti.
const COLD_KEY = "dash:cold";
const COLD_STEPS = [["c", 1], ["b", 2], ["d", 4], ["e", 5]];
let coldMem = null;
export function coldSteps(map, id, rank, day) {
  const cur = map[id] || {}, add = {};
  for (const [k, min] of COLD_STEPS) if (rank >= min && !cur[k]) add[k] = day;
  return Object.keys(add).length ? { ...cur, ...add } : null;
}
async function trackCold(env, list) {
  const kv = env.ACADEMY_PROGRESS;
  let map = coldMem;
  try { if (!map) map = kv ? JSON.parse((await kv.get(COLD_KEY)) || "{}") : {}; } catch (e) { map = {}; }
  let changed = false;
  for (const x of list) {
    const up = x.rank == null ? null : coldSteps(map, x.id, x.rank, x.day);
    if (up) { map[x.id] = up; changed = true; }
  }
  if (changed && kv) {
    try {
      const stored = JSON.parse((await kv.get(COLD_KEY)) || "{}");
      for (const id in stored) map[id] = { ...map[id], ...stored[id] };
      await kv.put(COLD_KEY, JSON.stringify(map));
    } catch (e) { return map; } // si riprova alla prossima lettura
  }
  coldMem = map;
  return map;
}
// Numeri delle cold call in un mese: ogni passo conta nel mese in cui è successo.
export function coldMonth(rows, ym) {
  const m = { total: rows.length, toCall: 0, called: 0, discoBooked: 0, discoNoShow: 0, discoDone: 0, demoNoShow: 0, demoDone: 0, closed: 0, cashed: 0 };
  const inM = (d) => !!d && d.startsWith(ym);
  for (const x of rows) {
    if (x.rank === 0) m.toCall++;
    if (inM(x.c)) m.called++;
    if (inM(x.b)) { m.discoBooked++; if (x.rank === 2) m.discoNoShow++; }
    if (inM(x.d)) { m.discoDone++; if (x.rank === 4) m.demoNoShow++; }
    if (inM(x.e)) m.demoDone++;
    if (inM(x.won)) { m.closed++; m.cashed = round2(m.cashed + x.amount); }
  }
  m.fee = round2(m.cashed * COLD_FEE);
  return m;
}

async function ghl(env, path) {
  const r = await fetch(GHL_API + path, {
    headers: { Authorization: `Bearer ${env.GHL_TOKEN}`, Version: "2021-07-28", Accept: "application/json" },
  });
  if (!r.ok) throw new Error(`GoHighLevel ${r.status}`);
  return r.json();
}
const oppSearch = (extra) => `/opportunities/search?location_id=${GHL_LOCATION}${extra}`;
const inPipeline = `&pipeline_id=${GHL_PIPELINE}`;

// Scorre le pagine (100 alla volta, dalla più nuova); stop(opp) dice quando fermarsi.
async function allOpps(env, extra, stop = () => false) {
  const out = [];
  let after = "";
  for (let i = 0; i < 30; i++) {
    const d = await ghl(env, oppSearch(`${extra}&limit=100${after}`));
    const list = d.opportunities || [];
    out.push(...list);
    const last = list[list.length - 1];
    if (!last || !d.meta || !d.meta.nextPage || stop(last)) break;
    after = `&startAfter=${d.meta.startAfter}&startAfterId=${d.meta.startAfterId}`;
  }
  return out;
}

// Risposte tenute 20 secondi (venditori e nomi delle fasi un'ora): TV e PC aggiornano spesso e GoHighLevel ha dei limiti.
let ghlCache = { at: 0, data: null };
let ghlUsers = { at: 0, map: {} };
let ghlStageNames = { at: 0, map: {}, order: [], cold: {} };

async function readGHL(env) {
  if (ghlCache.data && Date.now() - ghlCache.at < 20000) return ghlCache.data;
  const usersP = Date.now() - ghlUsers.at < 3600000 ? Promise.resolve(ghlUsers.map)
    : ghl(env, `/users/?locationId=${GHL_LOCATION}`).then((d) => {
      const map = {};
      for (const u of d.users || []) map[u.id] = titleCase(String(u.firstName || u.name || "").trim());
      ghlUsers = { at: Date.now(), map };
      return map;
    }).catch(() => ghlUsers.map);
  const namesP = Date.now() - ghlStageNames.at < 3600000 ? Promise.resolve(ghlStageNames.map)
    : ghl(env, `/opportunities/pipelines?locationId=${GHL_LOCATION}`).then((d) => {
      const map = {}, order = [], cold = {};
      for (const p of d.pipelines || []) if (p.id === GHL_COLD_PIPELINE) for (const st of p.stages || []) cold[st.id] = String(st.name || "").trim();
      for (const p of d.pipelines || []) if (p.id === GHL_PIPELINE) {
        for (const st of [...(p.stages || [])].sort((a, b) => (a.position || 0) - (b.position || 0))) {
          map[st.id] = String(st.name || "").trim(); order.push(st.id);
        }
      }
      ghlStageNames = { at: Date.now(), map, order, cold };
      return map;
    }).catch(() => ghlStageNames.map);
  // Tutta la VENDITA PIPELINE in una lettura: da qui lead per giorno, vinte e tabella delle fasi.
  // Le altre pipeline non si guardano: un cliente spostato in "Clienti Attivi pro" esce dai conti.
  // La COLD CALL si legge a parte: se non risponde, il resto della dashboard funziona lo stesso.
  const [opps, users, stageNames, coldOpps] = await Promise.all([allOpps(env, inPipeline), usersP, namesP,
    allOpps(env, `&pipeline_id=${GHL_COLD_PIPELINE}`).catch(() => null)]);
  const who = (o) => String((o.contact && o.contact.name) || o.name || "").trim().slice(0, 80);
  const now = Date.now();

  // Lead arrivati: opportunità per giorno di creazione (ora di Roma). Gli upsell non sono lead nuovi.
  const isUpsell = () => false; // gli upsell non sono più opportunità nuove: si segnano in dashboard
  const leadsByDay = {};
  for (const o of opps) {
    if (isUpsell(o) || isColdInSales(o)) continue;
    const day = ROME_DAY.format(new Date(o.createdAt));
    leadsByDay[day] = (leadsByDay[day] || 0) + 1;
  }

  // Incassato: opportunità vinte (status won) oppure aperte in CHIUSO VINTO MESE o UP SELL,
  // al giorno in cui sono diventate vinte (o sono entrate in quella fase).
  const isClosed = (o) => o.status === "won" || (o.status === "open" && (GHL_AFTER_SALE.includes(o.pipelineStageId) || coldRank(ghlStageNames.cold[o.pipelineStageId]) === 6));
  const wonByDay = {};
  const closedClients = [];
  for (const o of [...opps, ...(coldOpps || [])]) {
    if (!isClosed(o)) continue;
    const at = (o.status === "won" ? o.lastStatusChangeAt : o.lastStageChangeAt) || o.updatedAt || o.createdAt;
    const w = { id: String(o.id), name: who(o), amount: num(Number(o.monetaryValue) || 0), ts: Date.parse(at) || 0, day: ROME_DAY.format(new Date(at)),
      seller: (users[o.assignedTo] || "").slice(0, 30), upsell: isUpsell(o), leadMonth: ROME_MONTH(o.createdAt) };
    (wonByDay[w.day] = wonByDay[w.day] || []).push(w);
    if (!w.upsell) closedClients.push({ oppId: w.id, contactId: String(o.contactId || (o.contact && o.contact.id) || ""), nome: w.name, agenzia: txt(o.contact && o.contact.companyName, 80), telefono: txt(o.contact && o.contact.phone, 30), day: w.day, amount: w.amount, seller: w.seller });
  }
  for (const d in wonByDay) wonByDay[d].sort((a, b) => a.ts - b.ts);

  // Funnel per mese di arrivo del lead: fin dove è arrivato ognuno (rank), chiusi e incassato da quei lead.
  const rankNow = (o) => (isClosed(o) ? 6 : STAGE_RANK[o.pipelineStageId] ?? null);
  const stored = await trackRanks(env, opps, rankNow);
  const cohorts = {};
  for (const o of opps) {
    if (isUpsell(o) || isColdInSales(o)) continue;
    const ym = ROME_MONTH(o.createdAt);
    const c = cohorts[ym] || (cohorts[ym] = { leads: 0, discoBooked: 0, discoNoShow: 0, discoDone: 0, demoNoShow: 0, demoDone: 0, closed: 0, cashed: 0, unknown: 0 });
    c.leads++;
    const now0 = rankNow(o), was = stored[o.id];
    const r = now0 == null ? (was ?? null) : Math.max(now0, was ?? -1);
    if (r == null) { c.unknown++; continue; }
    if (r >= 2) c.discoBooked++;
    if (r === 2) c.discoNoShow++;
    if (r >= 4) c.discoDone++;
    if (r === 4) c.demoNoShow++;
    if (r >= 5) c.demoDone++;
    if (isClosed(o)) { c.closed++; c.cashed = round2(c.cashed + num(Number(o.monetaryValue) || 0)); }
  }

  // Cold call: la pipeline di Thomas più i suoi contatti già messi nella VENDITA PIPELINE.
  let cold = null;
  if (coldOpps && Object.keys(ghlStageNames.cold).length) {
    const mine = [...coldOpps.map((o) => ({ o, now: isClosed(o) ? 6 : coldRank(ghlStageNames.cold[o.pipelineStageId]) })),
      ...opps.filter(isColdInSales).map((o) => ({ o, now: rankNow(o) ?? stored[o.id] ?? null }))];
    const dayOf = (o) => ROME_DAY.format(new Date(o.lastStageChangeAt || o.updatedAt || o.createdAt));
    const steps = await trackCold(env, mine.map(({ o, now: rk }) => ({ id: String(o.id), rank: rk, day: dayOf(o) })));
    cold = mine.map(({ o, now: rk }) => ({ ...(steps[o.id] || {}), rank: rk, amount: num(Number(o.monetaryValue) || 0),
      won: isClosed(o) ? ROME_DAY.format(new Date((o.status === "won" ? o.lastStatusChangeAt : o.lastStageChangeAt) || o.updatedAt || o.createdAt)) : "" }));
  }

  // Tabella delle fasi: quanti lead e quanti soldi in ogni fase, con chi c'è dentro.
  const stages = GHL_STAGES.map((st) => {
    const inStage = opps.filter((o) => o.pipelineStageId === st.id && o.status === "open");
    const items = inStage.map((o) => {
      const since = Date.parse(o.lastStageChangeAt || o.updatedAt || o.createdAt) || now;
      return { name: who(o), seller: (users[o.assignedTo] || "").slice(0, 30), value: num(Number(o.monetaryValue) || 0) || SCONTRINO_MEDIO, days: Math.max(0, Math.floor((now - since) / 86400000)) };
    }).sort((a, b) => a.days - b.days);
    return {
      id: st.id, name: stageNames[st.id] || st.name, recall: !!st.recall, toCall: !!st.toCall, owner: st.owner,
      count: items.length, value: round2(items.reduce((s2, x) => s2 + x.value, 0)), items: items.slice(0, 150),
    };
  });
  const recall = stages.filter((st) => st.recall);
  // Tabellone della pipeline: una scheda per ogni opportunità, nella fase in cui è su GoHighLevel.
  const board = opps.map((o) => ({
    id: String(o.id), nome: who(o), tel: String((o.contact && o.contact.phone) || "").slice(0, 30),
    stage: o.pipelineStageId, status: o.status, value: num(Number(o.monetaryValue) || 0),
    seller: (users[o.assignedTo] || "").slice(0, 30), source: String(o.source || "").slice(0, 40),
    since: Math.max(0, Math.floor((now - (Date.parse(o.lastStageChangeAt || o.updatedAt || o.createdAt) || now)) / 86400000)),
    created: ROME_DAY.format(new Date(o.createdAt)),
  }));
  const data = {
    board, stageOrder: ghlStageNames.order.length ? ghlStageNames.order : null, stageNames,
    leadsByDay, wonByDay, stages, cohorts, closedClients, cold,
    toCall: stages.filter((st) => st.toCall).reduce((a, st) => a + st.count, 0),
    toRecall: recall.reduce((a, st) => a + st.count, 0),
    recallValue: round2(recall.reduce((a, st) => a + st.value, 0)),
  };
  ghlCache = { at: Date.now(), data };
  return data;
}

// Spesa ads Facebook dall'Ad Manager di GoHighLevel, giorno per giorno, con i lead che Facebook
// attribuisce alle ads (conversions). Tenuta 5 minuti: Facebook aggiorna questi numeri lentamente.
let adsCache = {};
async function readAds(env, from, to) {
  const key = from + "|" + to, hit = adsCache[key];
  if (hit && Date.now() - hit.at < 300000) return hit.data;
  const d = await ghl(env, `/ad-publishing/facebook/reporting?locationId=${GHL_LOCATION}&groupBy=day&startDate=${from}&endDate=${to}&type=AD_MANAGER&fields=spend,conversions,clicks,impressions`);
  const byDay = {};
  for (const g of d.grouped || []) {
    if (!DATE_RE.test(g.dateStart || "")) continue;
    byDay[g.dateStart] = { spend: num(Number(g.spend)), leads: Number(g.conversions) || 0 };
  }
  if (Object.keys(adsCache).length > 24) adsCache = {};
  adsCache[key] = { at: Date.now(), data: byDay };
  return byDay;
}

function monthPayload(ym, today, g, ads) {
  const nDays = daysInMonth(ym);
  const dates = Array.from({ length: nDays }, (_, i) => `${ym}-${pad2(i + 1)}`);
  const todayYm = today.slice(0, 7);
  const upTo = ym === todayYm ? Number(today.slice(8, 10)) : ym > todayYm ? 0 : nDays;
  const pastDates = dates.slice(0, upTo);
  const yesterday = addDays(today, -1);

  const wonOn = (d) => (g && g.wonByDay[d]) || [];
  const cashedOn = (d) => round2(wonOn(d).reduce((s, c) => s + c.amount, 0));
  const leadsOn = (d) => (g ? g.leadsByDay[d] || 0 : 0);

  const cashed = round2(pastDates.reduce((s, d) => s + cashedOn(d), 0));
  const clients = pastDates.reduce((s, d) => s + wonOn(d).filter((w) => !w.upsell).length, 0);
  const leads = pastDates.reduce((s, d) => s + leadsOn(d), 0);
  const adsSpend = ads ? round2(pastDates.reduce((s, d) => s + (ads[d] ? ads[d].spend : 0), 0)) : 0;
  const adsLeads = ads ? pastDates.reduce((s, d) => s + (ads[d] ? ads[d].leads : 0), 0) : null;
  const cohort = (g && g.cohorts[ym]) || { leads: 0, discoBooked: 0, discoNoShow: 0, discoDone: 0, demoNoShow: 0, demoDone: 0, closed: 0, cashed: 0, unknown: 0 };

  // Proiezione: incassato finora / giorni passati x giorni del mese.
  let projection = null, projectionNote = null;
  if (ym === todayYm) {
    if (upTo < 3) projectionNote = "La proiezione parte dal 3 del mese";
    else if (cashed <= 0) projectionNote = "Nessun incasso ancora questo mese";
    else projection = round2((cashed / upTo) * nDays);
  }

  return {
    today,
    todayData: {
      clients: wonOn(today),
      cashed: cashedOn(today),
      leads: leadsOn(today),
      toCall: g ? g.toCall : null,
      toRecall: g ? g.toRecall : null,
      recallValue: g ? g.recallValue : null,
    },
    yesterday: { cashed: cashedOn(yesterday), leads: leadsOn(yesterday) },
    series: dates.map((d, i) => ({ date: d, d: i + 1, today: d === today, future: d > today, cashed: cashedOn(d), leads: leadsOn(d) })),
    month: {
      ym, label: MONTH_LABEL.format(new Date(ym + "-01T12:00:00Z")),
      daysInMonth: nDays, elapsed: upTo,
      cashed, clients, leads, adsSpend, adsLeads, adsOk: !!ads,
      won: pastDates.flatMap((d) => wonOn(d).map((w) => ({ ...w, day: d }))).sort((a, b) => b.ts - a.ts),
      cpl: adsLeads > 0 && adsSpend > 0 ? round2(adsSpend / adsLeads) : null,
      // CAC e ritorno: solo i clienti nati da lead arrivati in questo mese, chiusi quando vuoi.
      cohortClients: cohort.closed, cohortCashed: cohort.cashed,
      cac: cohort.closed > 0 && adsSpend > 0 ? round2(adsSpend / cohort.closed) : null,
      roas: adsSpend > 0 ? round2(cohort.cashed / adsSpend) : null,
      projection, projectionNote,
      isCurrent: ym === todayYm, isFuture: ym > todayYm,
    },
    stages: g ? g.stages : null,
    funnel: g ? cohort : null,
    cold: g && g.cold ? coldMonth(g.cold, ym) : null,
    goals: GOALS[ym] || null,
    ok: !!g,
  };
}

async function payload(ym, today, env) {
  if (!env.GHL_TOKEN) return monthPayload(ym, today, null, null);
  const lastDay = `${ym}-${pad2(daysInMonth(ym))}`;
  const [g0, ads, clienti] = await Promise.all([
    readGHL(env).catch(() => null),
    `${ym}-01` <= today ? readAds(env, `${ym}-01`, lastDay < today ? lastDay : today).catch(() => null) : null,
    clientiList(env).catch(() => []),
  ]);
  let g = g0;
  const ups = upsellIncassi(clienti);
  if (g && ups.length) {
    const wonByDay = { ...g.wonByDay };
    for (const u of ups) wonByDay[u.day] = [...(wonByDay[u.day] || []), u].sort((a, b) => a.ts - b.ts);
    g = { ...g, wonByDay };
  }
  return monthPayload(ym, today, g, ads);
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

function html(body) {
  return new Response(body, {
    headers: { "Content-Type": "text/html;charset=UTF-8", "Cache-Control": "no-store" },
  });
}

const BASE_HEAD = `<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex">
<meta name="theme-color" content="#2b2a25">
<link rel="icon" type="image/png" href="/assets/img/logo.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&family=Instrument+Serif:ital@0;1&display=swap" rel="stylesheet">`;

// Palette presa dai colori reali del quadro (campionati dall'immagine): grigi caldi del cielo in
// tempesta, terra d'ombra delle rocce, ruggine del mantello, oro dei galloni, avorio del cavallo.
const GLASS_CSS = `
  :root {
    --storm: #2b2a25;
    --earth: #1c1a16;
    --night: #14130f;
    --rust: #96482f;
    --gold: #b98318;
    --bone: #ece6da;
    --bone-2: rgba(236,230,218,0.70);
    --bone-3: rgba(236,230,218,0.48);
    --good: #6fdc9a;
    --bad: #ff8a80;
    --sans: "Geist", -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, sans-serif;
    --serif: "Instrument Serif", "Iowan Old Style", Georgia, serif;
    --r-xl: 30px;
    --r-lg: 22px;
    --r-md: 14px;
  }
  * { box-sizing: border-box; }
  /* Sfondo: livelli di misura fissa (non dipendono da quanto è lunga la pagina, così scorrendo o
     aggiungendo righe i colori non si spostano). Niente livelli "fixed" o in fusione: davano lampi. */
  html {
    overflow-x: clip;
    min-height: 100%;
    background-color: var(--night);
    /* Più colori del quadro, sfumati uno nell'altro: grigio-oliva del cielo, oro dei galloni,
       ruggine e rosso del mantello, terra d'ombra delle rocce, un velo avorio del cavallo. */
    background-image:
      url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='200' height='200'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/><feColorMatrix type='saturate' values='0'/></filter><rect width='100%' height='100%' filter='url(%23n)' opacity='0.045'/></svg>"),
      radial-gradient(1000px 740px at 90% 250px, rgba(192,72,40,0.55), rgba(192,72,40,0) 68%),
      radial-gradient(940px 640px at 46% -140px, rgba(200,148,58,0.44), rgba(200,148,58,0) 70%),
      radial-gradient(1000px 780px at -6% 60px, rgba(134,134,114,0.50), rgba(134,134,114,0) 70%),
      radial-gradient(680px 440px at 30% 330px, rgba(226,214,190,0.09), rgba(226,214,190,0) 70%),
      radial-gradient(920px 780px at 12% 820px, rgba(156,52,34,0.44), rgba(156,52,34,0) 70%),
      radial-gradient(1000px 760px at 64% 1080px, rgba(112,114,86,0.36), rgba(112,114,86,0) 70%),
      radial-gradient(820px 620px at 98% 1260px, rgba(196,142,58,0.26), rgba(196,142,58,0) 70%),
      radial-gradient(1100px 820px at -4% 1420px, rgba(128,100,70,0.42), rgba(128,100,70,0) 70%),
      linear-gradient(175deg, #2c2a24 0px, #1f1c17 700px, #17140f 1500px);
    background-repeat: repeat, no-repeat, no-repeat, no-repeat, no-repeat, no-repeat, no-repeat, no-repeat, no-repeat, no-repeat;
    background-size: 200px 200px, auto, auto, auto, auto, auto, auto, auto, auto, 100% 1500px;
  }
  body { margin: 0; color: var(--bone); font-family: var(--sans); font-size: 15px; line-height: 1.45; -webkit-font-smoothing: antialiased; -webkit-text-size-adjust: 100%; text-size-adjust: 100%; background: transparent; overflow-x: hidden; max-width: 100vw; }
  .num { font-variant-numeric: tabular-nums; font-feature-settings: "tnum" 1, "ss01" 1; }

  /* Napoleone: posizionato dallo script accanto allo spazio libero (cavallo compreso); sfuma a
     sinistra e in basso nel gradiente della pagina. */
  .napo { position: absolute; top: 0; right: 0; height: 520px; width: 882px; z-index: -1; pointer-events: none;
    background: url(/assets/img/napoleone.jpg) center / cover no-repeat;
    filter: saturate(1.04) contrast(1.04) brightness(0.97);
    -webkit-mask-image: linear-gradient(90deg, transparent 0%, rgba(0,0,0,0.45) 12%, #000 27%), linear-gradient(180deg, #000 48%, rgba(0,0,0,0.62) 68%, rgba(0,0,0,0.22) 86%, transparent 100%);
    -webkit-mask-composite: source-in;
    mask-image: linear-gradient(90deg, transparent 0%, rgba(0,0,0,0.45) 12%, #000 27%), linear-gradient(180deg, #000 48%, rgba(0,0,0,0.62) 68%, rgba(0,0,0,0.22) 86%, transparent 100%);
    mask-composite: intersect; }
  /* Contenitore che taglia la foto sul bordo destro: senza, la pagina si allargherebbe e scivolerebbe di lato. */
  .napo-clip { position: absolute; top: 0; left: 0; width: 100%; height: 600px; overflow: hidden; z-index: -1; pointer-events: none; }
  .napo-clip .napo { z-index: auto; }

  /* Vetro: base quasi trasparente, bordo che si accende negli angoli, riflesso in alto, ombra doppia */
  .glass { position: relative; isolation: isolate; border-radius: var(--r-xl);
    background: linear-gradient(180deg, rgba(255,255,255,0.085) 0%, rgba(255,255,255,0.035) 38%, rgba(255,255,255,0.02) 100%), rgba(22,20,17,0.40);
    -webkit-backdrop-filter: blur(32px) saturate(1.6);
    backdrop-filter: blur(32px) saturate(1.6);
    box-shadow:
      inset 0 1px 0 rgba(255,255,255,0.16),
      inset 0 22px 34px -26px rgba(255,255,255,0.20),
      inset 0 -18px 30px -28px rgba(0,0,0,0.45),
      0 1px 1px rgba(0,0,0,0.18),
      0 10px 22px -12px rgba(0,0,0,0.40),
      0 34px 70px -34px rgba(0,0,0,0.65); }
  .glass::before { content: ""; position: absolute; inset: 0; border-radius: inherit; padding: 1px; pointer-events: none; z-index: 2;
    background: linear-gradient(140deg, rgba(255,255,255,0.62) 0%, rgba(255,255,255,0.16) 16%, rgba(255,255,255,0.04) 40%, rgba(255,255,255,0.03) 62%, rgba(255,255,255,0.14) 84%, rgba(255,255,255,0.42) 100%);
    -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); -webkit-mask-composite: xor;
    mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0); }
  .glass::after { content: ""; position: absolute; inset: 0; border-radius: inherit; pointer-events: none; z-index: -1;
    background: radial-gradient(120% 80% at 10% -30%, rgba(255,255,255,0.13), rgba(255,255,255,0) 52%), radial-gradient(90% 70% at 100% 130%, rgba(255,255,255,0.05), rgba(255,255,255,0) 60%); }
  .well { background: rgba(0,0,0,0.16); border-radius: var(--r-md); box-shadow: inset 0 1px 1px rgba(0,0,0,0.25), inset 0 -1px 0 rgba(255,255,255,0.06); }
`;

function loginPage(error, tv = false, next = DASH_PATH) {
  return `<!DOCTYPE html>
<html lang="it">
<head>
${BASE_HEAD}
<title>Accedi alla dashboard</title>
<style>
${GLASS_CSS}
  body { min-height: 100vh; display: grid; place-items: center; padding: 16px; }
  .napo { height: 82vh; width: calc(82vh * 582 / 343); height: 82svh; width: calc(82svh * 582 / 343); }
  form { width: 100%; max-width: 380px; padding: 34px 28px 28px; text-align: center; }
  @media (min-width: 900px) { body { place-items: center start; padding-left: 9vw; } }
  img.logo { height: 30px; margin: 0 auto 22px; display: block; }
  h1 { font-family: var(--serif); font-weight: 400; font-size: 2.6rem; line-height: 1; letter-spacing: -0.01em; margin: 0 0 24px; }
  input { width: 100%; padding: 15px 16px; font: inherit; font-size: 1.05rem; color: var(--bone); border: 0; margin-bottom: 14px; text-align: center; outline: none; }
  input:focus-visible { box-shadow: inset 0 1px 1px rgba(0,0,0,0.25), 0 0 0 2px rgba(236,230,218,0.5); }
  button { width: 100%; padding: 15px; font: inherit; font-size: 1rem; font-weight: 600; background: var(--bone); color: #14181e; border: 0; border-radius: 999px; cursor: pointer; }
  button:focus-visible { outline: 2px solid var(--bone); outline-offset: 3px; }
  .err { color: var(--bad); margin: -8px 0 16px; }
</style>
</head>
<body>
<div class="napo" aria-hidden="true"></div>
<form class="glass" method="POST" action="${DASH_PATH}/login${next === CLI_PATH ? "?next=clienti" : ""}">
  <img class="logo" src="/assets/img/logo.png" alt="Vendita Uno">
  <h1>Conquistiamo.</h1>
  ${error ? `<p class="err">${error}</p>` : ""}
  <input class="well" type="password" name="password" placeholder="Password" required autofocus autocomplete="current-password" aria-label="Password">
  <button type="submit">Entra</button>
</form>
</body>
</html>`;
}

// tv = true: solo visualizzazione, tutto in uno schermo. tv = false: pagina del PC con i moduli.
function dashboardPage(tv) {
  return `<!DOCTYPE html>
<html lang="it">
<head>
${BASE_HEAD}
<title>${tv ? "Vendita Uno in TV" : "Dashboard Vendita Uno"}</title>
<style>
${GLASS_CSS}
  :root { --pad: clamp(14px, 2vw, 40px); --gap: clamp(12px, 1.15vw, 22px); }
  .layout { display: grid; gap: var(--gap); padding: var(--pad); max-width: 1680px; margin: 0 auto;
    grid-template-columns: minmax(0, 1.05fr) minmax(0, 1.05fr) minmax(0, 1fr);
    grid-template-areas: "top top hole" "tiles tiles hole" "chart chart side" "pipe funnel side"; }
  .top { grid-area: top; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 16px; min-height: 48px; }
  .tiles { grid-area: tiles; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--gap); }
  .hole { grid-area: hole; position: relative; display: flex; align-items: flex-end; padding: 0 0 6px 6px; min-height: 240px; }
  .chart-card { grid-area: chart; }
  .pipe-card { grid-area: side; }
  .side { grid-area: pipe; min-width: 0; }
  .funnel-card { grid-area: funnel; }

  /* Testata */
  .top img { height: 28px; display: block; }
  .when { display: flex; align-items: center; gap: 14px; padding: 7px 8px 7px 18px; border-radius: 999px; max-width: 100%; margin-left: auto; }
  .when .d { font-family: var(--serif); font-size: 1.35rem; line-height: 1; }
  .when .clock { font-weight: 600; font-size: 1rem; padding: 7px 13px; border-radius: 999px; }
  .alert { display: none; color: #fff; background: rgba(255,90,80,0.22); box-shadow: inset 0 0 0 1px rgba(255,138,128,0.55); border-radius: 999px; padding: 7px 13px; font-size: 0.85rem; font-weight: 600; }
  .alert.on { display: inline-flex; }

  /* Il buco su Napoleone */
  .motto { font-family: var(--serif); font-style: italic; font-size: clamp(2.6rem, 3.7vw, 4.6rem); line-height: 0.95; letter-spacing: -0.01em; color: var(--bone);
    text-shadow: 0 2px 4px rgba(0,0,0,0.35), 0 10px 40px rgba(0,0,0,0.65); }

  /* Tessere */
  .tile { padding: 20px 22px 18px; display: flex; flex-direction: column; min-width: 0; }
  .tile h3, .card h2 { margin: 0; font-size: 0.95rem; font-weight: 500; color: var(--bone-2); letter-spacing: 0; }
  .tile .big { font-size: clamp(2rem, 2.65vw, 3.3rem); font-weight: 600; letter-spacing: -0.035em; line-height: 1; margin: 14px 0 14px; white-space: nowrap; }
  .tile .sub { margin-top: auto; display: flex; flex-wrap: wrap; gap: 6px 14px; align-items: center; color: var(--bone-2); font-size: 0.9rem; }
  .tile .sub b { color: var(--bone); font-weight: 600; }
  .hero { grid-column: 1 / -1; flex-direction: row; align-items: flex-end; justify-content: space-between; gap: 20px; padding: 22px 26px 22px; border-radius: 34px; }
  .hero .big { font-size: clamp(3.2rem, 5.6vw, 7rem); letter-spacing: -0.045em; margin: 10px 0 0; }
  .hero .side-stats { display: flex; flex-direction: column; align-items: flex-end; gap: 10px; padding-bottom: 6px; text-align: right; }
  .stat { font-size: 1rem; color: var(--bone-2); }
  .stat b { color: var(--bone); font-weight: 600; font-size: 1.25rem; }
  .up { color: var(--good); }
  .down { color: var(--bad); }
  .chip { display: inline-flex; align-items: center; gap: 8px; padding: 6px 12px 6px 10px; border-radius: 999px; font-weight: 600; color: var(--bone); background: rgba(255,255,255,0.07); box-shadow: inset 0 0 0 1px rgba(255,255,255,0.12); }
  .chip i { width: 8px; height: 8px; border-radius: 50%; background: var(--bad); box-shadow: 0 0 0 3px rgba(255,138,128,0.18); }
  .chip.ok i { background: var(--good); box-shadow: 0 0 0 3px rgba(111,220,154,0.18); }
  .chip.warn i { background: #f2c14e; box-shadow: 0 0 0 3px rgba(242,193,78,0.18); }

  /* Schede grandi */
  .card { padding: 20px 22px 18px; display: flex; flex-direction: column; min-width: 0; min-height: 0; }
  .card-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; margin-bottom: 12px; }
  .card h2 { color: var(--bone); font-size: 1.05rem; font-weight: 600; }
  .card .meta { color: var(--bone-3); font-size: 0.88rem; margin-top: 3px; }
  .counts { display: flex; gap: 8px; flex: none; }
  .count { padding: 6px 12px; border-radius: 999px; font-size: 0.88rem; color: var(--bone-2); background: rgba(255,255,255,0.06); box-shadow: inset 0 0 0 1px rgba(255,255,255,0.10); }
  .count b { color: var(--bone); font-weight: 600; }

  .monthnav { display: flex; align-items: center; gap: 4px; padding: 4px; border-radius: 999px; flex: none; }
  .monthnav button { width: 32px; height: 32px; border-radius: 50%; border: 0; background: transparent; color: var(--bone); font-size: 1.15rem; cursor: pointer; display: grid; place-items: center; }
  .monthnav button:hover:not(:disabled) { background: rgba(255,255,255,0.10); }
  .monthnav button:focus-visible { outline: 2px solid var(--bone); outline-offset: 1px; }
  .monthnav button:disabled { opacity: 0.28; cursor: default; }
  .monthnav .lbl { font-weight: 600; min-width: 8.5em; text-align: center; font-size: 0.92rem; }

  .chart { position: relative; flex: 1; min-height: 240px; }
  .chart svg { display: block; overflow: visible; }
  .chart .grid { stroke: rgba(236,230,218,0.09); stroke-width: 1; }
  .chart .axis { fill: var(--bone-3); font-size: 11px; font-family: var(--sans); }
  .chart .axis.today { fill: var(--bone); font-weight: 600; }
  .chart .val { fill: var(--bone); font-size: 12px; font-weight: 600; font-family: var(--sans); }
  .chart .bar { fill: var(--gold); transition: opacity .15s; }
  .chart .bar.is-today { fill: #cf9726; }
  .chart.hovering .bar { opacity: 0.4; }
  .chart.hovering .bar.hot { opacity: 1; }
  .chart .hit { fill: transparent; }
  .chart .empty { position: absolute; inset: 0; display: grid; place-items: center; color: var(--bone-3); text-align: center; padding: 0 20px; }
  .tip { position: absolute; pointer-events: none; transform: translate(-50%, calc(-100% - 12px)); padding: 8px 12px; border-radius: var(--r-md); font-size: 0.85rem; white-space: nowrap; opacity: 0; transition: opacity .12s;
    background: rgba(30,28,24,0.78); -webkit-backdrop-filter: blur(16px) saturate(1.6); backdrop-filter: blur(16px) saturate(1.6); box-shadow: inset 0 0 0 1px rgba(255,255,255,0.14), 0 10px 24px -10px rgba(0,0,0,0.6); }
  .tip.on { opacity: 1; }
  .tip b { display: block; font-size: 1rem; font-weight: 600; }
  .tip span { color: var(--bone-3); }

  /* Tabella della pipeline */
  .table { display: flex; flex-direction: column; min-height: 0; overflow: hidden; flex: 1; }
  .tr { display: grid; grid-template-columns: minmax(0, 1fr) 4.5rem 7rem; gap: 14px; align-items: center; padding: 10px 14px; }
  .thead { color: var(--bone-3); font-size: 0.82rem; padding-top: 0; padding-bottom: 8px; }
  .tbody { display: flex; flex-direction: column; gap: 4px; overflow-y: auto; min-height: 0; }
  .tbody .tr { border-radius: var(--r-md); }
  .tbody .tr:nth-child(odd) { background: rgba(255,255,255,0.035); }
  .tr .n { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .tr .v, .tr .w { text-align: right; color: var(--bone-2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .srow .v, .srow .w { color: var(--bone); font-weight: 600; }
  .srow .n { white-space: normal; overflow-wrap: anywhere; line-height: 1.25; }
  .srow.recall .n::before { content: ""; display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: #f2c14e; margin-right: 9px; vertical-align: 1px; box-shadow: 0 0 0 3px rgba(242,193,78,0.16); }
  body.pc .srow { cursor: pointer; }
  body.pc .srow:hover { background: rgba(255,255,255,0.07); }
  .srow:focus-visible { outline: 2px solid var(--bone); outline-offset: -2px; }
  .srow.open { background: rgba(255,255,255,0.08); }
  .people { display: flex; flex-direction: column; gap: 2px; margin: 2px 0 8px 18px; }
  .person { display: grid; grid-template-columns: minmax(0, 1fr) 6rem 6.5rem 5.5rem; gap: 12px; padding: 7px 12px; border-radius: 10px; font-size: 0.88rem; background: rgba(0,0,0,0.14); }
  .person .pn { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; }
  .person .ps, .person .pd { color: var(--bone-3); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .person .pv { text-align: right; color: var(--bone-2); }
  .money-chip { flex: none; padding: 7px 14px; border-radius: 999px; color: #f6d27a; background: rgba(242,193,78,0.12); box-shadow: inset 0 0 0 1px rgba(242,193,78,0.35); font-size: 0.92rem; }
  .money-chip:empty { display: none; }
  .tgroup { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 10px; padding: 8px 14px 2px; color: var(--bone-3); font-size: 0.78rem; }
  .tgroup .o { letter-spacing: 0.04em; text-transform: uppercase; }
  .tgroup .r { white-space: nowrap; }
  .tgroup b { color: #f6d27a; font-weight: 600; }
  body.tv .tgroup { padding-top: 4px; padding-bottom: 0; }

  /* Funnel del mese */
  .funnel { display: flex; flex-direction: column; gap: 3px; flex: 1; min-height: 0; }
  .fowner { font-size: 0.74rem; letter-spacing: 0.04em; text-transform: uppercase; color: var(--bone-3); padding: 6px 12px 2px; }
  .fowner:first-child { padding-top: 0; }
  .fstep { display: grid; grid-template-columns: minmax(0, 1fr) 3rem 8.2rem minmax(0, 6.5rem); gap: 10px; align-items: center; padding: 7px 12px; border-radius: var(--r-md); background: rgba(255,255,255,0.035); }
  .fstep .l { color: var(--bone); font-weight: 600; font-size: 0.92rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .fstep .n { font-size: 1.15rem; font-weight: 600; color: var(--bone); text-align: right; }
  .fstep .p { justify-self: start; font-size: 0.8rem; font-weight: 600; padding: 2px 9px; border-radius: 999px; background: rgba(255,255,255,0.08); color: var(--bone); white-space: nowrap; }
  .fstep .p:empty { display: none; }
  .fstep .p.hi { background: rgba(111,220,154,0.16); color: #9fe8bb; }
  .fstep .p.lo { background: rgba(255,138,128,0.16); color: #ffb2aa; }
  .fstep .s { font-size: 0.8rem; color: var(--bone-3); text-align: right; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .funnel-card { container-type: inline-size; }
  @container (max-width: 540px) {
    .fstep { grid-template-columns: minmax(0, 1fr) 2.4rem 7.6rem; gap: 2px 8px; padding: 8px 10px; }
    .fstep .s { grid-column: 1 / -1; text-align: left; }
    .fstep .s:empty { display: none; }
  }
  body.tv .fstep { padding-top: 4px; padding-bottom: 4px; line-height: 1.2; }
  body.tv .funnel-card .card-head { margin-bottom: 6px; }
  body.tv .fowner { padding-top: 3px; padding-bottom: 1px; }
  .tag-up { font-size: 0.7rem; font-weight: 600; padding: 1px 7px; border-radius: 999px; background: rgba(242,193,78,0.16); color: #f6d27a; margin-left: 6px; vertical-align: 1px; }
  .pipe-card .card-head { flex-wrap: wrap; }
  .pipe-card .card-head .meta { white-space: nowrap; }
  .money-chip b { font-size: 1.1rem; }
  .table .none { color: var(--bone-3); padding: 18px 14px; }

  /* Clienti di oggi */
  .side { display: flex; flex-direction: column; }
  .clickable { cursor: pointer; }
  .clickable:focus-visible { outline: 2px solid var(--bone); outline-offset: 3px; }
  .seg { display: flex; gap: 2px; padding: 3px; border-radius: 999px; flex: none; }
  .seg button { border: 0; background: transparent; color: var(--bone-2); font: inherit; font-size: 0.85rem; font-weight: 600; padding: 6px 12px; border-radius: 999px; cursor: pointer; }
  .seg button.on { background: rgba(255,255,255,0.12); color: var(--bone); box-shadow: inset 0 0 0 1px rgba(255,255,255,0.14); }
  .seg button:focus-visible { outline: 2px solid var(--bone); outline-offset: 1px; }
  .cl .day { color: var(--bone-2); }
  .chart .bar.picked { fill: #e3ad3a; }
  .clients { display: flex; flex-direction: column; gap: 8px; overflow-y: auto; min-height: 0; flex: 1; }
  .cl { display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-radius: var(--r-lg); background: rgba(255,255,255,0.045); box-shadow: inset 0 0 0 1px rgba(255,255,255,0.08); }
  .cl .av { width: 38px; height: 38px; flex: none; border-radius: 50%; display: grid; place-items: center; font-weight: 700; color: #241a06;
    background: radial-gradient(120% 120% at 30% 20%, #f3d58c, #b98318 70%); box-shadow: inset 0 1px 0 rgba(255,255,255,0.5); }
  .cl .who { flex: 1; min-width: 0; }
  .cl .name { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .cl .time { color: var(--bone-3); font-size: 0.8rem; }
  .cl .amt { font-weight: 600; font-size: 1.05rem; }
  .cl .seller { color: var(--bone-3); }
  .cl.new { animation: newcl 1.6s ease-out; }
  @keyframes newcl { 0% { box-shadow: inset 0 0 0 1px rgba(243,213,140,0.9), 0 0 30px rgba(243,213,140,0.35); } 100% { box-shadow: inset 0 0 0 1px rgba(255,255,255,0.08); } }
  .clients .none { color: var(--bone-3); padding: 14px 4px; }

  /* Annuncio nuovo cliente: l'unico momento animato */
  /* Tabellone pipeline */
  .pipe-open { margin-left: auto; padding: 9px 18px; }
  .pipe-open + .cli-open { margin-left: 0; }
  .pb-ov { position: fixed; inset: 0; z-index: 30; background: rgba(10,9,7,0.6); -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px); display: flex; }
  .pb-panel { margin: 14px; flex: 1; min-width: 0; display: flex; flex-direction: column; border-radius: 30px; padding: 22px 22px 16px; background: linear-gradient(180deg, rgba(255,255,255,0.07), rgba(255,255,255,0.02) 40%), rgba(26,23,19,0.9); }
  .pb-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 14px; flex-wrap: wrap; }
  .pb-head h2 { font-family: var(--serif); font-weight: 400; font-size: 2.2rem; line-height: 1; color: var(--bone); margin: 0; }
  .pb-head .meta { color: var(--bone-3); margin-top: 6px; }
  .pb-tools { display: flex; gap: 10px; align-items: center; }
  .pb-tools input { font: inherit; font-size: 16px; color: var(--bone); background: rgba(0,0,0,0.25); border: 1px solid rgba(255,255,255,0.14); border-radius: 999px; padding: 9px 16px; width: 220px; color-scheme: dark; }
  .pb-board { flex: 1; min-height: 0; margin-top: 16px; display: flex; gap: 12px; overflow-x: auto; overflow-y: hidden; padding-bottom: 8px; scroll-snap-type: x proximity; }
  .pb-col { flex: 0 0 268px; display: flex; flex-direction: column; min-height: 0; border-radius: 20px; background: rgba(0,0,0,0.2); box-shadow: inset 0 0 0 1px rgba(255,255,255,0.06); scroll-snap-align: start; }
  .pb-col.over { box-shadow: inset 0 0 0 2px rgba(236,230,218,0.6); background: rgba(255,255,255,0.06); }
  .pb-col-h { padding: 12px 14px 8px; }
  .pb-col-h b { display: block; color: var(--bone); font-size: 0.86rem; font-weight: 600; letter-spacing: 0.01em; }
  .pb-col-h span { color: var(--bone-3); font-size: 0.78rem; }
  .pb-col.won .pb-col-h b { color: #9fe8bb; } .pb-col.lost .pb-col-h b { color: var(--bone-3); }
  .pb-list { flex: 1; min-height: 40px; overflow-y: auto; padding: 0 8px 10px; display: flex; flex-direction: column; gap: 6px; }
  .pb-c { text-align: left; width: 100%; border: 0; cursor: grab; font: inherit; color: var(--bone); padding: 10px 12px; border-radius: 14px; background: rgba(255,255,255,0.07); box-shadow: inset 0 1px 0 rgba(255,255,255,0.08); }
  .pb-c:hover { background: rgba(255,255,255,0.11); }
  .pb-c.drag { opacity: 0.4; }
  .pb-c.busy { opacity: 0.55; pointer-events: none; }
  .pb-c b { display: block; font-weight: 600; font-size: 0.92rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pb-c span { display: flex; justify-content: space-between; gap: 8px; color: var(--bone-3); font-size: 0.76rem; margin-top: 3px; }
  .pb-c em { font-style: normal; color: #f6d27a; font-weight: 600; }
  .pb-more { color: var(--bone-3); font-size: 0.78rem; text-align: center; padding: 6px; }
  .pb-sheet { width: min(460px, calc(100vw - 32px)); max-height: calc(100vh - 32px); overflow-y: auto; }
  .pb-links { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 14px; }
  .pb-links a { text-decoration: none; }
  .pb-move-t { color: var(--bone-3); font-size: 0.82rem; margin: 18px 0 8px; }
  .pb-move { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin-bottom: 14px; }
  .pb-move button { border: 0; cursor: pointer; font: inherit; font-size: 0.82rem; text-align: left; padding: 9px 11px; border-radius: 12px; color: var(--bone); background: rgba(255,255,255,0.07); }
  .pb-move button:hover { background: rgba(255,255,255,0.13); }
  .pb-move button.cur { background: var(--bone); color: #1c1a16; font-weight: 600; cursor: default; }
  @media (max-width: 760px) {
    .pb-panel { margin: 0; border-radius: 0; padding: 16px 12px 10px; }
    .pb-head h2 { font-size: 1.8rem; }
    .pb-head .meta { font-size: 0.8rem; }
    .pb-tools { width: 100%; }
    .pb-tools input { flex: 1; width: auto; }
    .pb-col { flex-basis: 78vw; }
    .pb-c { cursor: pointer; }
  }
  @media (max-width: 560px) {
    .pipe-open { padding: 5px 12px; font-size: 0.8rem; }
    .top .when .clock { display: none; }
    .top .when:not(:has(.alert.on)) { display: none; }
    .top > img { height: 22px !important; }
  }
  @media (max-width: 380px) {
    .top { gap: 6px; }
    .top > img { height: 17px !important; }
    .pipe-open, .cli-open { font-size: 0.74rem !important; }
    .pipe-open { padding: 5px 9px !important; }
    .cli-open { padding: 4px 4px 4px 9px !important; }
  }

${CLI_CSS}
  /* TV: tutto in uno schermo */
  @media (min-width: 1181px) {
    body.tv { height: 100vh; overflow: hidden; }
    body.tv .layout { height: 100vh; max-width: none; grid-template-rows: auto auto minmax(0, 0.92fr) minmax(0, 1.18fr); grid-template-areas: "top top hole" "tiles tiles hole" "chart chart side" "pipe funnel side"; }
    body.tv .chart { min-height: 0; }
  }
  body.tv .pipe-card .tr { padding-top: 4px; padding-bottom: 4px; }
  body.tv .pipe-card .thead { padding-bottom: 2px; }
  body.tv .pipe-card .card-head { margin-bottom: 6px; }

  @media (max-width: 1180px) {
    .layout { grid-template-columns: minmax(0, 1fr); grid-template-areas: "top" "hole" "tiles" "side" "funnel" "chart" "pipe"; }
    .hole { min-height: 300px; }
    .side .clients { max-height: 420px; }
  }
  @media (max-width: 640px) {
    body { font-size: 14px; }
    .when .d { display: none; }
    .when { padding: 5px; gap: 8px; }
    .alert { font-size: 0.75rem; padding: 6px 10px; }
    :root { --gap: 10px; --pad: 12px; }
    /* Telefono: prima i numeri. Napoleone resta una fascia in alto, non mezzo schermo. */
    .hole { min-height: 118px; padding: 0 0 2px 4px; }
    .motto { font-size: 2.3rem; }
    .tiles { grid-template-columns: 1fr 1fr; }
    .tiles .tile:last-child { grid-column: 1 / -1; }
    .hero { flex-direction: row; align-items: flex-end; gap: 10px; border-radius: 24px; padding: 16px 18px; }
    .hero .side-stats { flex-direction: column; align-items: flex-end; gap: 4px; text-align: right; padding: 0 0 4px; font-size: 0.82rem; }
    .tile { padding: 14px 14px 12px; border-radius: 22px; }
    .tile h3, .card h2 { font-size: 0.82rem; }
    .card h2 { font-size: 0.95rem; }
    .tile .big { font-size: 1.75rem; margin: 8px 0 10px; }
    .hero .big { font-size: 2.7rem; margin-top: 6px; }
    .tile .sub { font-size: 0.78rem; gap: 5px 10px; }
    .chip { padding: 4px 9px 4px 8px; gap: 6px; white-space: nowrap; font-size: 0.78rem; }
    .chip i { width: 7px; height: 7px; }
    .card { padding: 14px 12px 12px; border-radius: 22px; }
    .card-head { flex-wrap: wrap; gap: 8px; margin-bottom: 8px; }
    .card .meta { font-size: 0.78rem; }
    .money-chip { padding: 5px 11px; font-size: 0.8rem; }
    .money-chip b { font-size: 0.95rem; }
    .chart { min-height: 150px; }
    .tr { grid-template-columns: minmax(0, 1fr) 2.2rem 4.9rem; gap: 6px; padding: 7px 9px; font-size: 0.82rem; }
    .thead { font-size: 0.72rem; }
    .tgroup { padding: 8px 9px 2px; font-size: 0.68rem; }
    .srow.recall .n::before { width: 6px; height: 6px; margin-right: 7px; }
    .fstep { padding: 7px 9px !important; }
    .fstep .l { font-size: 0.84rem; }
    .fstep .n { font-size: 1rem; }
    .fstep .p { font-size: 0.72rem; padding: 2px 7px; }
    .fstep .s { font-size: 0.72rem; }
    .fowner { font-size: 0.66rem; padding-left: 9px; }
    .seg button { padding: 6px 12px; font-size: 0.82rem; }
    .people { margin-left: 6px; }
    .person { grid-template-columns: minmax(0, 1fr) 4.6rem; gap: 2px 8px; }
    .person .ps { grid-column: 1; } .person .pd { grid-column: 2; grid-row: 2; text-align: right; }
  }
</style>
</head>
<body class="${tv ? "tv" : "pc"}">
<div class="napo-clip" id="napoClip" aria-hidden="true"><div class="napo" id="napo"></div></div>
<div class="layout" id="screen">
  <header class="top">
    <img src="/assets/img/logo.png" alt="Vendita Uno">
    <button type="button" class="cli-open pipe-open glass" id="pipeOpen"><span>Pipeline</span></button>
    <a class="cli-open glass" id="cliOpen" href="${CLI_PATH}"><span>Clienti<span class="lg"> attivi</span></span> <b class="num" id="cliCount">·</b></a>
    <div class="when glass"><span class="alert" id="alert">GoHighLevel non raggiungibile</span><span class="d" id="date"></span><span class="clock num well" id="clock"></span></div>
  </header>

  <section class="tiles" aria-label="Numeri principali">
    <div class="tile glass hero">
      <div>
        <h3>Incassato oggi</h3>
        <div class="big num" id="kToday">€ 0</div>
      </div>
      <div class="side-stats" id="kTodaySub"></div>
    </div>
    <div class="tile glass clickable" id="tileMonth" role="button" tabindex="0" title="Vedi chi avete chiuso nel mese">
      <h3 id="kMonthLabel">Incassato del mese</h3>
      <div class="big num" id="kMonth">€ 0</div>
      <div class="sub" id="kMonthSub"></div>
    </div>
    <div class="tile glass">
      <h3>Lead arrivati oggi</h3>
      <div class="big num" id="kLeads">0</div>
      <div class="sub" id="kLeadsSub"></div>
    </div>
    <div class="tile glass">
      <h3 id="kRoasLabel">Ritorno sulle ads</h3>
      <div class="big num" id="kRoas">n.d.</div>
      <div class="sub" id="kRoasSub"></div>
    </div>
  </section>

  <div class="hole" id="hole"><div class="motto">Conquistiamo.</div></div>

  <section class="card glass chart-card">
    <div class="card-head">
      <div><h2>Incassato giorno per giorno</h2><div class="meta" id="cashMeta"></div></div>
      <div class="monthnav well"><button type="button" id="mPrev" aria-label="Mese precedente">‹</button><span class="lbl" id="mLabel"></span><button type="button" id="mNext" aria-label="Mese successivo">›</button></div>
    </div>
    <div class="chart" id="chCash"></div>
  </section>

  <section class="card glass pipe-card">
    <div class="card-head">
      <div><h2>Pipeline</h2><div class="meta">Valori di GoHighLevel</div></div>
      <div class="money-chip" id="recallTotal"></div>
    </div>
    <div class="table">
      <div class="tr thead"><span class="n">Fase</span><span class="v">Lead</span><span class="w">Valore</span></div>
      <div class="tbody" id="pipe"></div>
    </div>
  </section>

  <section class="card glass side">
    <div class="card-head"><div><h2 id="clTitle">Chiusi oggi</h2><div class="meta" id="clMeta"></div></div>
      <div class="seg well" role="group" aria-label="Quali chiusi vedere"><button type="button" id="vToday" class="on">Oggi</button><button type="button" id="vMonth">Mese</button></div></div>
    <div class="clients" id="clients"></div>
  </section>

  <section class="card glass funnel-card">
    <div class="card-head"><div><h2 id="fnTitle">Funnel del mese</h2><div class="meta" id="fnMeta"></div></div>
      <div class="seg well" role="group" aria-label="Quale funnel vedere"><button type="button" id="fAds" class="on">Ads</button><button type="button" id="fCold">Cold call</button></div></div>
    <div class="funnel" id="funnel"></div>
  </section>

</div>
<div class="pb-ov" id="pbPanel" hidden>
  <div class="pb-panel glass" role="dialog" aria-modal="true" aria-labelledby="pbTitle">
    <div class="pb-head">
      <div><h2 id="pbTitle">Pipeline</h2><div class="meta" id="pbMeta">VENDITA PIPELINE di GoHighLevel. Quello che sposti qui si sposta anche lì.</div></div>
      <div class="pb-tools">
        <input type="search" id="pbSearch" placeholder="Cerca un nome" autocomplete="off" aria-label="Cerca un lead">
        <button type="button" class="cli-x" id="pbClose" aria-label="Chiudi">✕</button>
      </div>
    </div>
    <div class="pb-board" id="pbBoard"><div class="cli-empty">Carico la pipeline…</div></div>
  </div>
</div>
<div class="ups-ov" id="pbCard" hidden>
  <div class="ups-box glass pb-sheet" role="dialog" aria-modal="true" aria-labelledby="pbcName">
    <h3 id="pbcName"></h3>
    <p class="meta" id="pbcInfo"></p>
    <div class="pb-links" id="pbcLinks"></div>
    <div class="pb-move-t">Sposta in</div>
    <div class="pb-move" id="pbcMove"></div>
    <div class="cli-form-act"><span class="cli-err" id="pbcErr"></span><button type="button" class="btn-sec" id="pbcClose">Chiudi</button></div>
  </div>
</div>
<div class="toast glass" id="toast" role="status" aria-live="polite"><div class="k">Nuovo cliente</div><div class="n" id="toastName"></div><div class="a num" id="toastAmt"></div></div>

<script>
const API = '${DASH_PATH}/api';
const tvMode = document.body.classList.contains('tv');
const $ = (id) => document.getElementById(id);
const nf1 = new Intl.NumberFormat('it-IT', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
// Punto delle migliaia sempre (Intl in italiano non lo mette sotto 10.000: "4000" vs "15.000").
function grp(n) {
  const s = String(Math.abs(Math.round(n)));
  let out = '';
  for (let i = 0; i < s.length; i++) { if (i && (s.length - i) % 3 === 0) out += '.'; out += s[i]; }
  return (n < 0 && Math.round(n) !== 0 ? '-' : '') + out;
}
function money(n) {
  const c = Math.round(Math.abs(n) * 100), cents = c % 100;
  return '€ ' + (n < 0 ? '-' : '') + grp(Math.floor(c / 100)) + (cents ? ',' + String(cents).padStart(2, '0') : '');
}
const money0 = (n) => '€ ' + grp(n);
const kfmt = (v) => v >= 1000 ? nf1.format(v / 1000).replace(',0', '') + 'k' : grp(v);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const dayLabel = (iso) => new Date(iso + 'T12:00:00').toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short' });
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
let data = null, curMonth = null, lastClientsKey = null, seen = null;
const anims = {};

function setNum(id, to, kind) {
  const el = $(id);
  if (!el) return;
  const prev = el.dataset.v;
  el.dataset.v = to;
  const fmt = (v, done) => kind === 'money' ? (done ? money(v) : money0(v)) : grp(v);
  const from = prev === undefined ? null : Number(prev);
  if (from === null || from === to || matchMedia('(prefers-reduced-motion: reduce)').matches) { el.textContent = fmt(to, true); return; }
  cancelAnimationFrame(anims[id]);
  const start = performance.now();
  const step = (t) => {
    const p = Math.min(1, (t - start) / 1100);
    el.textContent = fmt(from + (to - from) * (1 - Math.pow(1 - p, 3)), p === 1);
    if (p < 1) anims[id] = requestAnimationFrame(step);
  };
  anims[id] = requestAnimationFrame(step);
}
function trend(diff, fmt) {
  if (!diff) return '<span>uguale a ieri</span>';
  return '<span class="' + (diff > 0 ? 'up' : 'down') + '">' + (diff > 0 ? '▲ ' : '▼ ') + fmt(Math.abs(diff)) + ' rispetto a ieri</span>';
}

// Napoleone si allinea al buco: la foto parte dall'alto della pagina, finisce poco sotto il buco e il
// muso del cavallo (circa il 26% della larghezza del quadro) cade sul bordo sinistro del buco.
// Si riscrive solo se la misura cambia davvero: niente salti mentre si scorre.
let napoKey = '';
function placeNapo() {
  const hole = $('hole'), napo = $('napo');
  const r = hole.getBoundingClientRect();
  let h = Math.round(r.bottom + window.scrollY + Math.min(80, r.height * 0.25));
  let w = Math.round(h * 582 / 343);
  let left = Math.round(r.left + window.scrollX - w * 0.26);
  // Telefono: il quadro prende tutta la larghezza, come una fascia in alto.
  if (window.innerWidth <= 640) {
    w = Math.round(window.innerWidth * 1.12);
    h = Math.max(Math.round(w * 343 / 582), Math.round(r.bottom + window.scrollY + 30));
    w = Math.round(h * 582 / 343);
    left = Math.round(window.innerWidth - w * 0.96);
  }
  const key = h + ',' + w + ',' + left;
  if (key === napoKey) return;
  napoKey = key;
  napo.style.cssText = 'height:' + h + 'px;width:' + w + 'px;left:' + left + 'px;right:auto';
  $('napoClip').style.height = h + 'px';
}

// ---- Grafico incassato (SVG disegnato alla misura reale del riquadro) ----
const NS = 'http://www.w3.org/2000/svg';
function el(tag, attrs, text) {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (text != null) e.textContent = text;
  return e;
}
function niceMax(v) {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const m = v / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p;
}
function tipAt(box, x, y, html) {
  let t = box.querySelector('.tip');
  if (!t) { t = document.createElement('div'); t.className = 'tip'; box.appendChild(t); }
  t.innerHTML = html;
  t.style.left = Math.max(60, Math.min(box.clientWidth - 60, x)) + 'px';
  t.style.top = Math.max(48, y) + 'px';
  t.classList.add('on');
}
function hideTip(box) { const t = box.querySelector('.tip'); if (t) t.classList.remove('on'); box.classList.remove('hovering'); }

function drawCash(box, series) {
  box.replaceChildren();
  const W = box.clientWidth, H = box.clientHeight;
  const m = { l: 44, r: 6, t: 24, b: 24 };
  const pw = Math.max(10, W - m.l - m.r), ph = Math.max(10, H - m.t - m.b);
  const past = series.filter((s) => !s.future);
  const maxV = Math.max.apply(null, past.map((s) => s.cashed).concat([0]));
  const max = maxV > 0 ? niceMax(maxV) : 1000;
  const y = (v) => m.t + ph - (v / max) * ph, base = m.t + ph;
  const svg = el('svg', { width: W, height: H, viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': 'Incassato giorno per giorno' });
  [0, 0.5, 1].forEach((f) => {
    const yy = base - ph * f;
    svg.appendChild(el('line', { x1: m.l, x2: W - m.r, y1: yy, y2: yy, class: 'grid' }));
    svg.appendChild(el('text', { x: m.l - 10, y: yy + 4, 'text-anchor': 'end', class: 'axis' }, kfmt(max * f)));
  });
  const slot = pw / series.length, ti = series.findIndex((s) => s.today), every = W < 520 ? 10 : 5;
  series.forEach((s, i) => {
    const show = s.today || ((s.d === 1 || s.d % every === 0) && (ti < 0 || Math.abs(i - ti) * slot > 28));
    if (show) svg.appendChild(el('text', { x: m.l + slot * i + slot / 2, y: H - 6, 'text-anchor': 'middle', class: 'axis' + (s.today ? ' today' : '') }, s.today ? 'oggi' : s.d));
  });
  const bw = Math.max(3, Math.min(26, slot * 0.58));
  const bars = [];
  series.forEach((s, i) => {
    if (s.future) return;
    const x = m.l + slot * i + (slot - bw) / 2, v = s.cashed;
    let bar = null;
    if (v > 0) {
      const top = y(v), h = base - top, r = Math.min(4, bw / 2, h);
      bar = el('path', { class: 'bar' + (s.today ? ' is-today' : ''), d: 'M' + x + ',' + base + 'V' + (top + r) + 'Q' + x + ',' + top + ' ' + (x + r) + ',' + top + 'H' + (x + bw - r) + 'Q' + (x + bw) + ',' + top + ' ' + (x + bw) + ',' + (top + r) + 'V' + base + 'Z' });
      svg.appendChild(bar);
      if (s.today || v === maxV) svg.appendChild(el('text', { x: x + bw / 2, y: top - 8, 'text-anchor': 'middle', class: 'val' }, kfmt(v)));
    }
    bars.push({ s, x: x + bw / 2, y: v > 0 ? y(v) : base, bar, i });
  });
  bars.forEach((b) => {
    const hit = el('rect', { class: 'hit', x: m.l + slot * b.i, y: m.t, width: slot, height: ph });
    const on = () => {
      box.classList.add('hovering');
      bars.forEach((o) => o.bar && o.bar.classList.toggle('hot', o === b));
      tipAt(box, b.x, b.y, '<span>' + esc(dayLabel(b.s.date)) + '</span><b>' + money(b.s.cashed) + '</b>');
    };
    hit.addEventListener('mouseenter', on);
    hit.addEventListener('click', () => { on(); if (b.s.cashed > 0) setView({ mode: 'day', day: b.s.date }); });
    if (b.bar && view.mode === 'day' && view.day === b.s.date) b.bar.classList.add('picked');
    hit.addEventListener('mouseleave', () => hideTip(box));
    svg.appendChild(hit);
  });
  box.appendChild(svg);
  if (!past.some((s) => s.cashed > 0)) {
    const e = document.createElement('div'); e.className = 'empty';
    e.textContent = past.length ? 'Nessun incasso registrato in questo mese' : 'Mese non ancora iniziato';
    box.appendChild(e);
  }
}

// Scrive nel DOM solo se il contenuto è cambiato: con i dati uguali la pagina resta ferma, niente lampi.
const lastSet = {};
function setHTML(id, html) { if (lastSet[id] === html) return; lastSet[id] = html; $(id).innerHTML = html; }
function setText(id, text) { if (lastSet[id] === text) return; lastSet[id] = text; $(id).textContent = text; }

// Il grafico si ridisegna solo se cambiano i dati o la misura del riquadro.
let chartKey = '', chartSize = '';
function drawChartIfNeeded(force) {
  if (!data) return;
  const box = $('chCash');
  const size = box.clientWidth + 'x' + box.clientHeight;
  const key = data.month.ym + '|' + data.series.map((s) => s.cashed + (s.today ? 't' : '') + (s.future ? 'f' : '')).join(',');
  if (!force && key === chartKey && size === chartSize) return;
  chartKey = key; chartSize = size;
  drawCash(box, data.series);
}
if (window.ResizeObserver) {
  new ResizeObserver(() => drawChartIfNeeded()).observe($('chCash'));
  new ResizeObserver(() => placeNapo()).observe($('hole'));
}
window.addEventListener('resize', () => placeNapo());
if (document.fonts) document.fonts.ready.then(() => { placeNapo(); drawChartIfNeeded(); });
placeNapo();

// ---- Annuncio nuovo cliente ----
let toastT;
function announce(c) {
  document.querySelector('#toast .k').textContent = c.upsell ? 'Upsell' : 'Nuovo cliente';
  $('toastName').textContent = c.name;
  $('toastAmt').textContent = '+ ' + money(c.amount);
  $('toast').classList.add('on');
  clearTimeout(toastT); toastT = setTimeout(() => $('toast').classList.remove('on'), 4500);
}


// Scheda "Chiusi": oggi (predefinito), un giorno scelto dal grafico, o tutto il mese.
let view = { mode: 'today', day: '' };
function setView(v) {
  view = v;
  if (data) { renderClosed([]); drawChartIfNeeded(true); }
}
function closedRow(c, showDay, isNew) {
  const time = new Date(c.ts).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Rome' });
  return '<div class="cl' + (isNew ? ' new' : '') + '"><div class="av">' + esc((c.name.trim()[0] || '?').toUpperCase()) + '</div>' +
    '<div class="who"><div class="name">' + esc(c.name) + (c.upsell ? '<span class="tag-up">upsell</span>' : '') + '</div><div class="time">' + (showDay ? '<span class="day">' + esc(dayLabel(c.day)) + '</span> ' : '') + time +
    (c.seller ? ' <span class="seller">' + esc(c.seller) + '</span>' : '') + '</div></div>' +
    '<div class="amt num">' + money(c.amount) + '</div></div>';
}
function renderClosed(freshIds) {
  const d = data, mo = d.month, monthName = mo.label.split(' ')[0];
  if (view.mode === 'day' && !view.day.startsWith(mo.ym)) view = { mode: 'today', day: '' };
  let mode = view.mode, list, title;
  if (mode === 'day') {
    list = mo.won.filter((c) => c.day === view.day);
    title = 'Chiusi ' + dayLabel(view.day);
  } else if (mode === 'month') {
    list = mo.won;
    title = 'Chiusi a ' + monthName;
  } else {
    list = d.todayData.clients.slice().reverse().map((c) => ({ ...c, day: d.today }));
    title = 'Chiusi oggi';
  }
  const total = list.reduce((s, c) => s + c.amount, 0);
  setText('clTitle', title);
  setText('clMeta', list.length ? money0(total) + ' da ' + plural(list.length, 'chiuso', 'chiusi') : '');
  $('vToday').classList.toggle('on', view.mode === 'today');
  $('vMonth').classList.toggle('on', view.mode === 'month');
  const key = mode + '|' + view.day + '|' + mo.ym + '|' + list.map((c) => c.id + ':' + c.amount).join(',');
  if (key === lastClientsKey && !freshIds.length) return;
  lastClientsKey = key;
  const showDay = mode !== 'today';
  $('clients').innerHTML = list.length ? list.map((c) => closedRow(c, showDay, tvMode && freshIds.indexOf(c.id) >= 0)).join('')
    : '<div class="none">' + (mode === 'today' ? 'Nessun chiuso oggi.' + (mo.won.length ? ' Premi "Mese" per vedere quelli di ' + monthName + '.' : '') : 'Nessun chiuso in questo periodo.') + '</div>';
}

// Scheda "Pipeline": fasi in ordine con lead e valore; sul PC un clic su una fase mostra chi c'è dentro.
let openStage = '';
function waited(n) { return n === 0 ? 'da oggi' : n === 1 ? 'da ieri' : 'da ' + n + ' giorni'; }
function renderPipe(d) {
  if (!d.stages) {
    setHTML('recallTotal', '');
    setHTML('pipe', '<div class="none">GoHighLevel non risponde: la pipeline torna appena è raggiungibile.</div>');
    return;
  }
  setHTML('recallTotal', d.todayData.toRecall ? '<b>' + money0(d.todayData.recallValue) + '</b> da prendere richiamando' : '');
  const OWNER = { setting: 'Thomas · setting', closing: 'Samuele · discovery e demo' };
  setHTML('pipe', d.stages.map((st, i) => {
    const open = !tvMode && openStage === st.id && st.items.length > 0;
    let head = '';
    if (i === 0 || d.stages[i - 1].owner !== st.owner) {
      const grp0 = d.stages.filter((x) => x.owner === st.owner && x.recall);
      const nR = grp0.reduce((a, x) => a + x.count, 0), vR = grp0.reduce((a, x) => a + x.value, 0);
      head = '<div class="tgroup"><span class="o">' + esc(OWNER[st.owner] || '') + '</span>' + (nR ? '<span class="r"><b>' + grp(nR) + '</b> da richiamare · <b>' + money0(vR) + '</b></span>' : '') + '</div>';
    }
    return head + '<div class="tr srow' + (st.recall ? ' recall' : '') + (open ? ' open' : '') + '" data-id="' + esc(st.id) + '"' +
      (tvMode ? '' : ' role="button" tabindex="0" aria-expanded="' + open + '"') + '>' +
      '<span class="n">' + esc(st.name) + '</span><span class="v num">' + grp(st.count) + '</span><span class="w num">' + money0(st.value) + '</span></div>' +
      (open ? '<div class="people">' + st.items.map((x) => '<div class="person"><span class="pn">' + esc(x.name) + '</span><span class="ps">' + esc(x.seller || ' ') + '</span>' +
        '<span class="pd">' + waited(x.days) + '</span><span class="pv num">' + money0(x.value) + '</span></div>').join('') + '</div>' : '');
  }).join(''));
}
// Funnel dei lead arrivati nel mese scelto: fin dove sono arrivati e con che percentuale.
function pct(a, b) { return b > 0 ? Math.round((a / b) * 100) : null; }
function fstep(label, n, p, pLabel, sub, good) {
  const cls = p == null ? '' : p >= good ? ' hi' : p < good / 2 ? ' lo' : '';
  return '<div class="fstep"><span class="l">' + label + '</span><span class="n num">' + grp(n) + '</span>' +
    '<span class="p' + cls + '">' + (p != null ? p + '% ' + pLabel : '') + '</span><span class="s">' + sub + '</span></div>';
}
let funnelMode = 'ads';
function goalText(n, goal) { return goal ? 'Obiettivo ' + grp(n) + ' su ' + grp(goal) + ' chiusi' : ''; }
function renderCold(d, monthName) {
  const c = d.cold;
  setText('fnTitle', 'Cold call di ' + monthName);
  if (!c) { setText('fnMeta', ''); setHTML('funnel', '<div class="none">La pipeline COLD CALL non risponde.</div>'); return; }
  setText('fnMeta', [goalText(c.closed, d.goals && d.goals.cold), 'provvigione Thomas ' + money0(c.fee)].filter(Boolean).join(', '));
  setHTML('funnel',
    '<div class="fowner">Thomas · chiamate</div>' +
    fstep('Agenzie chiamate', c.called, null, '', grp(c.toCall) + ' da chiamare', 0) +
    fstep('Discovery fissate', c.discoBooked, pct(c.discoBooked, c.called), 'dei chiamati', '', 10) +
    fstep('Discovery fatte', c.discoDone, pct(c.discoDone, c.discoDone + c.discoNoShow), 'show', plural(c.discoNoShow, 'no show', 'no show'), 70) +
    '<div class="fowner">Samuele · demo e chiusura</div>' +
    fstep('Demo', c.demoDone, pct(c.demoDone, c.demoDone + c.demoNoShow), 'show', plural(c.demoNoShow, 'no show', 'no show'), 70) +
    fstep('Chiusi', c.closed, pct(c.closed, c.demoDone), 'chiusura', money0(c.cashed), 30));
}
function setFunnel(m) { funnelMode = m; if (data) renderFunnel(data); }
function renderFunnel(d) {
  const mo = d.month, f = d.funnel, monthName = mo.label.split(' ')[0];
  $('fAds').classList.toggle('on', funnelMode === 'ads');
  $('fCold').classList.toggle('on', funnelMode === 'cold');
  if (funnelMode === 'cold') { renderCold(d, monthName); return; }
  setText('fnTitle', f ? 'Funnel dei ' + grp(f.leads) + ' lead di ' + monthName : 'Funnel dei lead di ' + monthName);
  if (!f) { setText('fnMeta', ''); setHTML('funnel', '<div class="none">GoHighLevel non risponde.</div>'); return; }
  const conv = pct(f.closed, f.leads);
  setText('fnMeta', (conv != null ? 'Da lead a cliente ' + conv + '%' : 'Nessun lead in questo mese') + (f.unknown ? ', ' + plural(f.unknown, 'perso', 'persi') + ' senza storico' : '') + (d.goals ? '. ' + goalText(f.closed, d.goals.ads) : ''));
  setHTML('funnel',
    '<div class="fowner">Thomas · setting</div>' +
    fstep('Discovery fissate', f.discoBooked, pct(f.discoBooked, f.leads), 'dei lead', '', 40) +
    fstep('Discovery fatte', f.discoDone, pct(f.discoDone, f.discoDone + f.discoNoShow), 'show', plural(f.discoNoShow, 'no show', 'no show'), 70) +
    '<div class="fowner">Samuele · demo e chiusura</div>' +
    fstep('Demo fatte', f.demoDone, pct(f.demoDone, f.demoDone + f.demoNoShow), 'show', plural(f.demoNoShow, 'no show', 'no show'), 70) +
    fstep('Chiusi', f.closed, pct(f.closed, f.demoDone), 'chiusura', money0(f.cashed), 30));
}
function toggleStage(id) {
  openStage = openStage === id ? '' : id;
  if (data) renderPipe(data);
}

function render(d) {
  const firstLoad = data === null;
  data = d; curMonth = d.month.ym;
  const t = d.todayData, mo = d.month, monthName = mo.label.split(' ')[0];
  setText('date', cap(new Date(d.today + 'T12:00:00').toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' })));
  setText('alert', 'GoHighLevel non raggiungibile');
  $('alert').classList.toggle('on', !d.ok);

  // Incassato oggi
  setNum('kToday', t.cashed, 'money');
  const nC = t.clients.length;
  setHTML('kTodaySub', '<div class="stat">' + (nC ? '<b>' + nC + '</b> ' + (nC === 1 ? 'chiuso' : 'chiusi') : 'Ancora nessun chiuso') + '</div>' +
    '<div class="stat">' + trend(Math.round((t.cashed - d.yesterday.cashed) * 100) / 100, money0) + '</div>');

  // Incassato del mese e proiezione
  setText('kMonthLabel', 'Incassato a ' + monthName);
  setNum('kMonth', mo.cashed, 'money');
  setHTML('kMonthSub',
    (mo.projection != null ? '<span>Proiezione <b>' + money0(mo.projection) + '</b></span>' : mo.projectionNote ? '<span>' + esc(mo.projectionNote) + '</span>' : mo.isFuture ? '' : '<span>Mese chiuso</span>') +
    (mo.clients ? '<span><b>' + mo.clients + '</b> ' + (mo.clients === 1 ? 'chiuso' : 'chiusi') + '</span>' : ''));

  // Lead
  setNum('kLeads', t.leads, 'int');
  setHTML('kLeadsSub', '<span class="chip' + (t.toCall ? '' : ' ok') + '"><i></i>' + grp(t.toCall || 0) + ' da chiamare</span>' +
    (t.toRecall != null ? '<span class="chip warn"><i></i>' + grp(t.toRecall) + ' da richiamare</span>' : '') + trend(t.leads - d.yesterday.leads, grp));

  // Ritorno sulla spesa ads del mese
  setText('kRoasLabel', 'Ritorno sulle ads a ' + monthName);
  setText('kRoas', mo.roas != null ? nf1.format(mo.roas).replace(',0', '') + 'x' : 'n.d.');
  setHTML('kRoasSub', mo.adsSpend > 0
    ? '<span><b>' + money0(mo.adsSpend) + '</b> spesi</span>' + (mo.adsLeads != null ? '<span><b>' + grp(mo.adsLeads) + '</b> lead dalle ads</span>' : '') + (mo.cpl != null ? '<span>CPL <b>' + money0(mo.cpl) + '</b></span>' : '') +
      '<span>CAC <b>' + (mo.cac != null ? money0(mo.cac) : 'n.d.') + '</b></span><span><b>' + grp(mo.cohortClients || 0) + '</b> ' + (mo.cohortClients === 1 ? 'chiuso' : 'chiusi') + ' dai lead di ' + monthName + '</span>'
    : '<span>' + (mo.adsOk ? 'Nessuna spesa ads in questo mese' : 'Spesa ads non disponibile da GoHighLevel') + '</span>');

  // Grafico
  setText('mLabel', cap(mo.label));
  $('mNext').disabled = mo.isCurrent || mo.isFuture;
  const best = d.series.filter((s) => !s.future).reduce((b, s) => (s.cashed > (b ? b.cashed : 0) ? s : b), null);
  setText('cashMeta', best ? 'Giorno migliore: ' + dayLabel(best.date) + ', ' + money0(best.cashed) : 'Nessun incasso in questo mese');
  drawChartIfNeeded();

  renderPipe(d);
  renderFunnel(d);

  // Annuncio sulla TV quando arriva una nuova vinta oggi
  const todayIds = t.clients.map((c) => c.id);
  const fresh = seen ? t.clients.filter((c) => !seen.has(c.id)) : [];
  if (tvMode && fresh.length && !firstLoad) announce(fresh[fresh.length - 1]);
  seen = new Set(todayIds);
  renderClosed(fresh.map((c) => c.id));

  placeNapo();
}

// Ordine delle risposte: se si cambia mese in fretta, una risposta arrivata tardi non copre quella nuova.
let seq = 0, lastApplied = 0;
function apply(d, mySeq) {
  if (mySeq < lastApplied) return;
  lastApplied = mySeq;
  render(d);
}

async function refresh(ym) {
  const mySeq = ++seq;
  try {
    const r = await fetch(API + (ym ? '?month=' + ym : ''), { cache: 'no-store' });
    if (r.status === 401) { location.reload(); return; }
    apply(await r.json(), mySeq);
  } catch (e) { setText('alert', 'Connessione persa, riprovo'); $('alert').classList.add('on'); }
}
function shift(ym, n) { const p = ym.split('-').map(Number); const t = p[0] * 12 + p[1] - 1 + n; return Math.floor(t / 12) + '-' + String(t % 12 + 1).padStart(2, '0'); }

function tick() { $('clock').textContent = new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Rome' }); }
tick(); setInterval(tick, 1000);
// Ogni 5 secondi: con TV e PC sempre aperti resta sotto le 100.000 richieste al giorno del piano gratuito di Cloudflare.
refresh(); setInterval(() => refresh(curMonth), 5000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(curMonth); });
async function keepAwake() { try { await navigator.wakeLock?.request('screen'); } catch (e) {} }
keepAwake(); document.addEventListener('visibilitychange', () => { if (!document.hidden) keepAwake(); });
$('screen').addEventListener('dblclick', () => document.documentElement.requestFullscreen?.());
$('mPrev').onclick = () => refresh(shift(curMonth, -1));
$('mNext').onclick = () => { if (!$('mNext').disabled) refresh(shift(curMonth, 1)); };
$('pipe').onclick = (e) => { const r = e.target.closest('.srow'); if (r && !tvMode) toggleStage(r.dataset.id); };
$('pipe').onkeydown = (e) => { const r = e.target.closest('.srow'); if (r && !tvMode && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggleStage(r.dataset.id); } };
$('fAds').onclick = () => setFunnel('ads');
$('fCold').onclick = () => setFunnel('cold');
$('vToday').onclick = () => setView({ mode: 'today', day: '' });
$('vMonth').onclick = () => setView({ mode: 'month', day: '' });
$('tileMonth').onclick = () => setView({ mode: 'month', day: '' });
$('tileMonth').onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setView({ mode: 'month', day: '' }); } };

// ---- Pipeline: tabellone della VENDITA PIPELINE, gli spostamenti vanno su GoHighLevel ----
const PAPI = API + '/pipeline';
let pb = { stages: [], cards: [] }, pbQ = '', pbBusy = new Set(), pbTimer = 0, pbOpenId = '';
const PB_WON = '13142cf4', PB_LOST = ['3b604e9a', 'fa6ce1d8'];
const pbKind = (id) => id.startsWith(PB_WON) ? 'won' : PB_LOST.some((x) => id.startsWith(x)) ? 'lost' : '';
function pbCard(c) {
  return '<button type="button" class="pb-c' + (pbBusy.has(c.id) ? ' busy' : '') + '" draggable="true" data-id="' + esc(c.id) + '">' +
    '<b>' + esc(c.nome || 'Senza nome') + '</b><span><em>' + money0(c.value || 0) + '</em>' + (c.since === 0 ? 'da oggi' : 'da ' + giorni(c.since)) + '</span></button>';
}
function renderBoard() {
  const q = pbQ.trim().toLowerCase();
  const cards = q ? pb.cards.filter((c) => (c.nome || '').toLowerCase().includes(q) || (c.tel || '').replace(/\\s/g, '').includes(q.replace(/\\s/g, ''))) : pb.cards;
  const html = pb.stages.map((st) => {
    const list = cards.filter((c) => c.stage === st.id).sort((a, b) => a.since - b.since);
    const kind = pbKind(st.id), max = kind && !q ? 40 : 300;
    const tot = list.reduce((a, c) => a + (c.value || 0), 0);
    return '<section class="pb-col ' + kind + '" data-stage="' + esc(st.id) + '"><div class="pb-col-h"><b>' + esc(st.name) + '</b><span>' + list.length + (list.length === 1 ? ' lead' : ' lead') + ' · ' + money0(tot) + '</span></div>' +
      '<div class="pb-list">' + list.slice(0, max).map(pbCard).join('') + (list.length > max ? '<div class="pb-more">e altri ' + (list.length - max) + ': cerca il nome</div>' : '') + '</div></section>';
  }).join('');
  const box = $('pbBoard'), sl = box.scrollLeft;
  box.innerHTML = html || '<div class="cli-empty">Nessun lead.</div>';
  box.scrollLeft = sl;
}
async function loadBoard() {
  try {
    const r = await fetch(PAPI, { cache: 'no-store' });
    if (r.status === 401) { location.reload(); return; }
    const d = await r.json();
    if (!r.ok) { setHTML('pbBoard', '<div class="cli-empty">' + esc(d.error || 'Pipeline non disponibile.') + '</div>'); return; }
    // Non sovrascrivere le schede che si stanno spostando adesso.
    const keep = {}; pb.cards.forEach((c) => { if (pbBusy.has(c.id)) keep[c.id] = c.stage; });
    pb = { stages: d.stages, cards: d.cards.map((c) => (keep[c.id] ? { ...c, stage: keep[c.id] } : c)) };
    renderBoard(); if (pbOpenId) showCard(pbOpenId);
  } catch (e) {}
}
async function moveCard(id, stage) {
  const c = pb.cards.find((x) => x.id === id); if (!c || c.stage === stage || pbBusy.has(id)) return;
  const from = c.stage, st = pb.stages.find((x) => x.id === stage);
  if (pbKind(stage) === 'won' && !confirm('Segnare ' + c.nome + ' come CHIUSO VINTO? Entra nell’incassato di oggi con ' + money0(c.value || 0) + '.')) return;
  c.stage = stage; c.since = 0; pbBusy.add(id); renderBoard();
  try {
    const r = await fetch(PAPI, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, stage }) });
    const d = await r.json().catch(() => ({}));
    if (r.status === 401) { location.reload(); return; }
    if (!r.ok) throw new Error(d.error || 'Spostamento non riuscito.');
    pbBusy.delete(id); renderBoard(); refresh(curMonth); if (pbKind(stage) === 'won') loadClienti();
  } catch (e) {
    c.stage = from; pbBusy.delete(id); renderBoard();
    alert((e.message || 'Spostamento non riuscito.') + ' ' + c.nome + ' è rimasto in ' + ((pb.stages.find((x) => x.id === from) || {}).name || '') + '.');
  }
  if (pbOpenId === id) showCard(id);
}
function showCard(id) {
  const c = pb.cards.find((x) => x.id === id); if (!c) return;
  pbOpenId = id; setText('pbcErr', '');
  setText('pbcName', c.nome || 'Senza nome');
  const st = pb.stages.find((x) => x.id === c.stage);
  setText('pbcInfo', [st ? st.name : '', money0(c.value || 0), c.seller ? 'di ' + c.seller : '', 'arrivato il ' + dShort(c.created)].filter(Boolean).join(' · '));
  const tel = (c.tel || '').replace(/[^\\d+]/g, '');
  setHTML('pbcLinks', tel ? '<a class="btn-pri" href="tel:' + esc(tel) + '">Chiama ' + esc(c.tel) + '</a><a class="btn-sec" href="https://wa.me/' + esc(tel.replace(/^\\+/, '')) + '" target="_blank" rel="noopener">WhatsApp</a>' : '<span class="meta">Nessun telefono su GoHighLevel</span>');
  setHTML('pbcMove', pb.stages.map((s2) => '<button type="button" data-stage="' + esc(s2.id) + '"' + (s2.id === c.stage ? ' class="cur" disabled' : '') + '>' + esc(s2.name) + '</button>').join(''));
  $('pbCard').hidden = false;
}
function closeCard() { $('pbCard').hidden = true; pbOpenId = ''; }
function openBoard() { $('pbPanel').hidden = false; document.body.style.overflow = 'hidden'; loadBoard(); clearInterval(pbTimer); pbTimer = setInterval(loadBoard, 15000); $('pbSearch').focus(); }
function closeBoard() { $('pbPanel').hidden = true; document.body.style.overflow = ''; clearInterval(pbTimer); closeCard(); $('pipeOpen').focus(); }
if (!tvMode) {
  $('pipeOpen').onclick = openBoard;
  $('pbClose').onclick = closeBoard;
  $('pbSearch').oninput = (e) => { pbQ = e.target.value; renderBoard(); };
  $('pbBoard').onclick = (e) => { const b = e.target.closest('.pb-c'); if (b) showCard(b.dataset.id); };
  $('pbCard').onclick = (e) => { if (e.target === $('pbCard')) closeCard(); };
  $('pbcClose').onclick = closeCard;
  $('pbcMove').onclick = (e) => { const b = e.target.closest('button[data-stage]'); if (b && !b.disabled) moveCard(pbOpenId, b.dataset.stage); };
  // Trascinare da PC
  let dragId = '';
  $('pbBoard').addEventListener('dragstart', (e) => { const b = e.target.closest('.pb-c'); if (!b) return; dragId = b.dataset.id; b.classList.add('drag'); e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', dragId); } catch (x) {} });
  $('pbBoard').addEventListener('dragend', (e) => { const b = e.target.closest('.pb-c'); if (b) b.classList.remove('drag'); document.querySelectorAll('.pb-col.over').forEach((x) => x.classList.remove('over')); });
  $('pbBoard').addEventListener('dragover', (e) => { const col = e.target.closest('.pb-col'); if (!col || !dragId) return; e.preventDefault(); document.querySelectorAll('.pb-col.over').forEach((x) => { if (x !== col) x.classList.remove('over'); }); col.classList.add('over'); });
  $('pbBoard').addEventListener('drop', (e) => { const col = e.target.closest('.pb-col'); if (!col || !dragId) return; e.preventDefault(); col.classList.remove('over'); const id = dragId; dragId = ''; moveCard(id, col.dataset.stage); });
  document.addEventListener('keydown', (e) => { if (e.key !== 'Escape') return; if (!$('pbCard').hidden) closeCard(); else if (!$('pbPanel').hidden) closeBoard(); }, true);
}

// ---- Clienti attivi: stanno nella loro pagina; qui solo il numero e il pallino rosso se c'è da fare ----
function giorni(n) { return n === 1 ? '1 giorno' : n + ' giorni'; }
function dShort(iso) { return iso ? cap(new Date(iso + 'T12:00:00').toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })) : ''; }
async function loadClienti() {
  if (tvMode) return;
  try {
    const r = await fetch('${CLI_PATH}/api/clienti?lite=1', { cache: 'no-store' });
    if (!r.ok) return;
    const d = await r.json();
    setText('cliCount', String(d.clienti.filter((c) => !c.archived).length));
    $('cliOpen').classList.toggle('alert-on', d.todos.length > 0);
  } catch (e) {}
}
if (!tvMode) { loadClienti(); setInterval(loadClienti, 60000); }

</script>
</body>
</html>`;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const YM_RE = /^\d{4}-\d{2}$/;

// ---- Clienti attivi: inseriti a mano dalla dashboard (partenza, scadenza, incarichi presi).
// Stanno in un Durable Object: una sola copia, così due persone che scrivono insieme non si perdono modifiche.
const CLI_MAX = 500;
const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;
const dayNum = (s) => Math.round(Date.parse(s + "T12:00:00Z") / 86400000);
const daysBetween = (a, b) => dayNum(b) - dayNum(a);
const txt = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);

function applyClientiOp(list, body, today) {
  const op = body && body.op;
  const find = () => list.find((c) => c.id === body.id);
  const fields = (d, base) => {
    const c = { ...base };
    if ("nome" in d) c.nome = txt(d.nome, 80);
    if ("agenzia" in d) c.agenzia = txt(d.agenzia, 80);
    if ("zona" in d) c.zona = txt(d.zona, 80);
    if ("telefono" in d) c.telefono = txt(d.telefono, 30);
    if ("note" in d) c.note = txt(d.note, 500);
    if ("sheet" in d) c.sheetId = sheetIdOf(d.sheet);
    // Account pubblicitario Meta del cliente (solo le cifre, senza "act_"). Vuoto = lo trovo io dal foglio.
    if ("adAccount" in d) c.adAccount = (String(d.adAccount || "").match(/\d{3,25}/) || [""])[0];
    if ("amount" in d) { const a = Math.round(Number(String(d.amount).replace(",", ".")) * 100) / 100; c.amount = a >= 0 && a <= 1000000 ? a : 0; }
    if ("start" in d) c.start = ISO_RE.test(d.start || "") ? d.start : c.start;
    if (!c.start) c.start = today;
    // I 30 giorni partono quando parte la pubblicità, non quando si chiude.
    if ("adsStart" in d) c.adsStart = ISO_RE.test(d.adsStart || "") ? d.adsStart : null;
    c.end = c.adsStart ? addDays(c.adsStart, 30) : null;
    return c;
  };
  if (op === "add") {
    if (list.length >= CLI_MAX) return { error: "Troppi clienti in archivio." };
    const c = fields(body.data || {}, { id: toHex(crypto.getRandomValues(new Uint8Array(6))), adsStart: null, end: null, incarichi: [], upsellDone: null, callDone: null, archived: false, createdAt: today });
    if (!c.nome) return { error: "Scrivi il nome del cliente." };
    if (c.adsStart && c.end < c.adsStart) return { error: "La scadenza non può venire prima della partenza della pubblicità." };
    return { list: [...list, c] };
  }
  if (op === "sync") {
    const have = new Set(list.map((x) => x.id));
    const add = [];
    for (const it of Array.isArray(body.items) ? body.items.slice(0, 200) : []) {
      const id = "ghl:" + txt(it.oppId, 40);
      if (have.has(id) || !ISO_RE.test(it.day || "")) continue;
      const same = it.contactId && list.concat(add).find((x) => x.contactId === it.contactId && !x.deleted && !x.mergedInto);
      add.push({ id, source: "ghl", nome: txt(it.nome, 80) || "Cliente", agenzia: txt(it.agenzia, 80), zona: "", telefono: txt(it.telefono, 30), note: "",
        start: it.day, adsStart: null, end: null, amount: Number(it.amount) || 0, seller: txt(it.seller, 30), incarichi: [], upsellDone: null, callDone: null,
        contactId: txt(it.contactId, 40), mergedInto: same ? same.id : null,
        archived: daysBetween(it.day, today) > 90, createdAt: today });
      have.add(id);
    }
    if (list.length + add.length > CLI_MAX) return { error: "Troppi clienti in archivio." };
    return { list: [...list, ...add] };
  }
  if (op === "link") {
    const map = body.map && typeof body.map === "object" ? body.map : {};
    let next0 = list.map((x) => (map[x.id] && !x.contactId ? { ...x, contactId: txt(map[x.id], 40) } : x));
    const first = {};
    for (const x of [...next0].sort((a, b) => (a.start || "").localeCompare(b.start || "") || (a.createdAt || "").localeCompare(b.createdAt || ""))) {
      if (!x.contactId || x.deleted || x.mergedInto) continue;
      if (!first[x.contactId]) first[x.contactId] = x.id;
    }
    next0 = next0.map((x) => (x.contactId && !x.deleted && !x.mergedInto && !x.keepApart && first[x.contactId] && first[x.contactId] !== x.id ? { ...x, mergedInto: first[x.contactId] } : x));
    return { list: next0 };
  }
  const c = find();
  if (!c || c.deleted) return { error: "Cliente non trovato." };
  let next;
  if (op === "update") {
    next = fields(body.data || {}, { ...c, adsStart: adsOf(c) });
    if (!next.nome) return { error: "Scrivi il nome del cliente." };
    if (next.adsStart && next.end < next.adsStart) return { error: "La scadenza non può venire prima della partenza della pubblicità." };
    if (next.end !== c.end) next.callDone = null; // nuova scadenza: il promemoria riparte
  } else if (op === "ads") {
    if (body.undo) next = { ...c, adsStart: null, end: null, callDone: null };
    else {
      if (!ISO_RE.test(body.date || "")) return { error: "Scegli il giorno in cui è partita la pubblicità." };
      next = { ...c, adsStart: body.date, end: addDays(body.date, 30), callDone: null };
    }
  } else if (op === "incarico") {
    const inc = [...(c.incarichi || [])];
    if (body.delta === 1 && inc.length < 999) inc.push(today);
    else if (body.delta === -1) inc.pop();
    next = { ...c, incarichi: inc };
  } else if (op === "done" && body.what === "upsell") {
    const ups = [...(c.upsells || [])];
    if (body.undo) ups.pop();
    else {
      const amount = Math.round(Number(body.amount) * 100) / 100;
      if (!(amount >= 0 && amount <= 1000000)) return { error: "Scrivi quanto avete incassato con l'upsell." };
      ups.push({ day: today, amount, ts: Date.now() });
    }
    next = { ...c, upsells: ups, upsellDone: ups.length ? ups[ups.length - 1].day : null };
  } else if (op === "done" && body.what === "skip") {
    next = { ...c, upsellSkip: body.undo ? null : today };
  } else if (op === "done") {
    if (body.what !== "call") return { error: "Azione non valida." };
    next = { ...c, callDone: body.undo ? null : today };
  } else if (op === "merge") {
    const into = list.find((x) => x.id === body.into && !x.deleted && !x.mergedInto);
    if (!into || into.id === c.id) return { error: "Scegli il cliente in cui unirlo." };
    return { list: list.map((x) => (x.id === c.id ? { ...x, mergedInto: into.id } : x)) };
  } else if (op === "unmerge") {
    next = { ...c, mergedInto: null, keepApart: true };
  } else if (op === "archive") {
    next = { ...c, archived: !!body.archived };
  } else if (op === "delete") {
    if (c.source === "ghl") return { list: list.map((x) => (x.id === c.id ? { id: c.id, deleted: true } : x)) };
    return { list: list.filter((x) => x.id !== c.id) };
  } else {
    return { error: "Azione non valida." };
  }
  return { list: list.map((x) => (x.id === c.id ? next : x)) };
}

// Giorno di partenza della pubblicità. Le schede salvate prima di questa regola: quelle arrivate da
// GoHighLevel aspettano la pubblicità, quelle inserite a mano erano già partite il giorno di partenza.
function adsOf(c) {
  if (c.adsStart !== undefined) return c.adsStart;
  return c.source === "ghl" ? null : c.start;
}

// Cosa fare adesso: pubblicità da far partire, upsell a 3 incarichi, chiamata alla scadenza e 5 giorni prima.
function clientiView(list, today) {
  const merged = {};
  for (const c of list) if (c.mergedInto && !c.deleted) (merged[c.mergedInto] = merged[c.mergedInto] || []).push(c);
  const clienti = list.filter((c) => !c.deleted && !c.mergedInto).map((c0) => {
    const adsStart = adsOf(c0);
    const c = { ...c0, adsStart, end: adsStart ? addDays(adsStart, 30) : null };
    const count = (c.incarichi || []).length;
    const sinceClose = daysBetween(c.start, today);
    const period = adsStart ? Math.max(1, daysBetween(adsStart, c.end)) : 30;
    const day = adsStart ? daysBetween(adsStart, today) : -1;
    const left = adsStart ? daysBetween(today, c.end) : 999;
    let status = "attivo";
    if (c.archived) status = "archiviato";
    else if (!adsStart) status = count >= 3 && !c.upsellDone && !c.upsellSkip ? "upsell" : "attesa";
    else if (count >= 3 && !c.upsellDone && !c.upsellSkip) status = "upsell";
    else if (left <= 0 && !c.callDone) status = "scaduto";
    else if (left <= 5 && !c.callDone) status = "chiama";
    else if (c.upsellDone) status = "upsell-fatto";
    else if (c.callDone && left <= 5) status = "chiamato";
    const extra = (merged[c.id] || []).map((x) => ({ id: x.id, nome: x.nome, amount: Number(x.amount) || 0, day: x.start }));
    const upTot = (c.upsells || []).reduce((s, u) => s + (Number(u.amount) || 0), 0) + extra.reduce((s, x) => s + x.amount, 0);
    c.extra = extra;
    return { ...c, count, day, left, period, sinceClose, progress: adsStart ? Math.max(0, Math.min(1, day / period)) : 0, status, paid: round2((Number(c.amount) || 0) + upTot), upsellTot: round2(upTot) };
  });
  const todos = [];
  for (const c of clienti) {
    if (c.archived) continue;
    if (!c.adsStart && c.sinceClose >= 7) todos.push({ id: c.id, kind: "ads", rank: 3, nome: c.nome, count: c.count, left: -c.sinceClose, since: c.sinceClose });
    if (c.adsStart && c.day < 0) continue;
    if (c.status === "upsell") todos.push({ id: c.id, kind: "upsell", rank: 1, nome: c.nome, count: c.count, left: c.left });
    else if (c.status === "scaduto") todos.push({ id: c.id, kind: "scaduto", rank: 0, nome: c.nome, count: c.count, left: c.left });
    else if (c.status === "chiama") todos.push({ id: c.id, kind: "chiama", rank: 2, nome: c.nome, count: c.count, left: c.left });
  }
  todos.sort((a, b) => a.rank - b.rank || a.left - b.left);
  clienti.sort((a, b) => (a.archived - b.archived) || (!a.adsStart - !b.adsStart) || (a.end || a.start).localeCompare(b.end || b.start) || a.nome.localeCompare(b.nome));
  return { today, clienti, todos };
}

export class ClientiStore {
  constructor(ctx) { this.ctx = ctx; }
  async fetch(request) {
    const list = (await this.ctx.storage.get("clienti")) || [];
    if (request.method === "GET") return Response.json(list);
    const body = await request.json().catch(() => ({}));
    const out = applyClientiOp(list, body, body.today || romeDate());
    if (out.error) return Response.json(out, { status: 400 });
    await this.ctx.storage.put("clienti", out.list);
    return Response.json(out.list);
  }
}

let clientiCache = { at: 0, list: null };
async function clientiList(env) {
  if (clientiCache.list && Date.now() - clientiCache.at < 20000) return clientiCache.list;
  const out = await clientiStore(env, null);
  if (out.list) clientiCache = { at: Date.now(), list: out.list };
  return out.list || [];
}
// Upsell segnati in dashboard: incassi del giorno in cui li segni, come le vinte di GoHighLevel.
function upsellIncassi(list) {
  const out = [];
  for (const c of list) {
    if (c.deleted) continue;
    (c.upsells || []).forEach((u, i) => {
      if (!(u.amount > 0) || !ISO_RE.test(u.day || "")) return;
      out.push({ id: "up:" + c.id + ":" + i, name: c.nome, amount: u.amount, ts: u.ts || Date.parse(u.day + "T12:00:00Z"), day: u.day, seller: "", upsell: true, manual: true });
    });
  }
  return out;
}

// ---- Fogli Google dei clienti: i lead di Facebook arrivano lì (una riga per lead, colonna A "l:…", colonna B la data).
// Il foglio va condiviso "chiunque abbia il link può visualizzare". Letto al massimo ogni 5 minuti.
const SHEET_RE = /\/spreadsheets\/d\/([A-Za-z0-9_-]{20,80})/;
function sheetIdOf(v) {
  const s = String(v || "").trim();
  const m = s.match(SHEET_RE);
  if (m) return m[1];
  return /^[A-Za-z0-9_-]{30,80}$/.test(s) ? s : "";
}
function parseCsv(text) {
  const rows = []; let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
const APPT_RE = /fissat|visita|appuntament|\bapp\b|\bapp\.|sopralluogo/i;
// Incarico preso: nelle note del lead c'è scritto incarico, mandato, firmato o acquisito (e non "non ...").
const INC_RE = /incaric|mandat|firmat|acquisit/i;
const INC_NO_RE = /\bnon\b[^.;!]{0,25}(incaric|mandat|firm|acquisi)|altr[ao] agenzi|gi[àa] (in |con )?(incaric|mandat|esclusiv)/i;
// Le note sono nelle colonne dopo il telefono; tolgo le intestazioni e lo stato di Facebook ("CREATED").
const NOTE_SKIP = new Set(["created", "id", "platform", "email", "priority", "true", "false", "fb", "ig"]);
function noteOf(r) {
  return r.slice(19, 40).map((v) => String(v || "").trim())
    .filter((v) => v && !NOTE_SKIP.has(v.toLowerCase()) && !(/_/.test(v) && !/\s/.test(v)) && !/^p:/.test(v))
    .join(" · ").slice(0, 200);
}
function sheetStats(rows, adsStart, today) {
  const seenIds = new Set(), leads = [], campaigns = new Set();
  for (const r of rows) {
    const id = String(r[0] || "").trim();
    if (!/^l:\d{6,}$/.test(id) || seenIds.has(id)) continue;
    if (r.slice(12, 19).some((v) => /<test lead/i.test(v || ""))) continue; // lead di prova di Facebook
    const t = Date.parse(String(r[1] || "").trim());
    if (!t) continue;
    seenIds.add(id);
    const camp = String(r[6] || "").match(/^c:(\d{6,25})$/);
    if (camp) campaigns.add(camp[1]);
    const note = noteOf(r);
    leads.push({ t, day: ROME_DAY.format(new Date(t)), nome: txt(r[16], 60), zona: txt(r[13], 60), note, inc: INC_RE.test(note) && !INC_NO_RE.test(note) });
  }
  leads.sort((a, b) => b.t - a.t);
  const from7 = addDays(today, -6), days = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13));
  const perDay = Object.fromEntries(days.map((d) => [d, 0]));
  for (const l of leads) if (l.day in perDay) perDay[l.day]++;
  const since = adsStart ? leads.filter((l) => l.day >= adsStart) : leads;
  return {
    total: leads.length, sinceAds: since.length,
    today: leads.filter((l) => l.day === today).length,
    last7: leads.filter((l) => l.day >= from7).length,
    lastAt: leads.length ? leads[0].t : null,
    firstDay: leads.length ? leads[leads.length - 1].day : null,
    appts: since.filter((l) => APPT_RE.test(l.note)).length,
    incarichi: since.filter((l) => l.inc).length,
    incList: since.filter((l) => l.inc).slice(0, 20).map((l) => ({ nome: l.nome, note: l.note, day: l.day })),
    campaigns: [...campaigns].slice(0, 10),
    perDay: days.map((d) => perDay[d]),
    recent: leads.slice(0, 3).map((l) => ({ t: l.t, nome: l.nome, zona: l.zona, note: l.note })),
  };
}
const sheetCache = new Map();
async function readSheet(id) {
  const hit = sheetCache.get(id);
  if (hit && Date.now() - hit.at < 300000) return hit.res;
  let res;
  try {
    const r = await fetch(`https://docs.google.com/spreadsheets/d/${id}/gviz/tq?tqx=out:csv&headers=0`, { headers: { Accept: "text/csv" }, signal: AbortSignal.timeout(9000) });
    const ct = r.headers.get("content-type") || "";
    if (!r.ok || !ct.includes("csv")) res = { error: r.status === 401 || r.status === 403 || ct.includes("html") ? "privato" : "errore" };
    else res = { rows: parseCsv(await r.text()) };
  } catch (e) { res = { error: "errore" }; }
  if (sheetCache.size > 200) sheetCache.clear();
  sheetCache.set(id, { at: Date.now(), res });
  return res;
}
async function withSheets(view) {
  await Promise.all(view.clienti.map(async (c) => {
    if (!c.sheetId || c.archived) return;
    const res = await readSheet(c.sheetId);
    c.leads = res.error ? { error: res.error } : sheetStats(res.rows, c.adsStart, view.today);
  }));
  // Pubblicità partita da almeno 3 giorni e nessun lead negli ultimi 3: qualcosa non va nelle campagne.
  for (const c of view.clienti) {
    if (c.archived || !c.leads) continue;
    if (c.leads.error) { view.todos.push({ id: c.id, kind: "foglio", rank: 4, nome: c.nome, count: c.count, left: 0 }); continue; }
    if (c.adsStart && c.day >= 3 && c.left > 0) {
      const quiet = c.leads.lastAt ? Math.floor((Date.now() - c.leads.lastAt) / 86400000) : c.day;
      if (quiet >= 3) view.todos.push({ id: c.id, kind: "nolead", rank: 2, nome: c.nome, count: c.count, left: quiet });
    }
  }
  view.todos.sort((a, b) => a.rank - b.rank || a.left - b.left);
  return view;
}

// ---- Meta (Facebook Ads): spesa e CPL dall'account pubblicitario di ogni cliente ----
// Serve il segreto META_TOKEN su Cloudflare (token di un utente di sistema del Business Manager, permesso ads_read).
const META_API = "https://graph.facebook.com/v21.0";
const metaCache = new Map();
async function metaGet(env, path, ttl) {
  const hit = metaCache.get(path);
  if (hit && (ttl === Infinity || Date.now() - hit.at < ttl)) return hit.res;
  let res;
  try {
    const r = await fetch(META_API + path, { headers: { Authorization: `Bearer ${env.META_TOKEN}`, Accept: "application/json" }, signal: AbortSignal.timeout(10000) });
    const d = await r.json().catch(() => ({}));
    res = r.ok ? { data: d } : { error: (d.error && d.error.code === 190) ? "token" : (r.status === 400 || r.status === 403) && d.error && /permission|access/i.test(d.error.message || "") ? "permesso" : "errore", detail: String((d.error && d.error.message) || r.status).slice(0, 160) };
  } catch (e) { res = { error: "errore", detail: "Meta non raggiungibile" }; }
  if (metaCache.size > 500) metaCache.clear();
  if (!res.error || res.error !== "errore") metaCache.set(path, { at: Date.now(), res });
  return res;
}
const LEAD_TYPES = ["lead", "onsite_conversion.lead_grouped", "leadgen_grouped", "offsite_conversion.fb_pixel_lead"];
function pickAction(list) {
  for (const t of LEAD_TYPES) { const a = (list || []).find((x) => x.action_type === t); if (a) return Number(a.value) || 0; }
  return null;
}
// Incarichi: quelli scritti nel foglio o segnati a mano (il numero più alto). CAC = spesa ÷ incarichi.
function withCac(view) {
  for (const c of view.clienti) {
    const sheetInc = c.leads && !c.leads.error ? c.leads.incarichi : 0;
    c.inc = Math.max(c.count || 0, sheetInc || 0);
    c.cac = c.ads && c.ads.spend > 0 && c.inc > 0 ? round2(c.ads.spend / c.inc) : null;
  }
  return view;
}
async function withMeta(view, env) {
  if (!env.META_TOKEN) { view.meta = { ok: false, reason: "token" }; return withCac(view); }
  const acc = await metaGet(env, "/me/adaccounts?fields=name,account_id,currency&limit=500", 600000);
  if (acc.error === "token") { view.meta = { ok: false, reason: "scaduto" }; return withCac(view); }
  const accounts = acc.data && Array.isArray(acc.data.data) ? acc.data.data.map((a) => ({ id: String(a.account_id), name: txt(a.name, 80) })) : [];
  view.meta = { ok: true, accounts };
  await Promise.all(view.clienti.map(async (c) => {
    if (c.archived) return;
    let act = c.adAccount || "", auto = false;
    // Nessun account scelto: lo ricavo dalla campagna che ha portato i lead nel foglio.
    if (!act && c.leads && c.leads.campaigns) {
      for (const cid of c.leads.campaigns) {
        const r = await metaGet(env, `/${cid}?fields=account_id`, Infinity);
        if (r.data && r.data.account_id) { act = String(r.data.account_id); auto = true; break; }
      }
    }
    if (!act) { c.ads = { none: true }; return; }
    const since = c.adsStart || (c.leads && c.leads.firstDay) || addDays(view.today, -29);
    const name = (accounts.find((a) => a.id === act) || {}).name || "";
    if (since > view.today) { c.ads = { act, auto, name, since, spend: 0, leads: 0, cpl: null }; return; }
    const range = encodeURIComponent(JSON.stringify({ since, until: view.today }));
    const r = await metaGet(env, `/act_${act}/insights?level=account&fields=spend,actions,cost_per_action_type&time_range=${range}`, 600000);
    if (r.error) { c.ads = { act, auto, name, since, error: r.error, detail: r.detail }; return; }
    const row = (r.data.data || [])[0] || {};
    const spend = round2(Number(row.spend) || 0), leads = pickAction(row.actions);
    let cpl = pickAction(row.cost_per_action_type);
    if (cpl == null && leads) cpl = spend / leads;
    c.ads = { act, auto, name, since, spend, leads: leads || 0, cpl: cpl != null ? round2(cpl) : null };
  }));
  return withCac(view);
}
async function enrich(view, env) {
  return withMeta(await withSheets(view), env);
}

// Sposta un'opportunità della VENDITA PIPELINE in un'altra fase, direttamente su GoHighLevel.
// CHIUSO VINTO la segna vinta (entra nell'incassato), PERSO e FUORI TARGET la segnano persa, le altre aperta.
const GHL_LOST_STAGES = ["3b604e9a-", "fa6ce1d8-"];
async function moveOpportunity(env, id, stageId) {
  if (!/^[A-Za-z0-9_-]{6,40}$/.test(id || "")) return { error: "Opportunità non valida." };
  const g = await readGHL(env);
  const order = g.stageOrder || GHL_STAGES.map((st) => st.id);
  if (!order.includes(stageId)) return { error: "Fase non valida." };
  const cur = await ghl(env, `/opportunities/${id}`).catch(() => null);
  const o = cur && (cur.opportunity || cur);
  if (!o || o.pipelineId !== GHL_PIPELINE) return { error: "Questa opportunità non è nella VENDITA PIPELINE." };
  const status = GHL_AFTER_SALE.includes(stageId) ? "won" : GHL_LOST_STAGES.some((p) => stageId.startsWith(p)) ? "lost" : "open";
  const body = { pipelineId: GHL_PIPELINE, pipelineStageId: stageId };
  if (o.status !== status) body.status = status;
  const r = await fetch(GHL_API + `/opportunities/${id}`, {
    method: "PUT",
    headers: { Authorization: `Bearer ${env.GHL_TOKEN}`, Version: "2021-07-28", Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!r.ok) {
    const t = await r.text().catch(() => "");
    return { error: r.status === 401 || r.status === 403 ? "GoHighLevel non dà il permesso di spostare le opportunità." : "GoHighLevel ha rifiutato lo spostamento (" + r.status + ").", detail: t.slice(0, 200) };
  }
  ghlCache = { at: 0, data: null };
  return { ok: true, status };
}

// Senza il Durable Object (prove in locale) si usa il KV: va bene per provare, non per due persone insieme.
async function clientiStore(env, body) {
  if (env.CLIENTI) {
    const stub = env.CLIENTI.get(env.CLIENTI.idFromName("clienti"));
    const r = await stub.fetch("https://clienti/", body ? { method: "POST", body: JSON.stringify({ ...body, today: romeDate() }) } : {});
    const d = await r.json();
    if (r.ok) clientiCache = { at: Date.now(), list: d };
    return r.ok ? { list: d } : { error: d.error || "Errore" };
  }
  const kv = env.ACADEMY_PROGRESS;
  const list = JSON.parse((await kv.get("clienti:v1")) || "[]");
  if (!body) return { list };
  const out = applyClientiOp(list, body, romeDate());
  if (!out.error) { await kv.put("clienti:v1", JSON.stringify(out.list)); clientiCache = { at: Date.now(), list: out.list }; }
  return out;
}

export async function handleDashboard(request, env, url) {
  const kv = env.ACADEMY_PROGRESS;
  if (!kv) return new Response("KV not configured", { status: 500 });
  const path = url.pathname.replace(/\/+$/, "");

  // Il cookie vale solo sotto /dashboardvenditatop: la scorciatoia /tv porta lì.
  // La versione TV non c'è più: /tv e /dashboardvenditatop/tv portano alla dashboard normale.
  if (path === TV_PATH || path === `${DASH_PATH}/tv`) return new Response(null, { status: 302, headers: { Location: DASH_PATH } });

  if (path === `${DASH_PATH}/login` && request.method === "POST") {
    const form = await request.formData();
    const ok = await checkDashPassword((form.get("password") || "").toString());
    const tv = false;
    const next = url.searchParams.get("next") === "clienti" ? CLI_PATH : DASH_PATH;
    if (!ok) return html(loginPage("Password non corretta.", tv, next));
    const token = toHex(crypto.getRandomValues(new Uint8Array(32)));
    await kv.put(`dashsess:${token}`, "1", { expirationTtl: DASH_SESSION_DAYS * 86400 });
    return new Response(null, {
      status: 302,
      headers: {
        Location: next,
        "Set-Cookie": `${DASH_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${DASH_SESSION_DAYS * 86400}`,
      },
    });
  }

  const loggedIn = await isLoggedIn(request, kv);

  if (path === `${DASH_PATH}/api/clienti` || path === `${CLI_PATH}/api/clienti`) {
    if (!loggedIn) return json({ error: "unauthorized" }, 401);
    if (request.method === "GET") {
      let out = { list: await clientiList(env) };
      const g = env.GHL_TOKEN ? await readGHL(env).catch(() => null) : null;
      if (g && out.list) {
        const have = new Set(out.list.map((x) => x.id));
        const items = g.closedClients.filter((it) => !have.has("ghl:" + it.oppId));
        if (items.length) { const synced = await clientiStore(env, { op: "sync", items }); if (synced.list) out = synced; }
        // Clienti arrivati prima che salvassi il contatto: lo aggiungo, e chi ha comprato due volte diventa un cliente solo.
        const byOpp = Object.fromEntries(g.closedClients.map((it) => ["ghl:" + it.oppId, it.contactId]));
        const map = {};
        for (const c of out.list) if (c.source === "ghl" && !c.contactId && byOpp[c.id]) map[c.id] = byOpp[c.id];
        if (Object.keys(map).length) { const linked = await clientiStore(env, { op: "link", map }); if (linked.list) out = linked; }
      }
      const view = { ...clientiView(out.list || [], romeDate()), ghl: !!g };
      return json(url.searchParams.get("lite") ? view : await enrich(view, env));
    }
    if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
    if (!(request.headers.get("Content-Type") || "").includes("application/json")) return json({ error: "Formato non valido." }, 415);
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") return json({ error: "Formato non valido." }, 400);
    const out = await clientiStore(env, body);
    if (out.error) return json({ error: out.error }, 400);
    // Upsell chiuso su un cliente arrivato da GoHighLevel: l'opportunità va in CHIUSO 2 (annullato: torna in CHIUSO VINTO).
    let ghlNote = "";
    const cid = String(body.id || "");
    if (body.op === "done" && body.what === "upsell" && cid.startsWith("ghl:") && env.GHL_TOKEN) {
      const c = out.list.find((x) => x.id === cid);
      const target = body.undo ? ((c && (c.upsells || []).length) ? null : GHL_WON_STAGE) : GHL_UPSELL_STAGE;
      if (target) {
        const mv = await moveOpportunity(env, cid.slice(4), target).catch(() => ({ error: "GoHighLevel non raggiungibile." }));
        if (mv.error) ghlNote = "Incasso salvato, ma su GoHighLevel non l'ho spostato: " + mv.error;
      }
    }
    return json({ ...(await enrich(clientiView(out.list, romeDate()), env)), ghlNote });
  }

  if (path === `${DASH_PATH}/api/pipeline`) {
    if (!loggedIn) return json({ error: "unauthorized" }, 401);
    if (!env.GHL_TOKEN) return json({ error: "GoHighLevel non collegato." }, 503);
    if (request.method === "GET") {
      const g = await readGHL(env).catch(() => null);
      if (!g) return json({ error: "GoHighLevel non raggiungibile." }, 502);
      const order = g.stageOrder || GHL_STAGES.map((st) => st.id);
      return json({ stages: order.map((id) => ({ id, name: g.stageNames[id] || id, owner: (GHL_STAGES.find((x) => x.id === id) || {}).owner || "" })), cards: g.board });
    }
    if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
    if (!(request.headers.get("Content-Type") || "").includes("application/json")) return json({ error: "Formato non valido." }, 415);
    const body = await request.json().catch(() => null);
    if (!body) return json({ error: "Formato non valido." }, 400);
    const out = await moveOpportunity(env, String(body.id || ""), String(body.stage || "")).catch(() => ({ error: "GoHighLevel non raggiungibile." }));
    return out.error ? json(out, 400) : json(out);
  }

  if (path === `${DASH_PATH}/api`) {
    if (!loggedIn) return json({ error: "unauthorized" }, 401);
    if (request.method !== "GET") return new Response("Method not allowed", { status: 405 });
    const today = romeDate();
    const ym = YM_RE.test(url.searchParams.get("month") || "") ? url.searchParams.get("month") : today.slice(0, 7);
    return json(await payload(ym, today, env));
  }

  if (path === CLI_PATH) {
    return html(loggedIn ? clientiPage() : loginPage(null, false, CLI_PATH));
  }

  if (path === DASH_PATH || path === `${DASH_PATH}/login`) {
    return html(loggedIn ? dashboardPage(false) : loginPage(null));
  }

  return new Response(null, { status: 302, headers: { Location: DASH_PATH } });
}

// ---- Pagina Clienti attivi: /dashboardclienti ----
function clientiPage() {
  return `<!DOCTYPE html>
<html lang="it">
<head>
${BASE_HEAD}
<title>Clienti attivi · Vendita Uno</title>
<style>
${GLASS_CSS}
${CLI_CSS}
  .wrap { max-width: 1240px; margin: 0 auto; padding: clamp(14px, 2vw, 32px); display: grid; gap: 16px; }
  .ctop { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
  .ctop img { height: 28px; }
  .ctop h1 { font-family: var(--serif); font-weight: 400; font-size: clamp(2rem, 3.4vw, 3rem); line-height: 1; color: var(--bone); margin: 0 auto 0 8px; }
  .ctop a.navl { color: var(--bone-2); text-decoration: none; padding: 9px 16px; border-radius: 999px; font-weight: 600; }
  .ctop a.navl:hover { color: var(--bone); }
  .ctop #cliOpen { margin-left: 0; cursor: default; }
  .sum { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
  .sum div { padding: 16px 18px; border-radius: 22px; }
  .sum b { display: block; font-size: clamp(1.7rem, 2.6vw, 2.4rem); font-weight: 600; color: var(--bone); letter-spacing: -0.03em; line-height: 1.05; }
  .sum span { color: var(--bone-3); font-size: 0.85rem; }
  .todo { grid-column: auto; }
  .cli-ov { position: static; inset: auto; z-index: auto; background: none; -webkit-backdrop-filter: none; backdrop-filter: none; display: block; }
  .cli-panel { width: 100%; height: auto; overflow: visible; border-radius: 30px; }
  .cli-x { display: none; }
  .cli-list { grid-template-columns: repeat(auto-fill, minmax(min(100%, 560px), 1fr)); }
  .cli { align-content: start; grid-template-columns: minmax(0, 1fr) auto; gap: 10px 14px; }
  .cli .cli-dates { grid-column: 1 / -1; order: 3; }
  .cli .cli-leads { order: 4; }
  .cli .cli-side { grid-column: 1 / -1; order: 5; flex-direction: row; justify-content: space-between; align-items: center; flex-wrap: wrap; }
  .cli .cli-note { order: 6; }
  .lnk { border: 0; background: none; padding: 0; font: inherit; color: #f6d27a; cursor: pointer; text-decoration: none; font-weight: 600; }
  .lnk:hover { text-decoration: underline; }
  .cli-leads { grid-column: 1 / -1; border-radius: 16px; padding: 12px 14px; background: rgba(0,0,0,0.2); box-shadow: inset 0 0 0 1px rgba(255,255,255,0.06); font-size: 0.88rem; }
  .cli-leads.none, .cli-leads.bad { display: flex; justify-content: space-between; gap: 10px; flex-wrap: wrap; color: var(--bone-3); }
  .cli-leads.bad span { color: #ffb2aa; }
  .cl-nums { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
  .cl-nums b { display: block; font-size: 1.35rem; font-weight: 600; color: var(--bone); }
  .cl-nums span { color: var(--bone-3); font-size: 0.76rem; }
  .cl-bars { display: flex; align-items: flex-end; gap: 3px; height: 34px; margin-top: 10px; }
  .cl-bars i { flex: 1; border-radius: 3px 3px 1px 1px; background: linear-gradient(180deg, #f2c14e, var(--gold)); }
  .cl-bars i.z { background: rgba(255,255,255,0.12); }
  .cl-foot { display: flex; justify-content: space-between; gap: 10px; margin-top: 8px; color: var(--bone-2); }
  .cl-recent { list-style: none; margin: 10px 0 0; padding: 10px 0 0; border-top: 1px solid rgba(255,255,255,0.08); display: grid; gap: 6px; }
  .cl-recent li { color: var(--bone-2); }
  .cl-recent b { color: var(--bone); font-weight: 600; }
  .cl-recent span { color: var(--bone-3); font-size: 0.8rem; }
  .cl-recent em { display: block; font-style: normal; color: #c9dbff; font-size: 0.8rem; }
  .mrg-sel { width: 100%; margin-top: 16px; font: inherit; font-size: 16px; color: var(--bone); background: rgba(0,0,0,0.28); border: 1px solid rgba(255,255,255,0.14); border-radius: 14px; padding: 12px; color-scheme: dark; }
  .cli-list { display: block; }
  .cli-tabs { display: inline-flex; gap: 4px; padding: 4px; border-radius: 999px; background: rgba(0,0,0,0.22); box-shadow: inset 0 0 0 1px rgba(255,255,255,0.08); }
  .cli-tabs button { border: 0; background: none; color: var(--bone-3); font: inherit; font-weight: 600; font-size: 0.86rem; padding: 7px 14px; border-radius: 999px; cursor: pointer; }
  .cli-tabs button.on { background: rgba(255,255,255,0.14); color: var(--bone); }
  .meta-note { padding: 14px 18px; border-radius: 20px; color: var(--bone-2); font-size: 0.92rem; }
  .meta-note b { color: var(--bone); }
  .tb { display: grid; gap: 6px; margin-top: 18px; }
  .tr { display: grid; grid-template-columns: minmax(0, 2.4fr) repeat(6, minmax(0, 1fr)); gap: 10px; align-items: center; padding: 14px 16px; border-radius: 18px; }
  .tr.th { padding-top: 0; padding-bottom: 2px; color: var(--bone-3); font-size: 0.74rem; letter-spacing: 0.06em; text-transform: uppercase; }
  .tr.row { background: rgba(255,255,255,0.04); box-shadow: inset 0 0 0 1px rgba(255,255,255,0.07); cursor: pointer; text-align: left; font: inherit; color: inherit; border: 0; width: 100%; }
  .tr.row:hover { background: rgba(255,255,255,0.08); }
  .tr.row.focus { box-shadow: inset 0 0 0 2px var(--gold); }
  .tr > span { min-width: 0; }
  .tr .c { text-align: right; font-variant-numeric: tabular-nums; }
  .tr .c b { font-size: 1.12rem; font-weight: 600; color: var(--bone); }
  .tr .c i { font-style: normal; color: var(--bone-3); }
  .tr .c em { font-style: normal; font-size: 0.8rem; color: #ffb2aa; }
  .tr .c.cac b { color: #f6d27a; }
  .tr .nm b { display: block; color: var(--bone); font-size: 1.02rem; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .tr .nm small { display: block; color: var(--bone-3); font-size: 0.8rem; margin-top: 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .tr .nm small.alert { color: #ffb2aa; }
  .tb-foot { color: var(--bone-3); font-size: 0.82rem; margin-top: 14px; line-height: 1.5; }
  .f-more { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; padding-top: 12px; border-top: 1px solid rgba(255,255,255,0.08); }
  .f-more .inc-man { display: inline-flex; align-items: center; gap: 8px; margin-right: auto; color: var(--bone-2); font-size: 0.88rem; }
  .f-more .inc-man button { width: 30px; height: 30px; padding: 0; }
  .f-more .inc-list { flex-basis: 100%; color: var(--bone-3); font-size: 0.82rem; }
  @media (max-width: 760px) {
    .tr.th { display: none; }
    .tr.row { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px 8px; padding: 14px; }
    .tr .nm { grid-column: 1 / -1; }
    .tr .c { text-align: left; }
    .tr .c::before { content: attr(data-l); display: block; color: var(--bone-3); font-size: 0.7rem; text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 2px; }
  }
  .todo-row.nolead .dot { background: #ff8a80; box-shadow: 0 0 0 4px rgba(255,138,128,0.18); }
  .todo-row.foglio .dot { background: #c9c2b5; }
  @media (max-width: 900px) { .sum { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  @media (max-width: 560px) {
    body { font-size: 14px; }
    .wrap { padding: 12px; gap: 12px; }
    .ctop img { height: 22px; }
    .ctop h1 { font-size: 1.7rem; flex-basis: 100%; margin: 4px 0 0; order: 3; }
    .ctop a.navl { padding: 6px 12px; font-size: 0.85rem; margin-left: auto; }
    .sum div { padding: 12px 14px; border-radius: 18px; }
    .cli-panel { padding: 14px 10px 24px; border-radius: 24px; }
    .cli-head-act { width: 100%; }
    .cli-form { grid-template-columns: minmax(0, 1fr); padding: 14px; }
    .cli-form input { font-size: 16px; }
    .cli { grid-template-columns: minmax(0, 1fr) auto; gap: 8px 10px; padding: 12px; }
    .cli-dates { grid-column: 1 / -1; order: 3; font-size: 0.8rem; }
    .cli-side { grid-column: 1 / -1; order: 5; flex-direction: row; justify-content: space-between; align-items: center; flex-wrap: wrap; }
    .cli-leads { order: 4; padding: 10px; }
    .cl-nums b { font-size: 1.1rem; }
    .cli-name .src { display: none; }
    .cli-inc .lab { display: none; }
    .cli-inc button { width: 30px; height: 30px; }
    .cli-inc .n { font-size: 1.25rem; }
    .cli-acts { flex-wrap: wrap; }
    .cli-acts button { font-size: 0.76rem; padding: 4px 6px; }
    .todo { padding: 14px 12px; border-radius: 22px; }
    .todo-row { grid-template-columns: 12px minmax(0, 1fr); font-size: 0.86rem; }
    .todo-row .acts { grid-column: 2; }
  }
</style>
</head>
<body class="pc">
<div class="wrap">
  <header class="ctop">
    <img src="/assets/img/logo.png" alt="Vendita Uno">
    <h1>Clienti attivi</h1>
    <span class="cli-open glass" id="cliOpen"><span>Clienti</span> <b class="num" id="cliCount">·</b></span>
    <a class="navl glass" href="${DASH_PATH}">Vendite</a>
  </header>
  <section class="sum" aria-label="Riepilogo">
    <div class="glass"><b class="num" id="sSpend">·</b><span>spesa ads</span></div>
    <div class="glass"><b class="num" id="sCpl">·</b><span>CPL medio</span></div>
    <div class="glass"><b class="num" id="sInc">·</b><span>incarichi presi</span></div>
    <div class="glass"><b class="num" id="sCac">·</b><span>CAC medio</span></div>
  </section>
  <div class="meta-note glass" id="metaNote" hidden></div>
${CLI_HTML.replace('id="cliPanel" hidden', 'id="cliPanel"')}
  <div class="todo glass" id="todo" hidden></div>
</div>
<script>
const API = '${CLI_PATH}/api';
const tvMode = false;
let curMonth = null;
function refresh() {}
const $ = (id) => document.getElementById(id);
function grp(n) {
  const s = String(Math.abs(Math.round(n)));
  let out = '';
  for (let i = 0; i < s.length; i++) { if (i && (s.length - i) % 3 === 0) out += '.'; out += s[i]; }
  return (n < 0 && Math.round(n) !== 0 ? '-' : '') + out;
}
const money0 = (n) => '€ ' + grp(n);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const lastSet = {};
function setHTML(id, html) { if (lastSet[id] === html) return; lastSet[id] = html; $(id).innerHTML = html; }
function setText(id, text) { if (lastSet[id] === text) return; lastSet[id] = text; $(id).textContent = text; }
${CLI_JS}
// In questa pagina l'elenco è sempre aperto.
function openClienti(focusId) {
  if (focusId) { const c = cli.clienti.find((x) => x.id === focusId); cliTab = c && c.archived ? 'archiviati' : 'attivi'; }
  renderClienti();
  if (focusId) { const row = document.querySelector('.tr.row[data-id="' + CSS.escape(focusId) + '"]'); if (row) { row.scrollIntoView({ block: 'center', behavior: 'smooth' }); row.classList.add('focus'); } }
}
function closeClienti() { closeForm(); }
const baseRenderTodo = renderTodo;
const dash = '<i>—</i>';
const eur = (n) => n == null ? dash : '<b>' + money0(n) + '</b>';
renderTodo = function () {
  baseRenderTodo();
  const act = cli.clienti.filter((c) => !c.archived);
  const withAds = act.filter((c) => c.ads && c.ads.spend != null && !c.ads.error);
  const spend = withAds.reduce((a, c) => a + c.ads.spend, 0);
  const fbLeads = withAds.reduce((a, c) => a + (c.ads.leads || 0), 0);
  const inc = act.reduce((a, c) => a + (c.inc != null ? c.inc : c.count), 0);
  const incAds = withAds.reduce((a, c) => a + (c.inc || 0), 0);
  setText('sSpend', withAds.length ? money0(spend) : '—');
  setText('sCpl', fbLeads > 0 ? money0(spend / fbLeads) : '—');
  setText('sInc', grp(inc));
  setText('sCac', incAds > 0 && spend > 0 ? money0(spend / incAds) : '—');
  const m = cli.meta || {};
  const note = !m.ok ? (m.reason === 'scaduto'
      ? '<b>Il collegamento a Meta è scaduto.</b> Genera un nuovo token e sostituisci META_TOKEN su Cloudflare: spesa, CPL e CAC tornano da soli.'
      : '<b>Meta non è ancora collegato.</b> Spesa, CPL e CAC compaiono appena c’è il token META_TOKEN su Cloudflare. Lead, appuntamenti e incarichi arrivano già dai fogli Google.')
    : '';
  $('metaNote').hidden = !note; setHTML('metaNote', note);
  renderClienti();
};
function subLine(c) {
  if (c.archived) return '<small>Archiviato</small>';
  const bits = [];
  if (c.agenzia) bits.push(esc(c.agenzia));
  if (!c.adsStart) bits.push('ads non ancora partite');
  else if (c.day < 0) bits.push('ads dal ' + dShort(c.adsStart));
  else bits.push('giorno ' + Math.min(c.day + 1, c.period) + ' di ' + c.period + (c.left <= 0 ? ' · scaduto' : ''));
  if (!c.sheetId) return '<small class="alert">' + bits.join(' · ') + ' · manca il foglio Google</small>';
  if (c.leads && c.leads.error) return '<small class="alert">' + bits.join(' · ') + ' · foglio non leggibile</small>';
  return '<small>' + bits.join(' · ') + '</small>';
}
function spendCell(c) {
  const a = c.ads;
  if (!a) return dash;
  if (a.none) return c.adsStart ? '<em title="Scegli l’account Meta nella scheda del cliente">account?</em>' : dash;
  if (a.error) return '<em title="' + esc(a.detail || '') + '">' + (a.error === 'permesso' ? 'no accesso' : 'errore') + '</em>';
  return eur(a.spend);
}
function cliTr(c) {
  const L = c.leads && !c.leads.error ? c.leads : null;
  const a = c.ads && !c.ads.error && !c.ads.none ? c.ads : null;
  const leads = a ? a.leads : L ? (c.adsStart ? L.sinceAds : L.total) : null;
  return '<button type="button" class="tr row" data-id="' + esc(c.id) + '">' +
    '<span class="nm"><b>' + esc(c.nome) + '</b>' + subLine(c) + '</span>' +
    '<span class="c" data-l="Spesa">' + spendCell(c) + '</span>' +
    '<span class="c" data-l="Lead">' + (leads == null ? dash : '<b>' + grp(leads) + '</b>') + '</span>' +
    '<span class="c" data-l="CPL">' + (a ? eur(a.cpl) : dash) + '</span>' +
    '<span class="c" data-l="Appuntam.">' + (L ? '<b>' + grp(L.appts) + '</b>' : dash) + '</span>' +
    '<span class="c" data-l="Incarichi"><b>' + grp(c.inc != null ? c.inc : c.count) + '</b></span>' +
    '<span class="c cac" data-l="CAC">' + eur(c.cac) + '</span>' +
    '</button>';
}
renderClienti = function () {
  const list = cli.clienti.filter((c) => (cliTab === 'archiviati') === !!c.archived);
  setHTML('cliList', list.length
    ? '<div class="tb"><div class="tr th"><span>Cliente</span><span class="c">Spesa</span><span class="c">Lead</span><span class="c">CPL</span><span class="c">Appuntam.</span><span class="c">Incarichi</span><span class="c">CAC</span></div>' + list.map(cliTr).join('') + '</div>' +
      '<p class="tb-foot">Spesa, lead e CPL: dall’account pubblicitario Meta del cliente, da quando sono partite le ads. Incarichi: dal foglio Google, dove nella riga del lead c’è scritto “incarico” (o mandato, firmato), oppure segnati a mano. CAC = spesa ÷ incarichi.</p>'
    : '<div class="cli-empty">' + (cliTab === 'archiviati' ? 'Nessun cliente archiviato.' : 'Nessun cliente attivo.') + '</div>');
  document.querySelectorAll('.cli-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === cliTab));
};
// Scheda del cliente: dati, foglio, account Meta e azioni (incarichi a mano, upsell, unisci, archivia).
const baseOpenForm = openForm;
function moreHtml(c) {
  if (!c) return '';
  const L = c.leads && !c.leads.error ? c.leads : null;
  const list = L && L.incList && L.incList.length ? '<div class="inc-list">Incarichi dal foglio: ' + L.incList.map((x) => esc(x.nome || 'senza nome') + ' (' + dShort(x.day) + ')').join(', ') + '</div>' : '';
  const merged = (c.extra || []).length ? '<div class="inc-list">Unito: ' + c.extra.map((x) => esc(x.nome) + ' ' + money0(x.amount) + ' <button type="button" class="lnk" data-unmerge="' + esc(x.id) + '">separa</button>').join(', ') + '</div>' : '';
  const sheet = c.sheetId ? '<a class="lnk" href="https://docs.google.com/spreadsheets/d/' + esc(c.sheetId) + '" target="_blank" rel="noopener">Apri foglio</a>' : '';
  return '<span class="inc-man">Incarichi a mano <button type="button" class="btn-sec" data-act="minus" aria-label="Togli un incarico">−</button><b class="num">' + c.count + '</b><button type="button" class="btn-sec" data-act="plus" aria-label="Aggiungi un incarico">+</button></span>' +
    sheet +
    (c.archived
      ? '<button type="button" class="btn-sec" data-act="unarchive">Ripristina</button><button type="button" class="btn-sec" data-act="delete">Elimina</button>'
      : '<button type="button" class="btn-sec" data-act="upsell">Chiudi upsell</button>' +
        ((c.upsells || []).length ? '<button type="button" class="btn-sec" data-act="unupsell">Annulla ultimo upsell</button>' : '') +
        '<button type="button" class="btn-sec" data-act="merge">Unisci</button><button type="button" class="btn-sec" data-act="archive">Archivia</button>') +
    list + merged;
}
openForm = function (c) {
  baseOpenForm(c);
  const f = $('cliForm'), m = cli.meta || {};
  const lab = f.querySelector('.f-meta');
  lab.hidden = !m.ok;
  if (m.ok) {
    const cur = c && c.adAccount ? c.adAccount : '';
    const auto = c && c.ads && c.ads.auto ? ' (adesso: ' + (c.ads.name || c.ads.act) + ')' : '';
    const opts = (m.accounts || []).slice().sort((x, y) => x.name.localeCompare(y.name));
    if (cur && !opts.some((o) => o.id === cur)) opts.unshift({ id: cur, name: 'act_' + cur });
    f.adAccount.innerHTML = '<option value="">Automatico: lo trovo dalla campagna del foglio' + esc(auto) + '</option>' +
      opts.map((o) => '<option value="' + esc(o.id) + '">' + esc(o.name || o.id) + ' · ' + esc(o.id) + '</option>').join('');
    f.adAccount.value = cur;
  }
  $('cliMore').hidden = !c; setHTML('cliMore', moreHtml(c));
  f.scrollIntoView({ block: 'start', behavior: 'smooth' });
};
$('cliForm').onsubmit = async (e) => {
  e.preventDefault();
  const f = $('cliForm');
  const data = { nome: f.nome.value, agenzia: f.agenzia.value, zona: f.zona.value, telefono: f.telefono.value, start: f.start.value, adsStart: f.adsStart.value, note: f.note.value, sheet: f.sheet.value, amount: f.amount.value || 0 };
  if (!f.querySelector('.f-meta').hidden) data.adAccount = f.adAccount.value;
  if (await cliOp(cliEdit ? { op: 'update', id: cliEdit, data } : { op: 'add', data })) closeForm();
};
$('cliMore').onclick = async (e) => {
  const u = e.target.closest('[data-unmerge]'); if (u) { if (await cliOp({ op: 'unmerge', id: u.dataset.unmerge })) closeForm(); return; }
  const b = e.target.closest('button[data-act]'); if (!b || !cliEdit) return;
  const id = cliEdit, c = cli.clienti.find((x) => x.id === id); if (!c) return;
  const a = b.dataset.act;
  if (a === 'plus' || a === 'minus') {
    if (a === 'minus' && c.count <= 0) return;
    if (await cliOp({ op: 'incarico', id, delta: a === 'plus' ? 1 : -1 })) { const n = cli.clienti.find((x) => x.id === id); if (n) setHTML('cliMore', moreHtml(n)); }
  }
  else if (a === 'upsell') askUpsell(id);
  else if (a === 'unupsell') { if (confirm('Annullare l’ultimo upsell di ' + c.nome + '? L’incasso viene tolto.')) cliOp({ op: 'done', id, what: 'upsell', undo: true }).then((ok) => { if (ok) closeForm(); }); }
  else if (a === 'merge') askMerge(id);
  else if (a === 'archive') { if (await cliOp({ op: 'archive', id, archived: true })) closeForm(); }
  else if (a === 'unarchive') { if (await cliOp({ op: 'archive', id, archived: false })) closeForm(); }
  else if (a === 'delete') { if (confirm('Eliminare ' + c.nome + ' per sempre?')) { if (await cliOp({ op: 'delete', id })) closeForm(); } }
};
$('upsForm').addEventListener('submit', () => setTimeout(() => { if ($('upsDlg').hidden) closeForm(); }, 400));
$('mrgForm').addEventListener('submit', () => setTimeout(() => { if ($('mrgDlg').hidden) closeForm(); }, 400));
$('cliList').onclick = (e) => {
  const r = e.target.closest('.tr.row'); if (!r) return;
  const c = cli.clienti.find((x) => x.id === r.dataset.id); if (c) openForm(c);
};
</script>
</body>
</html>`;
}

// ---- Pezzi della pagina Clienti attivi (stile, finestre, codice) ----
const CLI_CSS = `  /* Finestrella importo upsell */
  .ups-ov { position: fixed; inset: 0; z-index: 40; display: flex; align-items: center; justify-content: center; padding: 16px; background: rgba(10,9,7,0.6); -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px); }
  .ups-box { width: min(420px, calc(100vw - 32px)); max-width: 100%; padding: 24px; border-radius: 26px; background: linear-gradient(180deg, rgba(255,255,255,0.08), rgba(255,255,255,0.02)), rgba(30,27,22,0.92); }
  .ups-box h3 { font-family: var(--serif); font-weight: 400; font-size: 1.9rem; color: var(--bone); margin: 0; }
  .ups-box .meta { color: var(--bone-2); margin-top: 6px; }
  .ups-amt { display: flex; align-items: center; gap: 10px; margin-top: 18px; padding: 6px 16px; border-radius: 16px; background: rgba(0,0,0,0.28); box-shadow: inset 0 0 0 1px rgba(255,255,255,0.14); }
  .ups-amt span { font-size: 1.6rem; color: var(--bone-2); }
  .ups-amt input { flex: 1; min-width: 0; border: 0; background: transparent; color: var(--bone); font: inherit; font-size: 2rem; font-weight: 600; padding: 6px 0; outline: none; color-scheme: dark; }
  .ups-amt:focus-within { box-shadow: inset 0 0 0 2px rgba(236,230,218,0.6); }
  .ups-note { color: var(--bone-3); font-size: 0.85rem; margin: 8px 0 16px; }

  /* Clienti attivi */
  [hidden] { display: none !important; }
  .cli-open { margin-left: auto; display: inline-flex; align-items: center; gap: 10px; padding: 9px 10px 9px 18px; border: 0; border-radius: 999px; color: var(--bone); font: inherit; font-weight: 600; cursor: pointer; }
  .cli-open b { min-width: 28px; padding: 4px 9px; border-radius: 999px; background: rgba(255,255,255,0.12); text-align: center; }
  .cli-open.alert-on b { background: var(--bad); color: #1a0e0c; }
  .cli-open:focus-visible, .cli-panel button:focus-visible, .todo button:focus-visible { outline: 2px solid var(--bone); outline-offset: 2px; }
  .top .cli-open + .when { margin-left: 0; }
  body.tv .cli-open, body.tv .todo { display: none !important; }

  .todo { grid-column: 1 / -1; padding: 18px 20px; border-radius: 28px; }
  .todo h3 { font-family: var(--serif); font-style: italic; font-weight: 400; font-size: 1.6rem; color: var(--bone); margin: 0 0 10px; }
  .todo-row { display: grid; grid-template-columns: 12px minmax(0, 1fr) auto; gap: 14px; align-items: center; padding: 10px 12px; border-radius: var(--r-md); }
  .todo-row + .todo-row { margin-top: 6px; }
  .todo-row .dot { width: 12px; height: 12px; border-radius: 50%; }
  .todo-row.scaduto { background: rgba(255,138,128,0.12); } .todo-row.scaduto .dot { background: var(--bad); box-shadow: 0 0 0 4px rgba(255,138,128,0.2); }
  .todo-row.upsell { background: rgba(185,131,24,0.18); } .todo-row.upsell .dot { background: #f2c14e; box-shadow: 0 0 0 4px rgba(242,193,78,0.22); }
  .todo-row.chiama { background: rgba(255,255,255,0.05); } .todo-row.chiama .dot { background: #f2a64e; }
  .todo-row b { color: var(--bone); font-weight: 600; }
  .todo-row .t { color: var(--bone-2); }
  .todo-row .acts { display: flex; gap: 8px; }
  .btn-pri, .btn-sec { border: 0; border-radius: 999px; padding: 9px 16px; font: inherit; font-weight: 600; font-size: 0.9rem; cursor: pointer; white-space: nowrap; }
  .btn-pri { background: var(--bone); color: #1c1a16; }
  .btn-sec { background: rgba(255,255,255,0.1); color: var(--bone); box-shadow: inset 0 0 0 1px rgba(255,255,255,0.14); }
  .btn-pri:hover { filter: brightness(1.08); } .btn-sec:hover { background: rgba(255,255,255,0.16); }

  .cli-ov { position: fixed; inset: 0; z-index: 30; background: rgba(10,9,7,0.55); -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px); display: flex; justify-content: flex-end; }
  .cli-panel { width: min(1000px, 100%); height: 100%; overflow-y: auto; border-radius: 30px 0 0 30px; padding: 26px 26px 40px; background: linear-gradient(180deg, rgba(255,255,255,0.07), rgba(255,255,255,0.02) 40%), rgba(26,23,19,0.86); }
  .cli-head { display: flex; justify-content: space-between; gap: 16px; align-items: flex-start; flex-wrap: wrap; }
  .cli-head h2 { font-family: var(--serif); font-weight: 400; font-size: 2.2rem; line-height: 1; color: var(--bone); margin: 0; }
  .cli-head .meta { color: var(--bone-3); margin-top: 6px; }
  .cli-head-act { display: flex; gap: 10px; align-items: center; }
  .cli-x { width: 40px; height: 40px; border-radius: 50%; border: 0; background: rgba(255,255,255,0.1); color: var(--bone); cursor: pointer; font-size: 1rem; }
  .cli-form { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px 14px; padding: 18px; margin-top: 20px; }
  .cli-form .f-wide { grid-column: 1 / -1; }
  .cli-form-title { grid-column: 1 / -1; font-weight: 600; color: var(--bone); }
  .cli-form label { display: flex; flex-direction: column; gap: 6px; font-size: 0.82rem; color: var(--bone-2); }
  .cli-form select { font: inherit; font-size: 0.95rem; color: var(--bone); background: rgba(0,0,0,0.25); border: 1px solid rgba(255,255,255,0.14); border-radius: 12px; padding: 10px 12px; color-scheme: dark; }
  .cli-form input { font: inherit; font-size: 0.95rem; color: var(--bone); background: rgba(0,0,0,0.25); border: 1px solid rgba(255,255,255,0.14); border-radius: 12px; padding: 10px 12px; color-scheme: dark; }
  .cli-form input:focus { outline: 2px solid rgba(236,230,218,0.6); outline-offset: 0; }
  .f-end { display: flex; flex-direction: column; gap: 6px; font-size: 0.82rem; color: var(--bone-2); }
  .f-end b { font-weight: 600; color: var(--bone); font-size: 0.95rem; padding: 10px 0; }
  .cli-form-act { display: flex; justify-content: flex-end; align-items: center; gap: 10px; }
  .cli-err { margin-right: auto; color: var(--bad); font-size: 0.88rem; }
  .cli-tabs { display: inline-flex; margin-top: 22px; }
  .cli-list { display: grid; gap: 10px; margin-top: 14px; }
  .cli-empty { color: var(--bone-3); padding: 24px 4px; }
  .cli { display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(0, 1.25fr) auto minmax(0, 0.9fr); gap: 18px; align-items: center; padding: 16px 18px; border-radius: 20px; background: rgba(255,255,255,0.045); box-shadow: inset 0 0 0 1px rgba(255,255,255,0.07); }
  .cli.upsell { box-shadow: inset 0 0 0 1px rgba(242,193,78,0.55); background: rgba(185,131,24,0.12); }
  .cli.scaduto { box-shadow: inset 0 0 0 1px rgba(255,138,128,0.5); }
  .cli.focus { animation: cliFlash 1.6s ease-out; }
  @keyframes cliFlash { 0%, 30% { background: rgba(236,230,218,0.18); } }
  .cli-name b { display: block; color: var(--bone); font-weight: 600; font-size: 1.05rem; }
  .cli-name span { display: block; color: var(--bone-3); font-size: 0.85rem; margin-top: 2px; overflow-wrap: anywhere; }
  .cli-dates { font-size: 0.85rem; color: var(--bone-2); }
  .cli-dates b { color: var(--bone); font-weight: 600; }
  .cli-dates .line { display: flex; justify-content: space-between; gap: 8px; }
  .cli-bar { position: relative; height: 6px; border-radius: 99px; background: rgba(255,255,255,0.1); margin-top: 8px; overflow: hidden; }
  .cli-bar i { position: absolute; left: 0; top: 0; bottom: 0; border-radius: 99px; background: linear-gradient(90deg, var(--gold), #f2c14e); }
  .cli.scaduto .cli-bar i { background: var(--bad); }
  .cli-inc { display: flex; align-items: center; gap: 10px; }
  .cli-inc button { width: 36px; height: 36px; border-radius: 50%; border: 0; cursor: pointer; font: inherit; font-size: 1.2rem; line-height: 1; color: var(--bone); background: rgba(255,255,255,0.1); }
  .cli-inc button.plus { background: var(--bone); color: #1c1a16; font-weight: 700; }
  .cli-inc .n { min-width: 2.2ch; text-align: center; font-size: 1.7rem; font-weight: 600; color: var(--bone); }
  .cli-inc .lab { display: block; font-size: 0.72rem; color: var(--bone-3); text-align: center; margin-top: -2px; }
  .cli-pips { display: flex; gap: 4px; justify-content: center; margin-top: 4px; }
  .cli-pips i { width: 8px; height: 8px; border-radius: 50%; background: rgba(255,255,255,0.15); }
  .cli-pips i.on { background: #f2c14e; }
  .cli-side { display: flex; flex-direction: column; align-items: flex-end; gap: 8px; }
  .st { padding: 4px 10px; border-radius: 999px; font-size: 0.78rem; font-weight: 600; white-space: nowrap; background: rgba(255,255,255,0.08); color: var(--bone-2); }
  .st.upsell { background: rgba(242,193,78,0.2); color: #f6d27a; }
  .st.scaduto { background: rgba(255,138,128,0.18); color: #ffb2aa; }
  .st.chiama { background: rgba(242,166,78,0.18); color: #f7c48a; }
  .st.attesa { background: rgba(160,190,255,0.14); color: #c9dbff; }
  .cli-dates .wait { color: #c9dbff; margin-top: 2px; }
  .ads-go { margin-top: 8px; border: 0; cursor: pointer; font: inherit; font-size: 0.82rem; font-weight: 600; padding: 6px 12px; border-radius: 999px; color: #10192e; background: #c9dbff; }
  .ads-go:hover { background: #dce7ff; }
  .todo-row.ads .dot { background: #9fbfff; box-shadow: 0 0 0 4px rgba(160,190,255,0.18); }
  .ups-amt input[type=date] { font-size: 1.4rem; }
  .st.chiamato { background: rgba(255,255,255,0.1); color: var(--bone); }
  .st.upsell-fatto { background: rgba(111,220,154,0.16); color: #9fe8bb; }
  .cli-acts { display: flex; gap: 6px; flex-wrap: wrap; justify-content: flex-end; }
  .cli-acts button { border: 0; background: transparent; color: var(--bone-3); font: inherit; font-size: 0.82rem; cursor: pointer; padding: 4px 6px; border-radius: 8px; }
  .cli-acts button:hover { color: var(--bone); background: rgba(255,255,255,0.08); }
  .cli-name .src { color: var(--bone-3); font-size: 0.78rem; }
  .cli-name .paid { color: var(--bone-2); font-size: 0.85rem; margin-top: 4px; }
  .cli-name .paid b { display: inline; font-size: inherit; color: #f6d27a; font-weight: 600; }
  .cli-acts button.up { color: #1c1a16; background: #f2c14e; font-weight: 600; padding: 5px 11px; border-radius: 999px; }
  .cli-acts button.up:hover { background: #f6d27a; color: #1c1a16; }
  .cli-panel { overflow-x: hidden; }
  .cli-form label, .cli-form input { min-width: 0; }
  .cli-form input { width: 100%; }
  .cli-note { grid-column: 1 / -1; font-size: 0.85rem; color: var(--bone-3); margin-top: -6px; }
  @media (max-width: 760px) {
    .cli-panel { border-radius: 0; padding: 18px 14px 40px; }
    .cli-form { grid-template-columns: 1fr 1fr; }
    .cli { grid-template-columns: minmax(0, 1fr) auto; gap: 12px; }
    .cli-dates { grid-column: 1 / -1; order: 3; }
    .cli-side { grid-column: 1 / -1; order: 4; flex-direction: row; justify-content: space-between; align-items: center; }
    .todo-row { grid-template-columns: 12px minmax(0, 1fr); }
    .todo-row .acts { grid-column: 2; }
    .cli-open { padding: 7px 8px 7px 14px; font-size: 0.85rem; }
  }
  @media (max-width: 560px) {
    .top { flex-wrap: nowrap; gap: 8px; }
    .top > img { height: 26px; width: auto; flex: none; }
    .cli-open { gap: 6px; padding: 5px 5px 5px 12px; font-size: 0.8rem; }
    .cli-open .lg { display: none; }
    .cli-open b { min-width: 24px; padding: 3px 7px; }
    .when .clock { font-size: 0.85rem; padding: 6px 10px; }
    .todo { padding: 14px 12px; border-radius: 22px; }
    .todo h3 { font-size: 1.3rem; margin-bottom: 8px; }
    .todo-row { gap: 4px 10px; padding: 10px; font-size: 0.86rem; line-height: 1.35; }
    .todo-row .dot { width: 9px; height: 9px; align-self: start; margin-top: 5px; }
    .todo-row .acts { margin-top: 6px; }
    .todo-row .btn-pri, .todo-row .btn-sec { padding: 6px 12px; font-size: 0.8rem; }
    .cli-head h2 { font-size: 1.8rem; }
    .cli-head .meta { font-size: 0.82rem; }
    .cli-head-act { width: 100%; justify-content: space-between; }
    .cli-form { grid-template-columns: minmax(0, 1fr); padding: 14px; }
    .cli-form input { font-size: 16px; }
    .cli { padding: 14px; border-radius: 18px; }
    .cli-name b { font-size: 1rem; }
    .tiles { align-items: start; }
    .tile .sub { margin-top: 4px; }
    .cli { grid-template-columns: minmax(0, 1fr) auto; gap: 8px 10px; padding: 12px; }
    .cli-name b { font-size: 0.98rem; }
    .cli-name span { font-size: 0.78rem; margin-top: 1px; }
    .cli-name .paid { font-size: 0.82rem; margin-top: 2px; }
    .cli-name .src { display: none; }
    .cli-inc { gap: 6px; }
    .cli-inc button { width: 30px; height: 30px; font-size: 1.05rem; }
    .cli-inc .n { font-size: 1.25rem; min-width: 1.6ch; }
    .cli-inc .lab { display: none; }
    .cli-pips { margin-top: 2px; }
    .cli-dates { font-size: 0.78rem; }
    .cli-dates .line + .line { margin-top: 1px; }
    .cli-bar { height: 4px; margin-top: 6px; }
    .cli-side { gap: 6px; }
    .cli-side .st { font-size: 0.72rem; padding: 3px 8px; }
    .cli-acts { gap: 2px; flex-wrap: nowrap; }
    .cli-acts button { font-size: 0.76rem; padding: 4px 5px; }
    .cli-acts button.up { padding: 5px 10px; }
    .cli-note { font-size: 0.78rem; margin-top: 0; }
  }

  .toast { position: fixed; left: 50%; top: 44%; z-index: 20; transform: translate(-50%, -50%) scale(0.94); opacity: 0; pointer-events: none; text-align: center; padding: 28px 48px 30px; border-radius: 40px; visibility: hidden; transition: opacity .45s, transform .45s cubic-bezier(.2,.9,.3,1.2), visibility 0s .45s; }
  .toast.on { opacity: 1; visibility: visible; transform: translate(-50%, -50%) scale(1); transition: opacity .45s, transform .45s cubic-bezier(.2,.9,.3,1.2), visibility 0s; }
  .toast .k { font-family: var(--serif); font-style: italic; font-size: clamp(1.4rem, 2.2vw, 2.2rem); color: var(--bone-2); }
  .toast .n { font-size: clamp(2rem, 4.4vw, 4.4rem); font-weight: 600; letter-spacing: -0.035em; margin-top: 4px; }
  .toast .a { font-size: clamp(1.6rem, 3.2vw, 3.2rem); font-weight: 600; color: var(--good); letter-spacing: -0.02em; }
  @media (prefers-reduced-motion: reduce) { .toast { transition: opacity .2s; } .cl.new { animation: none; } }


`;

const CLI_HTML = `<div class="cli-ov" id="cliPanel" hidden>
  <div class="cli-panel glass" role="dialog" aria-modal="true" aria-labelledby="cliTitle">
    <div class="cli-head">
      <div><h2 id="cliTitle">Tutti i clienti</h2><div class="meta">Chi chiudete su GoHighLevel entra qui da solo. Tocca un cliente per modificarlo, collegare il foglio Google e l'account Meta.</div></div>
      <div class="cli-head-act">
        <button type="button" class="btn-pri" id="cliAdd">+ Aggiungi cliente</button>
        <button type="button" class="cli-x" id="cliClose" aria-label="Chiudi">✕</button>
      </div>
    </div>
    <form class="cli-form well" id="cliForm" hidden autocomplete="off">
      <div class="cli-form-title" id="cliFormTitle">Nuovo cliente</div>
      <label class="f-wide">Nome e cognome<input name="nome" required maxlength="80" placeholder="Es. Mario Rossi"></label>
      <label>Agenzia<input name="agenzia" maxlength="80" placeholder="Es. Immobiliare Rossi"></label>
      <label>Zona<input name="zona" maxlength="80" placeholder="Es. Bergamo centro"></label>
      <label>Telefono<input name="telefono" maxlength="30" inputmode="tel" placeholder="Es. 333 1234567"></label>
      <label>Ha pagato (€)<input name="amount" type="number" inputmode="decimal" min="0" step="0.01" placeholder="Es. 2500"></label>
      <label>Chiuso il<input name="start" type="date" required></label>
      <label>Pubblicità partita il<input name="adsStart" type="date"></label>
      <div class="f-end"><span>Scade il</span><b id="cliEndShow">quando parte la pubblicità</b></div>
      <label class="f-wide">Foglio Google dei lead (link)<input name="sheet" maxlength="300" inputmode="url" placeholder="https://docs.google.com/spreadsheets/d/…"></label>
      <label class="f-wide f-meta" hidden>Account pubblicitario Meta<select name="adAccount"><option value="">Automatico: lo trovo dalla campagna del foglio</option></select></label>
      <label class="f-wide">Note<input name="note" maxlength="500" placeholder="Facoltativo"></label>
      <div class="cli-form-act f-wide"><span class="cli-err" id="cliErr"></span><button type="button" class="btn-sec" id="cliCancel">Annulla</button><button type="submit" class="btn-pri" id="cliSave">Salva</button></div>
      <div class="f-wide f-more" id="cliMore" hidden></div>
    </form>
    <div class="seg well cli-tabs" role="group" aria-label="Quali clienti vedere"><button type="button" class="on" data-tab="attivi">Attivi</button><button type="button" data-tab="archiviati">Archiviati</button></div>
    <div class="cli-list" id="cliList"></div>
  </div>
</div>
<div class="ups-ov" id="adsDlg" hidden>
  <form class="ups-box glass" id="adsForm" role="dialog" aria-modal="true" aria-labelledby="adsTitle">
    <h3 id="adsTitle">Pubblicità partita</h3>
    <p class="meta" id="adsText"></p>
    <label class="ups-amt"><input name="date" type="date" required></label>
    <p class="ups-note">Da questo giorno partono i 30 giorni: scadenza e promemoria li calcolo io.</p>
    <div class="cli-form-act"><span class="cli-err" id="adsErr"></span><button type="button" class="btn-sec" id="adsCancel">Annulla</button><button type="submit" class="btn-pri">Salva</button></div>
  </form>
</div>
<div class="ups-ov" id="mrgDlg" hidden>
  <form class="ups-box glass" id="mrgForm" role="dialog" aria-modal="true" aria-labelledby="mrgTitle">
    <h3 id="mrgTitle">È lo stesso cliente</h3>
    <p class="meta" id="mrgText"></p>
    <select class="mrg-sel" name="into" required></select>
    <p class="ups-note">Resta un cliente solo: i soldi di questa scheda vanno nel suo "ha pagato" e l'incassato non cambia.</p>
    <div class="cli-form-act"><span class="cli-err" id="mrgErr"></span><button type="button" class="btn-sec" id="mrgCancel">Annulla</button><button type="submit" class="btn-pri">Unisci</button></div>
  </form>
</div>
<div class="ups-ov" id="upsDlg" hidden>
  <form class="ups-box glass" id="upsForm" role="dialog" aria-modal="true" aria-labelledby="upsTitle">
    <h3 id="upsTitle">Chiudi upsell</h3>
    <p class="meta" id="upsText"></p>
    <label class="ups-amt"><span>€</span><input name="amount" type="number" inputmode="decimal" min="0" step="0.01" required placeholder="0"></label>
    <p class="ups-note">Va nell'incassato di oggi. Su GoHighLevel il cliente passa in CHIUSO 2.</p>
    <div class="cli-form-act"><span class="cli-err" id="upsErr"></span><button type="button" class="btn-sec" id="upsCancel">Annulla</button><button type="submit" class="btn-pri">Salva incasso</button></div>
  </form>
</div>
`;

const CLI_JS = `// ---- Clienti attivi (solo PC e telefono, non sulla TV) ----
const CAPI = API + '/clienti';
let cli = { clienti: [], todos: [], today: '' }, cliTab = 'attivi', cliEdit = '', cliEndTouched = false, cliBusy = false;
function dShort(iso) { return iso ? cap(new Date(iso + 'T12:00:00').toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })) : ''; }
function addD(iso, n) { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function giorni(n) { return n === 1 ? '1 giorno' : n + ' giorni'; }
function leftText(c) {
  if (c.left > 1) return 'tra ' + giorni(c.left);
  if (c.left === 1) return 'domani';
  if (c.left === 0) return 'oggi';
  return 'da ' + giorni(-c.left);
}
function todoText(t) {
  if (t.kind === 'upsell') return '<b>' + esc(t.nome) + '</b> <span class="t">ha preso ' + t.count + ' incarichi: valuta l’upsell.</span>';
  if (t.kind === 'scaduto') return '<b>' + esc(t.nome) + '</b> <span class="t">è arrivato alla scadenza ' + (t.left === 0 ? 'oggi' : 'da ' + giorni(-t.left)) + ', con ' + t.count + (t.count === 1 ? ' incarico' : ' incarichi') + '. Chiamalo e senti com’è andata.</span>';
  if (t.kind === 'nolead') return '<b>' + esc(t.nome) + '</b> <span class="t">non riceve lead da ' + giorni(t.left) + ' con la pubblicità accesa. Controlla le campagne.</span>';
  if (t.kind === 'foglio') return '<b>' + esc(t.nome) + '</b><span class="t">: non riesco a leggere il suo foglio Google. Condividilo con "chiunque abbia il link".</span>';
  if (t.kind === 'ads') return '<b>' + esc(t.nome) + '</b> <span class="t">è chiuso da ' + giorni(t.since) + ' e la pubblicità non è ancora partita.</span>';
  return '<b>' + esc(t.nome) + '</b> <span class="t">scade ' + (t.left === 1 ? 'domani' : 'tra ' + giorni(t.left)) + ', ha ' + t.count + (t.count === 1 ? ' incarico' : ' incarichi') + '. Chiamalo adesso.</span>';
}
function renderTodo() {
  const n = cli.clienti.filter((c) => !c.archived).length;
  setText('cliCount', String(n));
  $('cliOpen').classList.toggle('alert-on', cli.todos.length > 0);
  if (!cli.todos.length) { $('todo').hidden = true; setHTML('todo', ''); return; }
  $('todo').hidden = false;
  setHTML('todo', '<h3>Da fare adesso</h3>' + cli.todos.map((t) =>
    '<div class="todo-row ' + t.kind + '"><span class="dot"></span><div>' + todoText(t) + '</div><div class="acts">' +
    '<button type="button" class="btn-sec" data-open="' + esc(t.id) + '">Apri</button>' +
    (t.kind === 'upsell' ? '<button type="button" class="btn-sec" data-skip="' + esc(t.id) + '">Non ora</button>' : '') +
    (t.kind === 'nolead' || t.kind === 'foglio' ? '' :
    t.kind === 'ads' ? '<button type="button" class="btn-pri" data-ads="' + esc(t.id) + '">Ads partite</button>' :
    '<button type="button" class="btn-pri" data-done="' + (t.kind === 'upsell' ? 'upsell' : 'call') + '" data-id="' + esc(t.id) + '">' + (t.kind === 'upsell' ? 'Chiudi upsell' : 'Chiamato') + '</button>') +
    '</div></div>').join(''));
}
const ST_LABEL = { attesa: 'Aspetta le ads', upsell: 'Valuta upsell', scaduto: 'Scaduto, chiamalo', chiama: 'Scade a breve', chiamato: 'Già chiamato', 'upsell-fatto': 'Upsell fatto', attivo: 'In corso', archiviato: 'Archiviato' };
function cliRow(c) {
  const pips = [0, 1, 2].map((i) => '<i' + (c.count > i ? ' class="on"' : '') + '></i>').join('');
  const sub = [c.agenzia, c.zona, c.telefono].filter(Boolean).map(esc).join(' · ');
  const src = c.source === 'ghl' ? '<span class="src">Chiuso su GoHighLevel' + (c.seller ? ' da ' + esc(c.seller) : '') + '</span>' : '';
  const paid = '<span class="paid">Ha pagato <b>' + money0(c.paid || 0) + '</b>' + (c.upsellTot ? ' (di cui upsell ' + money0(c.upsellTot) + ')' : '') + '</span>';
  const acts = c.archived
    ? '<button type="button" data-act="unarchive">Ripristina</button><button type="button" data-act="delete">Elimina</button>'
    : '<button type="button" class="up" data-act="upsell">Chiudi upsell</button>' +
      '<button type="button" data-act="edit">Modifica</button>' +
      ((c.upsells || []).length ? '<button type="button" data-act="unupsell">Annulla ultimo upsell</button>' : '') +
      '<button type="button" data-act="merge">Unisci</button>' +
      '<button type="button" data-act="archive">Archivia</button>';
  return '<div class="cli ' + c.status + '" data-id="' + esc(c.id) + '">' +
    '<div class="cli-name"><b>' + esc(c.nome) + '</b>' + (sub ? '<span>' + sub + '</span>' : '') + paid + src + '</div>' +
    (c.adsStart
      ? '<div class="cli-dates"><div class="line"><span>Ads dal <b>' + dShort(c.adsStart) + '</b></span><span>' + (c.day >= 0 ? 'giorno ' + (c.day + 1) : 'partono ' + dShort(c.adsStart)) + '</span></div>' +
        '<div class="line"><span>Scade <b>' + dShort(c.end) + '</b></span><span>' + leftText(c) + '</span></div>' +
        '<div class="cli-bar"><i style="width:' + Math.round(c.progress * 100) + '%"></i></div></div>'
      : '<div class="cli-dates"><div class="line"><span>Chiuso <b>' + dShort(c.start) + '</b></span><span>' + (c.sinceClose > 0 ? 'da ' + giorni(c.sinceClose) : 'oggi') + '</span></div>' +
        '<div class="line wait"><span>Pubblicità non ancora partita</span></div>' +
        '<button type="button" class="ads-go" data-act="ads">Ads partite</button></div>') +
    '<div><div class="cli-inc"><button type="button" data-act="minus" aria-label="Togli un incarico">−</button><span class="n num">' + c.count + '</span><button type="button" class="plus" data-act="plus" aria-label="Aggiungi un incarico">+</button></div>' +
    '<span class="lab">incarichi</span><div class="cli-pips" title="3 incarichi = upsell">' + pips + '</div></div>' +
    '<div class="cli-side"><span class="st ' + c.status + '">' + (c.status === 'chiamato' && c.left <= 0 ? 'Scaduto, già chiamato' : ST_LABEL[c.status]) + '</span><div class="cli-acts">' + acts + '</div></div>' +
    leadsBlock(c) +
    ((c.extra || []).length ? '<div class="cli-note">Unito: ' + c.extra.map((x) => esc(x.nome) + ' ' + money0(x.amount) + ' <button type="button" class="lnk" data-unmerge="' + esc(x.id) + '">separa</button>').join(', ') + '</div>' : '') +
    (c.note ? '<div class="cli-note">' + esc(c.note) + '</div>' : '') +
    '</div>';
}
function ago(t) {
  const m = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (m < 60) return m <= 1 ? 'adesso' : m + ' min fa';
  const h = Math.round(m / 60); if (h < 24) return h + (h === 1 ? ' ora fa' : ' ore fa');
  const d = Math.round(h / 24); return d === 1 ? 'ieri' : d + ' giorni fa';
}
function leadsBlock(c) {
  if (c.archived) return '';
  const open = c.sheetId ? '<a class="lnk" href="https://docs.google.com/spreadsheets/d/' + esc(c.sheetId) + '" target="_blank" rel="noopener">Apri foglio</a>' : '';
  if (!c.sheetId) return '<div class="cli-leads none"><span>Nessun foglio collegato.</span> <button type="button" class="lnk" data-act="edit">Collega il foglio</button></div>';
  const L = c.leads;
  if (!L) return '<div class="cli-leads none"><span>Leggo il foglio…</span> ' + open + '</div>';
  if (L.error) return '<div class="cli-leads bad"><span>' + (L.error === 'privato' ? 'Foglio privato: condividilo con "chiunque abbia il link".' : 'Foglio non leggibile adesso.') + '</span> ' + open + '</div>';
  const max = Math.max(1, ...L.perDay);
  const bars = L.perDay.map((n, i) => '<i style="height:' + Math.max(n ? 18 : 4, Math.round(n / max * 100)) + '%"' + (n ? '' : ' class="z"') + ' title="' + n + '"></i>').join('');
  const recent = L.recent.map((r) => '<li><b>' + esc(r.nome || 'Senza nome') + '</b>' + (r.zona ? ' · ' + esc(r.zona) : '') + ' <span>' + ago(r.t) + '</span>' + (r.note ? '<em>' + esc(r.note) + '</em>' : '') + '</li>').join('');
  return '<div class="cli-leads">' +
    '<div class="cl-nums"><div><b class="num">' + grp(c.adsStart ? L.sinceAds : L.total) + '</b><span>lead ' + (c.adsStart ? 'dalle ads' : 'nel foglio') + '</span></div>' +
    '<div><b class="num">' + grp(L.last7) + '</b><span>ultimi 7 giorni</span></div>' +
    '<div><b class="num">' + grp(L.today) + '</b><span>oggi</span></div>' +
    '<div><b class="num">' + grp(L.appts) + '</b><span>appuntamenti</span></div></div>' +
    '<div class="cl-bars" title="Lead al giorno, ultimi 14 giorni">' + bars + '</div>' +
    '<div class="cl-foot"><span>Ultimo lead: ' + (L.lastAt ? ago(L.lastAt) : 'nessuno') + '</span>' + open + '</div>' +
    (recent ? '<ul class="cl-recent">' + recent + '</ul>' : '') +
    '</div>';
}
function renderClienti() {
  const list = cli.clienti.filter((c) => (cliTab === 'archiviati') === !!c.archived);
  setHTML('cliList', list.length ? list.map(cliRow).join('') :
    '<div class="cli-empty">' + (cliTab === 'archiviati' ? 'Nessun cliente archiviato.' : 'Nessun cliente attivo. Premi "Aggiungi cliente" per inserire il primo.') + '</div>');
  document.querySelectorAll('.cli-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === cliTab));
}
async function loadClienti() {
  if (tvMode) return;
  try {
    const r = await fetch(CAPI, { cache: 'no-store' });
    if (r.status === 401) { location.reload(); return; }
    if (!r.ok) return;
    cli = await r.json(); renderTodo();
    if (!$('cliPanel').hidden) renderClienti();
  } catch (e) {}
}
async function cliOp(body) {
  if (cliBusy) return false;
  cliBusy = true;
  try {
    const r = await fetch(CAPI, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (r.status === 401) { location.reload(); return false; }
    if (!r.ok) { const m = d.error || 'Non salvato, riprova.'; if (!$('mrgDlg').hidden) setText('mrgErr', m); else if (!$('adsDlg').hidden) setText('adsErr', m); else if (!$('upsDlg').hidden) setText('upsErr', m); else if (!$('cliForm').hidden) setText('cliErr', m); else alert(m); return false; }
    cli = d; renderTodo(); renderClienti();
    if (d.ghlNote) alert(d.ghlNote);
    return true;
  } catch (e) { setText('cliErr', 'Connessione persa, riprova.'); return false; }
  finally { cliBusy = false; }
}
function openClienti(focusId) {
  $('cliPanel').hidden = false; document.body.style.overflow = 'hidden';
  if (focusId) { const c = cli.clienti.find((x) => x.id === focusId); cliTab = c && c.archived ? 'archiviati' : 'attivi'; }
  renderClienti(); loadClienti();
  if (focusId) {
    const row = document.querySelector('.cli[data-id="' + CSS.escape(focusId) + '"]');
    if (row) { row.scrollIntoView({ block: 'center' }); row.classList.add('focus'); }
  } else $('cliAdd').focus();
}
function closeClienti() { $('cliPanel').hidden = true; document.body.style.overflow = ''; closeForm(); $('cliOpen').focus(); }
function openForm(c) {
  const f = $('cliForm'); cliEdit = c ? c.id : ''; cliEndTouched = !!c; setText('cliErr', '');
  setText('cliFormTitle', c ? 'Modifica ' + c.nome : 'Nuovo cliente');
  const today = cli.today || new Date().toISOString().slice(0, 10);
  f.nome.value = c ? c.nome : ''; f.agenzia.value = c ? c.agenzia || '' : ''; f.zona.value = c ? c.zona || '' : '';
  f.telefono.value = c ? c.telefono || '' : ''; f.note.value = c ? c.note || '' : ''; f.sheet.value = c && c.sheetId ? 'https://docs.google.com/spreadsheets/d/' + c.sheetId : ''; f.amount.value = c && c.amount ? c.amount : '';
  f.start.value = c ? c.start : today; f.adsStart.value = c && c.adsStart ? c.adsStart : ''; showEnd();
  f.hidden = false; f.nome.focus();
}
function closeForm() { $('cliForm').hidden = true; cliEdit = ''; }
function showEnd() { const v = $('cliForm').adsStart.value; setText('cliEndShow', v ? dShort(addD(v, 30)) + ' (30 giorni dopo)' : 'quando parte la pubblicità'); }
let upsId = '';
function askUpsell(id) {
  const c = cli.clienti.find((x) => x.id === id); if (!c) return;
  upsId = id; setText('upsErr', '');
  setText('upsText', c.nome + ' ha già pagato ' + money0(c.paid || 0) + '. Quanto hai chiuso con l’upsell?');
  $('upsForm').amount.value = ''; $('upsDlg').hidden = false; $('upsForm').amount.focus();
}
function closeUps() { $('upsDlg').hidden = true; upsId = ''; }
let mrgId = '';
function askMerge(id) {
  const c = cli.clienti.find((x) => x.id === id); if (!c) return;
  mrgId = id; setText('mrgErr', '');
  setText('mrgText', 'Con quale cliente unisco ' + c.nome + ' (' + money0(c.paid || 0) + ')? Usalo per l’upsell fatto su GoHighLevel con una scheda nuova.');
  const opts = cli.clienti.filter((x) => x.id !== id && !x.archived).map((x) => '<option value="' + esc(x.id) + '">' + esc(x.nome) + ' · ' + money0(x.paid || 0) + '</option>').join('');
  $('mrgForm').into.innerHTML = opts; $('mrgDlg').hidden = false; $('mrgForm').into.focus();
}
function closeMerge() { $('mrgDlg').hidden = true; mrgId = ''; }
let adsId = '';
function askAds(id) {
  const c = cli.clienti.find((x) => x.id === id); if (!c) return;
  adsId = id; setText('adsErr', '');
  setText('adsText', 'Da quando è accesa la pubblicità di ' + c.nome + '?');
  $('adsForm').date.value = c.adsStart || cli.today; $('adsDlg').hidden = false; $('adsForm').date.focus();
}
function closeAds() { $('adsDlg').hidden = true; adsId = ''; }
if (!tvMode) {
  $('cliOpen').onclick = () => openClienti();
  $('cliClose').onclick = closeClienti;
  $('cliPanel').onclick = (e) => { if (e.target === $('cliPanel')) closeClienti(); };
  document.addEventListener('keydown', (e) => { if (e.key !== 'Escape') return; if (!$('mrgDlg').hidden) closeMerge(); else if (!$('adsDlg').hidden) closeAds(); else if (!$('upsDlg').hidden) closeUps(); else if (!$('cliPanel').hidden) closeClienti(); });
  $('cliAdd').onclick = () => openForm(null);
  $('upsCancel').onclick = closeUps;
  $('mrgCancel').onclick = closeMerge;
  $('mrgDlg').onclick = (e) => { if (e.target === $('mrgDlg')) closeMerge(); };
  $('mrgForm').onsubmit = async (e) => { e.preventDefault(); if (await cliOp({ op: 'merge', id: mrgId, into: $('mrgForm').into.value })) closeMerge(); };
  $('adsCancel').onclick = closeAds;
  $('adsDlg').onclick = (e) => { if (e.target === $('adsDlg')) closeAds(); };
  $('adsForm').onsubmit = async (e) => { e.preventDefault(); if (await cliOp({ op: 'ads', id: adsId, date: $('adsForm').date.value })) closeAds(); };
  $('upsDlg').onclick = (e) => { if (e.target === $('upsDlg')) closeUps(); };
  $('upsForm').onsubmit = async (e) => {
    e.preventDefault();
    const v = Number(String($('upsForm').amount.value).replace(',', '.'));
    if (!(v >= 0)) { setText('upsErr', 'Scrivi un importo.'); return; }
    if (await cliOp({ op: 'done', id: upsId, what: 'upsell', amount: v })) { closeUps(); refresh(curMonth); }
  };
  $('cliCancel').onclick = closeForm;
  // La scadenza segue la partenza della pubblicità (+30 giorni) finché non la cambi a mano.
  $('cliForm').adsStart.oninput = showEnd; $('cliForm').adsStart.onchange = showEnd;
  $('cliForm').onsubmit = async (e) => {
    e.preventDefault();
    const f = $('cliForm');
    const data = { nome: f.nome.value, agenzia: f.agenzia.value, zona: f.zona.value, telefono: f.telefono.value, start: f.start.value, adsStart: f.adsStart.value, note: f.note.value, sheet: f.sheet.value, amount: f.amount.value || 0 };
    if (await cliOp(cliEdit ? { op: 'update', id: cliEdit, data } : { op: 'add', data })) closeForm();
  };
  document.querySelector('.cli-tabs').onclick = (e) => { const b = e.target.closest('button'); if (b) { cliTab = b.dataset.tab; renderClienti(); } };
  $('cliList').onclick = (e) => {
    const u = e.target.closest('[data-unmerge]'); if (u) { cliOp({ op: 'unmerge', id: u.dataset.unmerge }); return; }
    const b = e.target.closest('button[data-act]'); if (!b) return;
    const id = b.closest('.cli').dataset.id, c = cli.clienti.find((x) => x.id === id); if (!c) return;
    const a = b.dataset.act;
    if (a === 'plus') cliOp({ op: 'incarico', id, delta: 1 });
    else if (a === 'minus') { if (c.count > 0) cliOp({ op: 'incarico', id, delta: -1 }); }
    else if (a === 'edit') { openForm(c); $('cliPanel').querySelector('.cli-panel').scrollTop = 0; }
    else if (a === 'upsell') askUpsell(id);
    else if (a === 'ads') askAds(id);
    else if (a === 'unupsell') { if (confirm('Annullare l’ultimo upsell di ' + c.nome + '? L’incasso viene tolto.')) cliOp({ op: 'done', id, what: 'upsell', undo: true }).then((ok) => { if (ok) refresh(curMonth); }); }
    else if (a === 'merge') askMerge(id);
    else if (a === 'archive') cliOp({ op: 'archive', id, archived: true });
    else if (a === 'unarchive') cliOp({ op: 'archive', id, archived: false });
    else if (a === 'delete') { if (confirm('Eliminare ' + c.nome + ' per sempre?')) cliOp({ op: 'delete', id }); }
  };
  $('todo').onclick = (e) => {
    const o = e.target.closest('[data-open]'); if (o) { openClienti(o.dataset.open); return; }
    const k = e.target.closest('[data-skip]'); if (k) { cliOp({ op: 'done', id: k.dataset.skip, what: 'skip' }); return; }
    const g = e.target.closest('[data-ads]'); if (g) { askAds(g.dataset.ads); return; }
    const d = e.target.closest('[data-done]'); if (!d) return;
    if (d.dataset.done === 'upsell') askUpsell(d.dataset.id); else cliOp({ op: 'done', id: d.dataset.id, what: 'call' });
  };
  loadClienti(); setInterval(loadClienti, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) loadClienti(); });
}
`;
