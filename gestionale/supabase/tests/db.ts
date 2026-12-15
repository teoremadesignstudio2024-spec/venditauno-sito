// Banco di prova del database: crea un Postgres pulito con le migrazioni
// e permette di eseguire query "come" un certo utente, con la RLS attiva.
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { Client } from "pg";

const BASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432";
const DIR = path.resolve(import.meta.dirname, "..");

export async function creaDatabaseDiProva(nome: string): Promise<Client> {
  const admin = new Client({ connectionString: `${BASE_URL}/postgres` });
  await admin.connect();
  await admin.query(`drop database if exists ${nome} with (force)`);
  await admin.query(`create database ${nome}`);
  await admin.end();

  const db = new Client({ connectionString: `${BASE_URL}/${nome}` });
  await db.connect();
  await db.query(readFileSync(path.join(DIR, "tests/supabase-stub.sql"), "utf8"));
  const migrazioni = readdirSync(path.join(DIR, "migrations")).filter((f) => f.endsWith(".sql")).sort();
  for (const file of migrazioni) {
    await db.query(readFileSync(path.join(DIR, "migrations", file), "utf8"));
  }
  return db;
}

/** Crea un utente come farebbe Supabase Auth; il trigger crea il profilo. */
export async function creaUtente(
  db: Client,
  dati: { ruolo: string; nome?: string; cognome?: string; email?: string; territorioId?: string | null },
): Promise<string> {
  const email = dati.email ?? `${crypto.randomUUID()}@prova.test`;
  const { rows } = await db.query(
    `insert into auth.users (email, raw_app_meta_data, raw_user_meta_data) values ($1, $2, $3) returning id`,
    [email, { ruolo: dati.ruolo }, { nome: dati.nome ?? "Nome", cognome: dati.cognome ?? "Cognome" }],
  );
  const id = rows[0].id as string;
  if (dati.territorioId) {
    await db.query(`update public.profili set territorio_id = $1 where id = $2`, [dati.territorioId, id]);
  }
  return id;
}

/** Esegue fn dentro una transazione come utente autenticato (RLS attiva), poi annulla tutto. */
export async function comeUtente<T>(db: Client, userId: string | null, fn: () => Promise<T>): Promise<T> {
  await db.query("begin");
  try {
    if (userId) {
      await db.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: userId, role: "authenticated" })]);
      await db.query("set local role authenticated");
    } else {
      await db.query("set local role anon");
    }
    return await fn();
  } finally {
    await db.query("rollback");
  }
}

/** Come comeUtente, ma restituisce l'errore invece di lanciarlo. */
export async function errore(db: Client, userId: string, sql: string, params: unknown[] = []): Promise<string | null> {
  return comeUtente(db, userId, async () => {
    try {
      await db.query("savepoint s");
      await db.query(sql, params);
      return null;
    } catch (e) {
      await db.query("rollback to savepoint s");
      return (e as Error).message;
    }
  });
}
