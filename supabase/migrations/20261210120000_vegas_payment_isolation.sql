-- Vegas P4 follow-up: the settlement payment check refuses to run outside READ COMMITTED (docs/ledger.md §4).
--
-- The check (20261209120000_vegas_ledger.sql) takes the settlement's advisory lock, then sums its payments in a new
-- statement. Under READ COMMITTED that statement sees every payment committed while it waited for the lock. Under
-- REPEATABLE READ or SERIALIZABLE the transaction keeps the snapshot from before the wait, so two payments arriving
-- together could both pass: against Postgres 17, two concurrent payments of 30 against 40 owed were both recorded.
-- Rather than rely on every writer keeping the default, the check now refuses any other isolation level, so such a
-- payment fails loudly instead of overpaying. The game server always writes at the default, READ COMMITTED.
--
-- Only the function changes (same name, same trigger); no table, grant or policy changes.

create or replace function vegas.settlement_payment_check() returns trigger
  language plpgsql
  set search_path = ''
as $$
declare
  owed      integer;
  paid      integer;
  original  vegas.settlement_payments%rowtype;
begin
  -- The sum below is only safe when it can see what committed while this transaction waited for the lock.
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'settlement payments must be written at READ COMMITTED, not %', upper(current_setting('transaction_isolation'))
      using errcode = 'invalid_transaction_state';
  end if;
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
