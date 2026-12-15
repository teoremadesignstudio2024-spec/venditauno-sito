/**
 * Dati di prova FINTI per il progetto Supabase di sviluppo.
 * Uso: npm run seed   (legge .env.local; serve SUPABASE_SERVICE_ROLE_KEY)
 *
 * - Si può rilanciare: gli utenti già esistenti vengono saltati.
 * - Tutti gli utenti hanno la stessa password di prova (SEED_PASSWORD, o quella di default).
 * - Non stampa dati personali: solo conteggi ed email di prova.
 * - Ogni modulo aggiunge qui i suoi dati (agenti, immobili, pratiche...).
 */
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const PASSWORD = process.env.SEED_PASSWORD ?? "UnoProva2026!";

if (!url || !serviceKey) {
  console.error("Mancano NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY in .env.local");
  process.exit(1);
}
if (url.includes("prod")) {
  console.error("Sembra un progetto di produzione: i dati di prova vanno solo su quello di sviluppo.");
  process.exit(1);
}

const supabase = createClient(url, serviceKey, { auth: { persistSession: false } });

type Utente = { email: string; nome: string; cognome: string; ruolo: string; territorio?: string };

const TERRITORI = ["Lombardia", "Lazio"];

const UTENTI: Utente[] = [
  { email: "admin@esempio.it", nome: "Andrea", cognome: "Ferri", ruolo: "admin" },
  { email: "backoffice@esempio.it", nome: "Sara", cognome: "Gallo", ruolo: "backoffice" },
  { email: "manager.lombardia@esempio.it", nome: "Paolo", cognome: "Conti", ruolo: "manager", territorio: "Lombardia" },
  { email: "manager.lazio@esempio.it", nome: "Elena", cognome: "Marini", ruolo: "manager", territorio: "Lazio" },
  { email: "capo1@esempio.it", nome: "Luca", cognome: "Moretti", ruolo: "capo_squadra", territorio: "Lombardia" },
  { email: "capo2@esempio.it", nome: "Chiara", cognome: "Fontana", ruolo: "capo_squadra", territorio: "Lombardia" },
  { email: "capo3@esempio.it", nome: "Davide", cognome: "Rinaldi", ruolo: "capo_squadra", territorio: "Lazio" },
  ...[
    ["Giulia", "Bianchi", "Lombardia"],
    ["Matteo", "Colombo", "Lombardia"],
    ["Francesca", "Ricci", "Lombardia"],
    ["Alessandro", "Greco", "Lombardia"],
    ["Martina", "Bruno", "Lombardia"],
    ["Simone", "Costa", "Lombardia"],
    ["Valentina", "Giordano", "Lazio"],
    ["Federico", "Mancini", "Lazio"],
    ["Alice", "Lombardi", "Lazio"],
    ["Riccardo", "Barbieri", "Lazio"],
    ["Elisa", "Santoro", "Lazio"],
    ["Stefano", "Caruso", "Lazio"],
  ].map(([nome, cognome, territorio], i) => ({
    email: `agente${i + 1}@esempio.it`,
    nome,
    cognome,
    ruolo: "agente",
    territorio,
  })),
];

async function main() {
  // Territori
  const { error: errT } = await supabase.from("territori").upsert(
    TERRITORI.map((nome) => ({ nome })),
    { onConflict: "nome", ignoreDuplicates: true },
  );
  if (errT) throw new Error(`Territori: ${errT.message}`);
  const { data: territori } = await supabase.from("territori").select("id, nome");
  const idTerritorio = new Map((territori ?? []).map((t) => [t.nome, t.id]));

  // Utenti già presenti (per poter rilanciare lo script)
  const esistenti = new Map<string, string>();
  for (let page = 1; ; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(`Lettura utenti: ${error.message}`);
    data.users.forEach((u) => u.email && esistenti.set(u.email, u.id));
    if (data.users.length < 200) break;
  }

  let creati = 0;
  for (const u of UTENTI) {
    let id = esistenti.get(u.email);
    if (!id) {
      const { data, error } = await supabase.auth.admin.createUser({
        email: u.email,
        password: PASSWORD,
        email_confirm: true,
        app_metadata: { ruolo: u.ruolo },
        user_metadata: { nome: u.nome, cognome: u.cognome },
      });
      if (error || !data.user) throw new Error(`Creazione utente di prova: ${error?.message}`);
      id = data.user.id;
      creati++;
    }
    const { error } = await supabase
      .from("profili")
      .update({ ruolo: u.ruolo, nome: u.nome, cognome: u.cognome, territorio_id: u.territorio ? idTerritorio.get(u.territorio) : null })
      .eq("id", id);
    if (error) throw new Error(`Profilo: ${error.message}`);
  }

  // Ogni manager gestisce il suo territorio
  for (const u of UTENTI.filter((x) => x.ruolo === "manager")) {
    const { data } = await supabase.from("profili").select("id").eq("email", u.email).single();
    await supabase.from("territori").update({ manager_id: data?.id }).eq("nome", u.territorio!);
  }

  console.log(`Fatto: ${TERRITORI.length} territori, ${UTENTI.length} utenti di prova (${creati} nuovi).`);
  console.log(`Accesso: admin@esempio.it, backoffice@esempio.it, manager.lombardia@esempio.it, capo1@esempio.it, agente1@esempio.it ...`);
}

main().catch((e) => {
  console.error((e as Error).message);
  process.exit(1);
});
