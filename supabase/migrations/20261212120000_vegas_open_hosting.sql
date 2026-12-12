-- Vegas P5, open sign-up (owner's decisions, 2026-12-12; ADR 0005 amendment): verified accounts host automatically,
-- and the owner can still stop anyone hosting through vegas.hosts.
--
-- Until now only accounts listed in vegas.hosts could create tables (SEC-07). With open sign-up, an account whose
-- email address is verified hosts without being listed. vegas.hosts becomes the owner's override:
--
--   stop someone hosting:   insert into vegas.hosts (account_id, note, revoked_at) values ('<auth user id>', 'why', now())
--                             on conflict (account_id) do update set revoked_at = now();
--   let them host again:    update vegas.hosts set revoked_at = null where account_id = '<auth user id>';
--   more open tables:       update vegas.hosts set max_open_tables = 4 where account_id = '<auth user id>';
--
-- Whether the email is verified is read from Supabase Auth's own auth.users, inside the database, so it never
-- depends on a dashboard switch alone ("Allow new users to sign up" or "Confirm email"): SEC-07 stays true. The
-- per-account limits (2 open tables, 10 new tables a day) and the global cap on open tables are counted by the game
-- server; only the per-account override lives here.

alter table vegas.hosts
  add column revoked_at timestamptz,
  add column max_open_tables smallint check (max_open_tables is null or max_open_tables between 0 and 20);

comment on column vegas.hosts.revoked_at is
  'Set by the owner to stop this account hosting; null = may host. Existing open tables keep running.';
comment on column vegas.hosts.max_open_tables is
  'The owner''s override of the open-table limit for this account; null = the server''s default (2).';

-- Whether an account may create a table, and why not. Read by the game server when a table is created.
--   allowed  true or false
--   reason   'listed'       on vegas.hosts and not revoked (the pilot accounts, or anyone the owner added)
--            'verified'     not listed, and Supabase Auth has confirmed the email address
--            'revoked'      the owner stopped this account hosting
--            'unverified'   the email address isn't confirmed (a sign-up that never entered its code)
--            'blocked'      banned in Supabase Auth, or an anonymous user
--            'unknown'      no such user in Supabase Auth (deleted, or a made-up id)
--   max_open_tables  the owner's override, or null for the server's default
--
-- security definer, so the game server can read these four facts about one user without any access to auth.users
-- itself. The search path is empty and every name is schema-qualified, so the function can't be redirected to other
-- objects. plpgsql resolves auth.users when it runs, not when it is created: the plain Postgres used by the tests and
-- CI has no auth schema, and the tests create a stand-in where they need one.
create function vegas.host_status(p_account_id uuid)
returns table (allowed boolean, reason text, max_open_tables smallint)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  h          record;
  confirmed  boolean;
  banned     boolean;
  anonymous  boolean;
begin
  select u.email_confirmed_at is not null,
         coalesce(u.banned_until > now(), false),
         coalesce(u.is_anonymous, false)
    into confirmed, banned, anonymous
    from auth.users u
   where u.id = p_account_id and u.deleted_at is null;
  if not found then
    return query select false, 'unknown'::text, null::smallint;
    return;
  end if;
  if banned or anonymous then
    return query select false, 'blocked'::text, null::smallint;
    return;
  end if;

  select hs.revoked_at, hs.max_open_tables into h from vegas.hosts hs where hs.account_id = p_account_id;
  if found and h.revoked_at is not null then
    return query select false, 'revoked'::text, h.max_open_tables;
  elsif found then
    return query select true, 'listed'::text, h.max_open_tables;
  elsif confirmed then
    return query select true, 'verified'::text, null::smallint;
  else
    return query select false, 'unverified'::text, null::smallint;
  end if;
end
$$;

-- Only the game server may call it (owner, 2026-12-12). New functions are executable by PUBLIC by default; Supabase's
-- API roles are revoked by name as well, where they exist (the plain test Postgres has none of them).
revoke execute on function vegas.host_status(uuid) from public;
do $$
declare
  r text;
begin
  foreach r in array array['anon', 'authenticated', 'service_role'] loop
    if exists (select from pg_roles where rolname = r) then
      execute format('revoke execute on function vegas.host_status(uuid) from %I', r);
    end if;
  end loop;
end
$$;
grant execute on function vegas.host_status(uuid) to vegas_server;
