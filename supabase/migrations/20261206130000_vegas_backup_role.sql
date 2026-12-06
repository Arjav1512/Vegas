-- Vegas P1: a read-only role for the scheduled backup job (decision D11). It can read the vegas schema for
-- pg_dump and nothing else: no writes, no other schemas. Created without a password: the owner sets one in the
-- Supabase SQL editor and stores the connection string only as a GitHub Actions secret (BACKUP_DATABASE_URL).

do $$
begin
  if not exists (select from pg_roles where rolname = 'vegas_backup') then
    create role vegas_backup login noinherit;
  end if;
end
$$;

grant usage on schema vegas to vegas_backup;
grant select on all tables in schema vegas to vegas_backup;
alter default privileges in schema vegas grant select on tables to vegas_backup;

create policy backup_read on vegas.tables          for select to vegas_backup using (true);
create policy backup_read on vegas.invites         for select to vegas_backup using (true);
create policy backup_read on vegas.participants    for select to vegas_backup using (true);
create policy backup_read on vegas.events          for select to vegas_backup using (true);
create policy backup_read on vegas.table_snapshots for select to vegas_backup using (true);
