-- Vegas P3: accounts (ADR 0005; docs/persistence-audit.md §2.3, decisions D6-D8; security.md §4).
--
-- People sign in with Supabase Auth (email and password; the owner creates the accounts). The game server learns an
-- account's id from its verified access token and records which seats belong to it. vegas.accounts holds only that
-- id: no email, no name. Deleting a user in Supabase removes their vegas.accounts row, and every seat and table that
-- pointed at it falls back to a pseudonym (RQ-85: anonymize). Events never hold account ids, so nothing in the
-- append-only log needs changing when that happens.

create table vegas.accounts (
  id          uuid primary key,
  created_at  timestamptz not null default now()
);

-- Tie each account to its Supabase Auth user, so deleting the user deletes the row. Guarded: the plain Postgres used
-- by the tests and CI has no auth schema.
do $$
begin
  if exists (select from pg_tables where schemaname = 'auth' and tablename = 'users') then
    alter table vegas.accounts
      add constraint accounts_auth_user_fk foreign key (id) references auth.users (id) on delete cascade;
  end if;
end
$$;

-- The seat's account (null: a guest). One seat per account per table.
alter table vegas.participants
  add column account_id uuid references vegas.accounts (id) on delete set null;
create unique index participants_table_account_idx on vegas.participants (table_id, account_id) where account_id is not null;

-- The account that created the table (only accounts can host, RQ-83).
alter table vegas.tables
  add column host_account_id uuid references vegas.accounts (id) on delete set null;

alter table vegas.accounts enable row level security;

-- The game server adds accounts and reads them. No update, no delete: removal happens in Supabase Auth.
grant select, insert on vegas.accounts to vegas_server;
create policy server_ro on vegas.accounts for select to vegas_server using (true);
create policy server_in on vegas.accounts for insert to vegas_server with check (true);

-- The backup role reads every vegas table (decision D11; the storage tests fail without this).
grant select on vegas.accounts to vegas_backup;
create policy backup_read on vegas.accounts for select to vegas_backup using (true);
