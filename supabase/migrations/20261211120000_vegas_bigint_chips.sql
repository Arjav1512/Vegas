-- Vegas audit fix SEC-04 (security audit 2026-12-09): chip columns become bigint.
--
-- The ledger stored chips as integer (at most 2,147,483,647). Rebuys could push a player's session total past that,
-- and the session's results were then refused for good (SQLSTATE 22003): the table's storage stopped. The server
-- now caps chips well below that, and these columns are widened as a second safeguard. A rewrite of three small
-- tables; no data changes. The payment check's sums move to bigint with them.
--
-- Only types change: no table, grant, policy or trigger is added or removed. The game server reads every chip
-- value as a number (values stay far below 2^53).

alter table vegas.session_results
  alter column buy_in      type bigint,
  alter column rebuys      type bigint,
  alter column adjustments type bigint,
  alter column cash_out    type bigint,
  alter column net         type bigint;

alter table vegas.settlements          alter column amount type bigint;
alter table vegas.settlement_payments  alter column amount type bigint;

-- The same function as 20261210120000_vegas_payment_isolation.sql, with owed and paid as bigint.
create or replace function vegas.settlement_payment_check() returns trigger
  language plpgsql
  set search_path = ''
as $$
declare
  owed      bigint;
  paid      bigint;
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
