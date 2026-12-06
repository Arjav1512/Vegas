-- Vegas P2: one game server writes at a time (docs/deployment.md, "One writer during a deploy").
--
-- On every deploy Render starts the new server while the old one is still running and serving its open
-- connections (zero-downtime deploys, about 60 seconds of overlap). Both would hold the same tables in memory and
-- write to the same streams. This single-row lease makes one of them the writer: the new server waits, asks the
-- old one to hand over when players start reaching it, and loads the tables only after the old one has stored
-- everything and let go. Every write checks the lease in its own transaction, so a server that has lost it can
-- never write again. Holds no player data.

create table vegas.server_lease (
  id           smallint primary key default 1 check (id = 1),
  holder       text not null check (char_length(holder) between 1 and 64),
  expires_at   timestamptz not null,
  -- A newer server asking the holder to hand over (null when nobody is asking).
  takeover_by  text check (char_length(takeover_by) between 1 and 64),
  acquired_at  timestamptz not null default now()
);

alter table vegas.server_lease enable row level security;

grant select, insert, update on vegas.server_lease to vegas_server;
create policy server_rw on vegas.server_lease for all to vegas_server using (true) with check (true);

-- The backup role reads every vegas table (decision D11; the storage tests fail without this). The default
-- privileges from 20261206130000_vegas_backup_role.sql already grant SELECT; granted here too, explicitly.
grant select on vegas.server_lease to vegas_backup;
create policy backup_read on vegas.server_lease for select to vegas_backup using (true);
