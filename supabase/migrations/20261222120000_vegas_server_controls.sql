-- Vegas: an owner stop-switch and a way to close one table, both driven from SQL (no admin page, no public route).
-- The game server reads these on its existing periodic database poll. The owner sets them in the Supabase SQL editor:
--
--   pause new tables and hosting:   update vegas.server_controls set paused = true,  updated_at = now();
--   resume:                         update vegas.server_controls set paused = false, updated_at = now();
--   close one table (the current hand finishes, results are saved, then the session ends):
--                                   update vegas.tables set close_requested_at = now() where id = '<tbl_...>';
--
-- While paused, open games keep playing and finish normally; only creating a new table (the sign-in-gated action) is
-- refused. If the server cannot read these rows, it keeps its last known state.

create table vegas.server_controls (
  id         smallint primary key default 1 check (id = 1), -- a single row
  paused     boolean     not null default false,
  updated_at timestamptz not null default now()
);
comment on table vegas.server_controls is
  'Owner-controlled server switches, read by the game server on its periodic poll. The owner writes via SQL; the server only reads.';
insert into vegas.server_controls (id, paused) values (1, false) on conflict (id) do nothing;

alter table vegas.tables add column close_requested_at timestamptz;
comment on column vegas.tables.close_requested_at is
  'Set by the owner (SQL) to ask the server to end this table''s session: the current hand finishes and results are saved.';

-- The game server reads these; it never writes them. The owner writes as the table owner (postgres) and bypasses RLS.
alter table vegas.server_controls enable row level security;
create policy server_ro on vegas.server_controls for select to vegas_server using (true);
create policy backup_read on vegas.server_controls for select to vegas_backup using (true);
grant select on vegas.server_controls to vegas_server, vegas_backup;
