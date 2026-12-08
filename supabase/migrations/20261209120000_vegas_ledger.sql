-- Vegas P4: lifetime ledger and settlements (docs/design-system/proposals/P4-ledger.md §2; persistence-audit.md §3,
-- decisions D9 and D10; PRD LEDG-003 to LEDG-005, LEDG-007; INV-4, INV-12).
--
-- When a session ends, the game server writes each player's result and the final settle-up list. Payments against a
-- settlement are append-only: a payment may be partial, and a mistake is fixed by a reversal (a new row with the
-- negative amount of the payment it reverses), never by an update or a delete. These tables are projections of the
-- event log (SETTLEMENT_PLANNED, SETTLEMENT_PAYMENT_RECORDED, SETTLEMENT_PAYMENT_REVERSED), written in the same
-- transaction as their events. Chips only: integers, no currency, no notes.
--
-- No account ids here: a person's account comes from vegas.participants.account_id, so deleting a user in Supabase
-- anonymizes their ledger (RQ-85), and a guest who keeps a session on their account (RQ-7) gets it in their lifetime
-- ledger without a second write.

-- ---------------------------------------------------------------- tables

-- Each player's final result, written once when the session ends.
create table vegas.session_results (
  table_id     text not null,
  alias        text not null,
  nickname     text not null,
  buy_in       integer not null check (buy_in >= 0),
  rebuys       integer not null check (rebuys >= 0),
  adjustments  integer not null,                 -- host stack corrections, which can be negative
  cash_out     integer not null check (cash_out >= 0),
  net          integer not null,                 -- chips (INV-12)
  ended_at     timestamptz not null,
  primary key (table_id, alias),
  foreign key (table_id, alias) references vegas.participants (table_id, alias)
);

-- The final settle-up list (LEDG-003): "from pays to amount chips", written once when the session ends.
create table vegas.settlements (
  id          text primary key check (id like 'stl\_%'),
  table_id    text not null,
  from_alias  text not null,
  to_alias    text not null,
  amount      integer not null check (amount > 0),
  created_at  timestamptz not null,
  check (from_alias <> to_alias),
  foreign key (table_id, from_alias) references vegas.participants (table_id, alias),
  foreign key (table_id, to_alias)   references vegas.participants (table_id, alias)
);
create index settlements_table_idx on vegas.settlements (table_id);

-- Payments against a settlement. A reversal is a new row with the negative amount of the payment it names.
create table vegas.settlement_payments (
  id             text primary key check (id like 'pay\_%'),
  settlement_id  text not null references vegas.settlements (id),
  table_id       text not null,
  amount         integer not null check (amount <> 0),
  reverses       text unique references vegas.settlement_payments (id),  -- a payment is reversed at most once
  recorded_by    text not null,                                          -- the recorder's alias at that table
  recorded_at    timestamptz not null,
  check ((amount < 0) = (reverses is not null)),
  foreign key (table_id, recorded_by) references vegas.participants (table_id, alias)
);
create index settlement_payments_settlement_idx on vegas.settlement_payments (settlement_id);

-- The lifetime ledger goes from an account to its seats.
create index participants_account_idx on vegas.participants (account_id) where account_id is not null;

-- ---------------------------------------------------------------- append-only (like vegas.events, INV-4)

create function vegas.ledger_append_only() returns trigger
  language plpgsql
  set search_path = ''
as $$
begin
  raise exception 'vegas.% is append-only: record a reversal instead of changing or deleting rows', tg_table_name;
end
$$;

create trigger session_results_append_only before update or delete on vegas.session_results
  for each row execute function vegas.ledger_append_only();
create trigger session_results_no_truncate before truncate on vegas.session_results
  for each statement execute function vegas.ledger_append_only();
create trigger settlements_append_only before update or delete on vegas.settlements
  for each row execute function vegas.ledger_append_only();
create trigger settlements_no_truncate before truncate on vegas.settlements
  for each statement execute function vegas.ledger_append_only();
create trigger settlement_payments_append_only before update or delete on vegas.settlement_payments
  for each row execute function vegas.ledger_append_only();
create trigger settlement_payments_no_truncate before truncate on vegas.settlement_payments
  for each statement execute function vegas.ledger_append_only();

-- ---------------------------------------------------------------- payments add up

-- Holds even if the server had a bug: the total paid stays within 0 to the amount, and a reversal exactly cancels
-- one earlier payment (not a reversal) of the same settlement. The advisory lock serializes payments to one
-- settlement without needing UPDATE rights to lock its row.
create function vegas.settlement_payment_check() returns trigger
  language plpgsql
  set search_path = ''
as $$
declare
  owed      integer;
  paid      integer;
  original  vegas.settlement_payments%rowtype;
begin
  perform pg_advisory_xact_lock(hashtextextended('vegas.settlement:' || new.settlement_id, 0));
  select amount into owed from vegas.settlements where id = new.settlement_id and table_id = new.table_id;
  if owed is null then
    raise exception 'payment % names no settlement of table %', new.id, new.table_id;
  end if;
  select coalesce(sum(amount), 0) into paid from vegas.settlement_payments where settlement_id = new.settlement_id;
  if new.reverses is not null then
    select * into original from vegas.settlement_payments where id = new.reverses;
    if original.id is null or original.settlement_id <> new.settlement_id or original.amount <= 0 then
      raise exception 'a reversal must name a payment of the same settlement';
    end if;
    if new.amount <> -original.amount then
      raise exception 'a reversal cancels the whole payment (% chips)', original.amount;
    end if;
  end if;
  if paid + new.amount > owed then
    raise exception 'payments would exceed the % chips owed', owed;
  end if;
  if paid + new.amount < 0 then
    raise exception 'the total paid cannot go below zero';
  end if;
  return new;
end
$$;

create trigger settlement_payments_check before insert on vegas.settlement_payments
  for each row execute function vegas.settlement_payment_check();

-- ---------------------------------------------------------------- row-level security and grants

alter table vegas.session_results     enable row level security;
alter table vegas.settlements         enable row level security;
alter table vegas.settlement_payments enable row level security;

-- The game server reads and adds rows. No update, no delete (and the triggers refuse them anyway).
grant select, insert on vegas.session_results     to vegas_server;
grant select, insert on vegas.settlements         to vegas_server;
grant select, insert on vegas.settlement_payments to vegas_server;
create policy server_ro on vegas.session_results     for select to vegas_server using (true);
create policy server_in on vegas.session_results     for insert to vegas_server with check (true);
create policy server_ro on vegas.settlements         for select to vegas_server using (true);
create policy server_in on vegas.settlements         for insert to vegas_server with check (true);
create policy server_ro on vegas.settlement_payments for select to vegas_server using (true);
create policy server_in on vegas.settlement_payments for insert to vegas_server with check (true);

-- The backup role reads every vegas table (decision D11; the storage tests fail without this).
grant select on vegas.session_results     to vegas_backup;
grant select on vegas.settlements         to vegas_backup;
grant select on vegas.settlement_payments to vegas_backup;
create policy backup_read on vegas.session_results     for select to vegas_backup using (true);
create policy backup_read on vegas.settlements         for select to vegas_backup using (true);
create policy backup_read on vegas.settlement_payments for select to vegas_backup using (true);

-- No policy grants anon or authenticated anything: with RLS on, they see no rows even if the schema were exposed.
