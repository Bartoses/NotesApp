// Storage for a dedicated Postgres database (Vercel/Neon). Created automatically on first use.
export const SYNC_SCHEMA = `
create schema if not exists sb;

create table if not exists sb.owner (
  only_row boolean primary key default true check (only_row),
  token_hash bytea not null,
  created_at timestamptz not null default now()
);
create sequence if not exists sb.record_seq;
create table if not exists sb.records (
  key text primary key check (length(key) <= 200),
  seq bigint not null,
  deleted boolean not null default false,
  payload text,
  updated_at timestamptz not null default now()
);
create index if not exists records_seq_idx on sb.records (seq);
alter table sb.owner enable row level security;
alter table sb.records enable row level security;

-- Wrong passcode guesses from devices that have never signed in.
create table if not exists sb.guesses (phrase text primary key, used int not null default 0);
-- The one key that lets a Siri shortcut add notes (and nothing else). Only its hash is stored.
create table if not exists sb.capture_key (
  only_row boolean primary key default true check (only_row),
  key_hash text not null, device text not null, tz text not null, day text, used int not null default 0
);
-- The one key that lets a work assistant read work notes . Only its hash is stored.
create table if not exists sb.work_key (only_row boolean primary key default true check (only_row), key_hash text not null, last_used timestamptz);
alter table sb.work_key add column if not exists can_write boolean not null default false; -- may it also add and change work to-dos?
alter table sb.work_key add column if not exists day text, add column if not exists used int not null default 0;
-- When SB last looked for things to point out, so it happens once a day.
create table if not exists sb.heads_run (only_row boolean primary key default true check (only_row), day text, last_day text, runs int not null default 0, at timestamptz not null);
-- When SB last suggested times for the week.
create table if not exists sb.week_run (only_row boolean primary key default true check (only_row), day text not null, runs int not null, at timestamptz not null);
-- planned: the day of the last whole plan. fixed: the last day it replaced times that no longer fit.
alter table sb.week_run add column if not exists planned text, add column if not exists fixed text;
-- Notes just spoken to Siri, safe here until they are organized; payload is encrypted.
create table if not exists sb.inbox (id text primary key, payload text not null, device text not null, tz text not null, leased_until timestamptz);
-- Devices that want the 7am brief; payload is encrypted.
create table if not exists sb.push (id text primary key, payload text not null, tz text not null, last_day text);
alter table sb.push add column if not exists cards boolean not null default false; -- may the brief mention a page card?
alter table sb.push add column if not exists heads boolean not null default false; -- may it spell out personal heads-ups?
-- Connected Google accounts; payload is encrypted.
create table if not exists sb.google_accounts (
  email text primary key,
  payload text not null,
  added_at timestamptz not null default now()
);

create or replace function public.sb_sync(p_token text, p_since bigint default 0, p_changes jsonb default '[]'::jsonb)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_hash bytea;
  v_ok boolean;
  v_change jsonb;
  v_seq bigint;
  v_current bigint;
  v_accepted jsonb := '[]'::jsonb;
  v_rows jsonb;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('error', 'unauthorized');
  end if;
  v_hash := pg_catalog.sha256(pg_catalog.convert_to(p_token, 'UTF8'));
  -- The first device to connect claims the store; afterwards only its token works.
  insert into sb.owner (token_hash) values (v_hash) on conflict do nothing;
  select o.token_hash = v_hash into v_ok from sb.owner o;
  if v_ok is not true then
    return jsonb_build_object('error', 'unauthorized');
  end if;

  if jsonb_array_length(p_changes) > 0 then
    if jsonb_array_length(p_changes) > 200 then
      return jsonb_build_object('error', 'too_many_changes');
    end if;
    -- Stay well inside the free plan's storage.
    if pg_catalog.pg_total_relation_size('sb.records'::regclass) > 100 * 1024 * 1024 then
      return jsonb_build_object('error', 'storage_full');
    end if;
    -- One writer at a time, so readers never skip a sequence number.
    perform pg_catalog.pg_advisory_xact_lock(727274);
    for v_change in select * from jsonb_array_elements(p_changes) loop
      select r.seq into v_current from sb.records r where r.key = v_change->>'key';
      -- Skip if another device changed this record since the caller last saw it.
      if coalesce(v_current, 0) <> (v_change->>'base')::bigint then
        continue;
      end if;
      v_seq := pg_catalog.nextval('sb.record_seq');
      insert into sb.records (key, seq, deleted, payload)
      values (v_change->>'key', v_seq, (v_change->>'deleted')::boolean, v_change->>'payload')
      on conflict (key) do update
        set seq = excluded.seq, deleted = excluded.deleted, payload = excluded.payload, updated_at = pg_catalog.now();
      v_accepted := v_accepted || jsonb_build_object('key', v_change->>'key', 'seq', v_seq);
    end loop;
    return jsonb_build_object('accepted', v_accepted);
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('key', x.key, 'seq', x.seq, 'deleted', x.deleted, 'payload', x.payload) order by x.seq), '[]'::jsonb)
  into v_rows
  from (
    -- Page by size as well as count so a response stays under hosting limits.
    select y.* from (
      select r.key, r.seq, r.deleted, r.payload,
             sum(coalesce(length(r.payload), 0)) over (order by r.seq) as running,
             row_number() over (order by r.seq) as n
      from (select * from sb.records where seq > p_since order by seq limit 200) r
    ) y
    where y.running <= 2500000 or y.n = 1
  ) x;
  return jsonb_build_object('rows', v_rows);
end;
$$;
`;
