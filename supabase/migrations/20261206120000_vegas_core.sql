-- Vegas P1: durable tables, invites, participants, the append-only event log and between-hands snapshots
-- (docs/persistence-audit.md, ADR 0005). Applied by Supabase on push to main; reviewed by the owner before merge.
--
-- Everything lives in the private `vegas` schema. The Data API is disabled for the project and this schema is
-- never exposed; RLS is on for every table anyway (deny by default). The game server connects directly as the
-- `vegas_server` role, which gets only the grants and policies below.

create schema if not exists vegas;

-- The game server's login role. Created without a password: the owner sets one in the Supabase SQL editor
-- (never in this repository), then uses it in the server's DATABASE_URL.
do $$
begin
  if not exists (select from pg_roles where rolname = 'vegas_server') then
    create role vegas_server login noinherit;
  end if;
end
$$;

grant usage on schema vegas to vegas_server;

-- Supabase's API roles never see this schema (guarded so the file also runs on a plain Postgres in tests).
do $$
begin
  if exists (select from pg_roles where rolname = 'anon') then
    revoke all on schema vegas from anon;
  end if;
  if exists (select from pg_roles where rolname = 'authenticated') then
    revoke all on schema vegas from authenticated;
  end if;
end
$$;
revoke all on schema vegas from public;

-- ---------------------------------------------------------------- tables

create table vegas.tables (
  id          text primary key check (id like 'tbl\_%'),
  name        text not null,
  config      jsonb not null,
  settings    jsonb not null,
  status      text not null default 'open' check (status in ('open', 'ended')),
  created_at  timestamptz not null default now(),
  ended_at    timestamptz
);

-- Invite tokens: only the SHA-256 hash is stored (security.md §6).
create table vegas.invites (
  token_hash  text primary key check (char_length(token_hash) = 64),
  table_id    text not null references vegas.tables (id),
  expires_at  timestamptz not null,
  revoked_at  timestamptz
);
create index invites_table_idx on vegas.invites (table_id);

-- Participants and their guest tokens (hash only). Nicknames, seats and stacks live in events and snapshots.
create table vegas.participants (
  table_id          text not null references vegas.tables (id),
  alias             text not null check (alias like 'sp\_%'),
  guest_token_hash  text unique check (char_length(guest_token_hash) = 64),
  is_host           boolean not null default false,
  joined_at         timestamptz not null default now(),
  primary key (table_id, alias)
);

-- ---------------------------------------------------------------- event log

-- Append-only and versioned (INV-4, INV-5). PUBLIC payloads are plain JSON; SEAT_PRIVATE and SYSTEM_RESTRICTED
-- payloads are encrypted by the game server (AES-256-GCM, TD-014) and stored as bytes.
create table vegas.events (
  stream_id       text not null,
  seq             integer not null check (seq > 0),
  table_id        text not null references vegas.tables (id),
  type            text not null,
  visibility      text not null check (visibility in ('PUBLIC', 'SEAT_PRIVATE', 'SYSTEM_RESTRICTED')),
  seat            smallint,
  schema_version  smallint not null,
  payload         jsonb,
  payload_enc     bytea,
  occurred_at     timestamptz not null,
  primary key (stream_id, seq),
  check ((visibility = 'PUBLIC') = (payload is not null and payload_enc is null)),
  check ((visibility <> 'PUBLIC') = (payload is null and payload_enc is not null))
);
create index events_table_idx on vegas.events (table_id, occurred_at);

create function vegas.events_append_only() returns trigger
  language plpgsql
  set search_path = ''
as $$
begin
  raise exception 'vegas.events is append-only (INV-4)';
end
$$;

create trigger events_append_only
  before update or delete on vegas.events
  for each row execute function vegas.events_append_only();

create trigger events_no_truncate
  before truncate on vegas.events
  for each statement execute function vegas.events_append_only();

-- ---------------------------------------------------------------- snapshots

-- A table's live state with any hand in progress left out (stacks as before that hand), written with each change
-- to the session. A cache: the event log stays the source of truth for the ledger. Never holds hidden information.
create table vegas.table_snapshots (
  table_id     text primary key references vegas.tables (id),
  hand_number  integer not null check (hand_number >= 0),
  session_seq  integer not null check (session_seq > 0),
  state        jsonb not null,
  saved_at     timestamptz not null default now()
);

-- ---------------------------------------------------------------- access

alter table vegas.tables          enable row level security;
alter table vegas.invites         enable row level security;
alter table vegas.participants    enable row level security;
alter table vegas.events          enable row level security;
alter table vegas.table_snapshots enable row level security;

grant select, insert, update on vegas.tables          to vegas_server;
grant select, insert, update on vegas.invites         to vegas_server;
grant select, insert, update on vegas.participants    to vegas_server;
grant select, insert         on vegas.events          to vegas_server;  -- no update, no delete (INV-4)
grant select, insert, update on vegas.table_snapshots to vegas_server;

create policy server_rw on vegas.tables          for all to vegas_server using (true) with check (true);
create policy server_rw on vegas.invites         for all to vegas_server using (true) with check (true);
create policy server_rw on vegas.participants    for all to vegas_server using (true) with check (true);
create policy server_ro on vegas.events          for select to vegas_server using (true);
create policy server_in on vegas.events          for insert to vegas_server with check (true);
create policy server_rw on vegas.table_snapshots for all to vegas_server using (true) with check (true);
-- No policy grants anon or authenticated anything: with RLS on, they see no rows even if the schema were exposed.
