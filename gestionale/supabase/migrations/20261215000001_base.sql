-- =====================================================================
-- 0001 · Base: ruoli, territori, profili, funzioni di permesso, registro
-- =====================================================================

-- Le funzioni di permesso stanno in uno schema non esposto dalle API.
create schema if not exists app;
grant usage on schema app to authenticated, service_role;

create type public.ruolo_utente as enum ('admin', 'manager', 'capo_squadra', 'agente', 'backoffice');

-- Aggiorna updated_at a ogni modifica.
create or replace function app.tocca_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------------
-- Territori
-- ---------------------------------------------------------------------
create table public.territori (
  id          uuid primary key default gen_random_uuid(),
  nome        text not null unique,
  manager_id  uuid,               -- FK aggiunta dopo profili
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create trigger territori_updated before update on public.territori
  for each row execute function app.tocca_updated_at();

-- ---------------------------------------------------------------------
-- Profili: uno per ogni utente di Supabase Auth
-- ---------------------------------------------------------------------
create table public.profili (
  id            uuid primary key references auth.users(id) on delete cascade,
  ruolo         public.ruolo_utente not null default 'agente',
  nome          text not null default '',
  cognome       text not null default '',
  email         text,
  telefono      text,
  territorio_id uuid references public.territori(id) on delete set null,
  attivo        boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index on public.profili (territorio_id);
create trigger profili_updated before update on public.profili
  for each row execute function app.tocca_updated_at();

alter table public.territori
  add constraint territori_manager_fk foreign key (manager_id) references public.profili(id) on delete set null;

-- Alla creazione di un utente in Auth nasce il suo profilo.
-- Il ruolo si legge da app_metadata, che solo il server (service role) può scrivere.
create or replace function app.crea_profilo_da_auth() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profili (id, email, ruolo, nome, cognome)
  values (
    new.id,
    new.email,
    coalesce((new.raw_app_meta_data ->> 'ruolo')::public.ruolo_utente, 'agente'),
    coalesce(new.raw_user_meta_data ->> 'nome', ''),
    coalesce(new.raw_user_meta_data ->> 'cognome', '')
  )
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function app.crea_profilo_da_auth();

-- ---------------------------------------------------------------------
-- Funzioni di permesso (security definer: leggono profili senza RLS,
-- così le policy non si richiamano a vicenda all'infinito)
-- ---------------------------------------------------------------------
create or replace function app.ruolo() returns public.ruolo_utente
language sql stable security definer set search_path = '' as $$
  select ruolo from public.profili where id = auth.uid() and attivo
$$;

create or replace function app.e_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(app.ruolo() = 'admin', false)
$$;

create or replace function app.e_backoffice() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(app.ruolo() = 'backoffice', false)
$$;

-- Territorio del manager corrente (null per gli altri ruoli).
create or replace function app.territorio_gestito() returns uuid
language sql stable security definer set search_path = '' as $$
  select p.territorio_id from public.profili p
  where p.id = auth.uid() and p.attivo and p.ruolo = 'manager'
$$;

grant execute on all functions in schema app to authenticated, service_role;

-- ---------------------------------------------------------------------
-- RLS: territori e profili
-- ---------------------------------------------------------------------
alter table public.territori enable row level security;

create policy territori_lettura on public.territori
  for select to authenticated using (app.ruolo() is not null);
create policy territori_scrittura_admin on public.territori
  for all to authenticated using (app.e_admin()) with check (app.e_admin());

alter table public.profili enable row level security;

create policy profili_se_stesso on public.profili
  for select to authenticated using (id = auth.uid());
create policy profili_admin_backoffice on public.profili
  for select to authenticated using (app.e_admin() or app.e_backoffice());
create policy profili_manager on public.profili
  for select to authenticated using (territorio_id is not null and territorio_id = app.territorio_gestito());
-- La visibilità del capo squadra sul suo team si aggiunge nel modulo Agenti.

create policy profili_scrittura_admin on public.profili
  for all to authenticated using (app.e_admin()) with check (app.e_admin());

-- ---------------------------------------------------------------------
-- Registro attività: solo id e nomi di azione, MAI dati personali
-- ---------------------------------------------------------------------
create table public.registro_attivita (
  id         bigint generated always as identity primary key,
  utente_id  uuid references public.profili(id) on delete set null,
  azione     text not null,        -- es. 'pratica.chiusa'
  tabella    text not null,
  record_id  uuid,
  creato_il  timestamptz not null default now()
);
create index on public.registro_attivita (tabella, record_id);
alter table public.registro_attivita enable row level security;
create policy registro_lettura_admin on public.registro_attivita
  for select to authenticated using (app.e_admin());

create or replace function app.registra(p_azione text, p_tabella text, p_record uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.registro_attivita (utente_id, azione, tabella, record_id)
  values (auth.uid(), p_azione, p_tabella, p_record)
$$;

-- ---------------------------------------------------------------------
-- Riferimenti verso sistemi esterni (GoHighLevel, portali, Stripe, Calendar)
-- Pronta per le integrazioni future: nessuna integrazione è attiva ora.
-- ---------------------------------------------------------------------
create table public.riferimenti_esterni (
  id                    uuid primary key default gen_random_uuid(),
  entita                text not null,  -- es. 'immobile', 'cliente', 'agente'
  entita_id             uuid not null,
  sistema               text not null check (sistema in ('ghl', 'immobiliare', 'idealista', 'stripe', 'gcal')),
  id_esterno            text not null,
  ultima_sincronizzazione timestamptz,
  created_at            timestamptz not null default now(),
  unique (entita, entita_id, sistema)
);
alter table public.riferimenti_esterni enable row level security;
create policy riferimenti_admin on public.riferimenti_esterni
  for all to authenticated using (app.e_admin()) with check (app.e_admin());
