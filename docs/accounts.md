# Accounts (P3)

How sign-in works in Vegas, what the game server checks, the database change, and the owner's Supabase settings.
Decisions: RQ-82 (email and password, sign-up closed, the owner creates accounts), RQ-83 (only accounts host),
RQ-7 (a guest can move the current session to an account), RQ-85 (deleting an account anonymizes). ADR 0005.

**Status:** built (P3, waiting for the owner's review).
- Server: token checks, the hosting rule, account seats and linking, and the database migration.
- Web app: the sign-in screens A1–A5 as approved on 2026-12-07 (`design-system/screens/A1SignIn.md` to
  `A5Saved.md`).
- Tested end to end against a fake Supabase Auth (`apps/web/e2e/accounts.spec.ts`).

## 1. How it works

- **Signing in:** the web app signs in with supabase-js, using the project URL and publishable key, both public.
  It receives a short-lived access token (a JWT, about an hour) that supabase-js refreshes. supabase-js is used only
  for sign-in (D13).
- **Sending the token:** the token goes to the game server only in a message body, never in a URL:
  - `Authorization: Bearer …` on the HTTP API;
  - the WebSocket `HELLO`;
  - the `LINK_ACCOUNT` intent.
- **What the server checks** (`apps/server/src/auth.ts`, jose 6.2.18, TD-023):
  - the signature, against the project's published signing keys (`/auth/v1/.well-known/jwks.json`, cached).
    Asymmetric keys only (ES256, RS256, EdDSA); the legacy shared-secret HS256 is refused;
  - the issuer (`<SUPABASE_URL>/auth/v1`) and the audience `authenticated`;
  - expiry, role `authenticated`, not an anonymous user, and a UUID subject. The account id is the subject.
  - The token is never logged; a test checks this.
- **Accounts on or off:** the server's `SUPABASE_URL` turns accounts on. Required in production. Locally, leave it
  unset and guests host as before.

| | Accounts off (local development) | Accounts on (production) |
|---|---|---|
| Create a table | Anyone | Signed-in accounts only (`ACCOUNT_REQUIRED` otherwise, RQ-83) |
| Follow an invite | Guest | Guest, or an account (the seat belongs to it from the start) |
| Open a table you're seated at | The tab's seat token | The seat token, or the account's token (any device) |
| Guest → account | Not available | `LINK_ACCOUNT` after the guest confirms (RQ-7) |

- **Guests are unchanged.** An account adds identity, never access: a seat still needs an invite or an existing seat
  (INV-7).
- **One seat per account per table.** Following the invite again on another device, or opening the table with the
  account's token, returns the same seat. Other tabs keep working.
- **Linking (RQ-7):**
  1. The seat moves to the account.
  2. The guest token is revoked, and the tab gets a new seat token (`SEAT_TOKEN`).
  3. The session log records `GUEST_LINKED_ACCOUNT` with the alias only.
  4. Only this session moves; nothing from other sessions is touched.
- **Changing the password (A6, 2026-12-09):** Account menu → **Change password**: the current password, a new one of
  at least 10 characters, and the same again. No email is involved. The web app (`apps/web/src/account/auth.ts`):
  1. checks the current password by signing in with it (Supabase's update needs only the session, so this is
     what proves the person at the keyboard knows it, and it makes the session recent for Supabase's "secure
     password change");
  2. updates it with `updateUser({ password, current_password })`. Supabase refuses the same password again
     (`same_password`) and anything under its own minimum (`weak_password`);
  3. signs out the account's other devices (`signOut({ scope: "others" })`); this browser stays signed in.

  The game server isn't involved: it only checks access tokens, which keep working until they expire (at most an
  hour, as after sign-out).
- **No account ids in events or snapshots.** The link lives only in `vegas.participants.account_id`. When the owner
  deletes a user in Supabase, the account row goes and every seat that pointed at it becomes a pseudonym again
  (RQ-85). Nothing in the append-only log needs changing.

## 2. The database change

Migration `20261208120000_vegas_accounts.sql`:
- **`vegas.accounts`:** account ids only (no email, no name). On Supabase each row is tied to its Auth user
  (`on delete cascade`). RLS is on. `vegas_server` may read and add rows, never change or delete them. `vegas_backup`
  may read them.
- **New columns:** `vegas.participants.account_id` (unique per table) and `vegas.tables.host_account_id`, both set to
  null when the account is deleted.
- **Checked on Supabase's Postgres image** (17.6.1.134), with all four migrations:
  - `vegas_server` can add an account row for a real Auth user and is refused for a made-up id;
  - deleting the Auth user removes the row and sets the seat's and table's account to null;
  - 7 tables, all with RLS, and 16 policies;
  - `service_role` has no access.

After merging, confirm it in the SQL Editor:

```sql
select
  (select count(*) from supabase_migrations.schema_migrations
     where version in ('20261206120000', '20261206130000', '20261207120000', '20261208120000')) as migrations_applied,
  (select count(*) from pg_tables where schemaname = 'vegas')                                 as vegas_tables,
  (select count(*) from pg_tables where schemaname = 'vegas' and rowsecurity)                 as tables_with_rls,
  (select count(*) from pg_policies where schemaname = 'vegas')                               as policies,
  (select count(*) from pg_constraint where conname = 'accounts_auth_user_fk')                as accounts_tied_to_auth,
  has_schema_privilege('anon', 'vegas', 'usage')
    or has_schema_privilege('authenticated', 'vegas', 'usage')
    or has_schema_privilege('service_role', 'vegas', 'usage')                                 as api_roles_can_see_vegas;
```

Expected: **4**, **7**, **7**, **16**, **1**, **false**.

## 3. Owner: Supabase Auth settings

Change these once, in the Supabase dashboard for the "Vegas" project. No value from here goes into the chat. Only
the two public values in step 5 go anywhere: your local `.env`, and later Vercel and Render.

1. **Close sign-up:** **Authentication** → **Sign In / Providers** → **User Signups** → turn **Allow new users to sign
   up** off. Make sure **Allow anonymous sign-ins** is off. Click **Save changes**.
2. **Email and password, no confirmation:** same page → **Email** (under Auth Providers) → **Enable Email provider**
   on, **Confirm email** off. Set **Minimum password length** to 10, the same as Change password asks (A6).
   **Save**.
3. **Asymmetric signing keys** (the game server refuses the legacy shared secret):
   - Open **Project Settings** → **JWT Keys**.
   - If the **Current key** is ECC (P-256) or RSA, nothing to do.
   - If it says **Legacy HS256 (Shared Secret)**, click **Migrate JWT secret**, then, on the new standby key, **Rotate
     keys**.
   - Existing sessions stay valid until they expire, and the legacy API keys keep working.
   - To confirm, open `https://<project-ref>.supabase.co/auth/v1/.well-known/jwks.json` in your browser. It should list
     one key with `"kty":"EC"` (or `"RSA"`).
4. **Site URL:** **Authentication** → **URL Configuration** → **Site URL** = `https://vegas-web-pi.vercel.app` →
   **Save**. It isn't used by password sign-in, but it will be by emails once Resend is set up.
5. **The two public values** (for step 7 and later Vercel and Render):
   - **Project URL:** **Project Settings** → **Data API** (or the **Connect** button), for example
     `https://abcdefgh.supabase.co`.
   - **Publishable key:** **Project Settings** → **API Keys** → the **Publishable key** (`sb_publishable_…`). If you
     only see "Legacy API keys", open the **Publishable and secret API keys** tab and click **Create new API keys**.
   - **Never use the secret key** (`sb_secret_…`) or the legacy `service_role` key. Vegas needs neither, and the build
     fails if one gets into the web app.
6. **Create the pilot accounts** (that is the allowlist, RQ-86): **Authentication** → **Users** → **Add user** →
   **Create new user**. Enter the email and a password, tick **Auto Confirm User**, then **Create user**. Do this for
   yourself first. Give each friend their password privately (not through Vegas). To reset one later: the user's
   **⋯** menu → reset or set a new password.

   The Data API being off doesn't affect sign-in: Auth is a separate service.

   **Who may host (SEC-07, migration `20261211130000_vegas_hosts.sql`):** creating a table also needs the account in
   `vegas.hosts`, so hosting stays closed even if sign-up were ever switched on. Everyone who had used Vegas when the
   migration ran was added. To let a new friend host, copy their **User UID** from **Authentication** → **Users**,
   then in the **SQL Editor** run:
   ```sql
   insert into vegas.hosts (account_id, note) values ('<User UID>', '<who it is>');
   ```
   To stop someone hosting: `delete from vegas.hosts where account_id = '<User UID>';`. Joining tables and the
   lifetime ledger don't need it. An account that isn't listed sees "This account can't host tables yet. Ask the
   owner to add it." Deleting the user in Supabase removes them from the list too.

7. **Your local `.env`** (public values only; local development stays in memory, so `DATABASE_URL` stays empty):
   ```
   VITE_SUPABASE_URL=<Project URL from step 5>
   VITE_SUPABASE_PUBLISHABLE_KEY=<sb_publishable_… from step 5>
   SUPABASE_URL=<the same Project URL>
   ```
   - `SUPABASE_URL` is the server's copy: with it, your local server checks tokens and only signed-in accounts host.
     Leave it empty to keep hosting as a guest locally.
   - Restart `pnpm dev` after changing `.env`.
   - Then open http://localhost:5173: **Sign in** in the header signs in with the accounts from step 6.

8. **Vercel** (when you deploy): **Settings** → **Environment Variables** → add `VITE_SUPABASE_URL` and
   `VITE_SUPABASE_PUBLISHABLE_KEY` (the same public values), all environments. **Render**'s `SUPABASE_URL` is asked
   for when you apply the Blueprint (`docs/deployment.md` §5 C).

## 4. Known limits (pilot)

- **Sign-out, deleting or banning:** the server checks tokens locally and doesn't ask Supabase each time, so a token
  stays usable until it expires, at most one hour after sign-out. Deleting or banning a user in Supabase stops them
  signing in again and turns their seats into pseudonyms, but an access token they already hold keeps working at the
  tables for up to that hour (SEC-10, security audit 2026-12-09). Their seat is then stored as a guest's (SEC-04). To
  remove someone from a table at once, the host removes them there.
- **Passwords:** players change their own (A6), but there's no "forgot password" email until custom SMTP (Resend)
  is set up. The owner resets a forgotten password in the dashboard.
- **Names:** accounts have no display name in P3. The nickname is still chosen per table.
