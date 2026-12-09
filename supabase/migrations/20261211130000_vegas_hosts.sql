-- Vegas audit fix SEC-07 (security audit 2026-12-09): who may host, held in the database, not only in a dashboard
-- switch.
--
-- Until now any account Supabase signed in could host a table. Sign-up is closed in the Supabase dashboard, but if
-- that switch were ever turned on, anyone could create an account and host. vegas.hosts lists the accounts allowed to
-- create tables (owner's decision, 2026-12-09). The game server reads it when a table is created; it can't change it.
-- The owner adds or removes hosts with SQL in the Supabase SQL editor (docs/accounts.md §3):
--
--   insert into vegas.hosts (account_id, note) values ('<auth user id>', 'Maya');
--   delete from vegas.hosts where account_id = '<auth user id>';
--
-- An account id is the user's id in Supabase Auth (Authentication → Users). It doesn't need to have played yet, so
-- this table refers to auth.users, not vegas.accounts. Joining tables, seats and the lifetime ledger don't depend on
-- it: only hosting does.

create table vegas.hosts (
  account_id  uuid primary key,
  note        text check (note is null or char_length(note) <= 80),   -- the owner's reminder of who it is; never shown
  added_at    timestamptz not null default now()
);

-- Deleting the user in Supabase Auth removes them here too. Guarded like 20261208120000_vegas_accounts.sql: the
-- plain Postgres used by the tests and CI has no auth schema.
do $$
begin
  if exists (select from pg_tables where schemaname = 'auth' and tablename = 'users') then
    alter table vegas.hosts
      add constraint hosts_auth_user_fk foreign key (account_id) references auth.users (id) on delete cascade;
  end if;
end
$$;

-- Everyone who has used Vegas so far was created by the owner (sign-up has always been closed), so they all keep
-- hosting. Later accounts host only once the owner adds them.
insert into vegas.hosts (account_id, note)
  select id, 'existing account (20261211130000)' from vegas.accounts
  on conflict (account_id) do nothing;

alter table vegas.hosts enable row level security;

-- The game server only reads it. The backup role reads it like every other table.
grant select on vegas.hosts to vegas_server;
create policy server_ro on vegas.hosts for select to vegas_server using (true);
grant select on vegas.hosts to vegas_backup;
create policy backup_read on vegas.hosts for select to vegas_backup using (true);
