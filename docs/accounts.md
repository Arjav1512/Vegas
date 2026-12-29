# Accounts (P3, P5)

How sign-in works in Vegas, what the game server checks, the database changes, and the owner's Supabase settings.
**Open sign-up (P5) is live since 2026-12-17: §5 to §8.** Anyone can create an account; §6 replaces §3 steps 1, 2 and 6.
Decisions: RQ-82 (email and password; during the pilot sign-up was closed), RQ-83 (only accounts host),
RQ-7 (a guest can move the current session to an account), RQ-85 (deleting an account anonymizes). ADR 0005.

**Status:** live (P3 since 2026-12-09, P5 since 2026-12-17).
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
     (`same_password`) and anything under its own minimum (`weak_password`). `current_password` is enforced
     server-side once the project's **Require current password when changing password** setting is on;
  3. if the project's **Secure password change** setting then asks to reauthenticate (only when the session is older
     than 24 h — the sign-in in step 1 normally keeps it recent), the app emails a code (`reauthenticate()`) and
     retries the update with it as `nonce` (owner, 2026-12-29);
  4. signs out the account's other devices (`signOut({ scope: "others" })`); this browser stays signed in.

  **Forgot password** (A10) must keep working without a current password: the reset flow verifies the emailed code and
  calls `updateUser({ password })` with no `current_password`. Note GoTrue bug supabase/auth#2497 — "Require current
  password" only exempts sessions with an `otp`/`magiclink` AMR, not a `recovery` one, so before enabling it the owner
  must test that Forgot password still works (sign out → Forgot password → set a new password); if it breaks, leave
  "Require current password" off and rely on "Secure password change" plus the step-1 sign-in. "Set a password" (A11,
  an account that never had one) likewise sends no current password.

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

**Steps 1, 2 and 6 are the pilot's (sign-up closed, no email confirmation) and no longer apply: P5's settings are in
§6.** Steps 3, 4, 5, 7 and 8 still hold.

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
   To stop someone hosting: since P5, set `revoked_at` (§7); deleting the row no longer stops a verified account.
   Joining tables and the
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
- **Passwords:** players change their own (A6) or reset a forgotten one with an emailed code (A10, since P5).
- **Names:** accounts have no display name in P3. The nickname is still chosen per table.

## 5. Open sign-up (P5)

Decisions: ADR 0005 amendment (2026-12-12), TD-012 (amended), TD-029 (Cloudflare Turnstile). Screens A7–A11 and E9
(`design-system/screens/`).

- **Sign up:** an email address, then a code Supabase emails (a code, not a link: links from email often open
  in another browser on iPhones), then a password of at least 10 characters. supabase-js:
  `signInWithOtp({ email, options: { shouldCreateUser: true, data: { password_set: false }, captchaToken } })`,
  `verifyOtp({ email, token, type: "email" })`, `updateUser({ password, data: { password_set: true } })`.
- **Forgot password:** `resetPasswordForEmail(email, { captchaToken })`, `verifyOtp({ …, type: "recovery" })`,
  `updateUser({ password })`, then `signOut({ scope: "others" })`.
- **An existing account through Create an account** gets reset wording and its other devices are signed out (owner's
  change 1). **A sign-up that never set a password** finishes later: "Set a password" in the account menu (A11), or
  Create an account / Forgot password again.
- **No enumeration:** a new and an existing address get the same answers and screens; a wrong password is one message.
- **Turnstile** on sign-up, reset and every password sign-in (Supabase's CAPTCHA protection covers all of them, so
  A6 Change password's check of the current password needs a token too). A6 keeps its own sign-in check regardless of
  the server settings, and also sends `current_password` and handles a reauthentication code, so both "Require current
  password" and "Secure password change" can be turned on — subject to the Forgot-password test noted at A6 (owner,
  2026-12-29).
- **Where the person returns:** every step runs in the same dialog over the page they were on: an invite takes them to
  that table (A4 Keep this session follows for a guest); otherwise the landing page or the Create table form, filled in.
- **Hosting (migration `20261212120000_vegas_open_hosting.sql`):** a verified account hosts automatically. The game
  server asks `vegas.host_status(account)`, which reads Supabase Auth's own record (email confirmed, not banned or
  deleted) and `vegas.hosts` (the owner's revocations and overrides), so no dashboard switch alone opens hosting
  (SEC-07). Limits: 2 open tables per account (override per account), 10 new tables per account in 24 hours, and at
  most 20 open tables on the server (`MAX_OPEN_TABLES`).
- **Bandwidth guard (same migration):** the server counts the bytes it sends to players, and estimates what it sends to the
  database, per Render billing period
  (`vegas.bandwidth_usage`); a warning in the log at 3 GB; new tables refused at 4 GB ("Vegas is full right now");
  open tables keep playing. `/api/health` shows `bandwidth`.

## 6. Owner: the P5 settings, in order (done 2026-12-17)

All nine steps are done; keep them for reference, or to set the project up again. The owner checked on the live site:
sign-in with CAPTCHA on, Forgot password (the code arrived within seconds), a full new sign-up, and hosting a table with
the new account.

Nothing here goes into the chat. The order matters: CAPTCHA protection before the web app sends tokens would stop
every sign-in, and sign-up opens last.

1. **Gmail (₹0, no domain):** create a dedicated Gmail account for Vegas; turn on **2-Step Verification**; create an
   **App Password** (Google Account → Security → 2-Step Verification → App passwords). Enter it only in Supabase →
   **Authentication** → **Emails** → **SMTP Settings** → Enable custom SMTP: host `smtp.gmail.com`, port `465`,
   username the full Gmail address, password the App Password, sender email the same Gmail address, sender name
   **Vegas**.
2. **Email templates** (same page, Templates): paste `supabase/templates/confirmation.html` into **Confirm signup**,
   `magic_link.html` into **Magic Link** and `recovery.html` into **Reset Password**; subject "Your Vegas code" for
   each. They show `{{ .Token }}` and no link.
3. **Email provider** (**Sign In / Providers** → Email): **Confirm email: on**; **Email OTP length 8**; **Email OTP
   expiration 300**; **Minimum password length 10** (also closes SEC-13).
4. **Rate limits** (**Rate Limits**): emails **20 an hour**; sign-ups and sign-ins 30 per 5 minutes per IP (default);
   token verifications 15 per 5 minutes per IP; token refreshes 150 per 5 minutes per IP (default). The
   60 s between emails to one address is Supabase's default "minimum interval".
5. **Cloudflare (free account, no card):** Turnstile → Add widget → hostname `vegas-web-pi.vercel.app`, mode
   **Managed**. In Vercel → Settings → Environment Variables (Production): `VITE_TURNSTILE_SITE_KEY` = the site key
   (public) and `VITE_CONTACT_EMAIL` = the Vegas Gmail address. Keep the secret key for step 8.
6. **Render** (Auto Sync is off, so in the dashboard): `BANDWIDTH_PERIOD_START_DAY=1`. Optional: `MAX_OPEN_TABLES`
   (default 20).
7. **Merge the P5 PR** (the migration applies) and let Vercel and Render deploy. Then, at once, enter this billing
   period's bandwidth so far (§7) and run the read-only check in `deploy-checklist.md` §2.1.
8. **CAPTCHA:** Supabase → **Attack Protection** → Enable CAPTCHA protection → Turnstile → the secret key → Save.
   Check: sign in on the live site still works.
9. **Last: Allow new users to sign up: on** (**Sign In / Providers** → User Signups). Check: create an account with
   an address of your own; the code arrives from the Vegas Gmail.

## 7. Owner: SQL for P5 (Supabase SQL editor)

**Done 2026-12-17** (0.078 GB for the period from 2026-12-01). Don't run it again for the same period: it adds.

**Right after the first deploy (step 7): this period's bandwidth so far.** The counter only sees bytes from when it
starts, so add what Render already counted. Read **Outbound bandwidth** on Render → **Billing** for the current period
(it starts on the 1st) and put it in GB:

```sql
insert into vegas.bandwidth_usage (period_start, bytes)
values (date_trunc('month', now() at time zone 'utc')::date, round(<GB from Render> * 1e9)::bigint)
on conflict (period_start) do update set bytes = vegas.bandwidth_usage.bytes + excluded.bytes;
select period_start, bytes / 1e9 as gb from vegas.bandwidth_usage order by period_start desc limit 1;
```

The server reads the total at its next flush (within a minute); `/api/health` then shows it.

**Stop someone hosting, let them host again, raise their limit** (the account id is the user's UID in
Authentication → Users):

```sql
insert into vegas.hosts (account_id, note, revoked_at) values ('<User UID>', '<why>', now())
  on conflict (account_id) do update set revoked_at = now();
update vegas.hosts set revoked_at = null where account_id = '<User UID>';
update vegas.hosts set max_open_tables = 4 where account_id = '<User UID>';
```

Their open tables keep running; the change applies to the next table they create.

**Monthly: sign-ups that never entered their code** (no Vegas data; the privacy notice says they go within a month):

```sql
delete from auth.users where email_confirmed_at is null and created_at < now() - interval '7 days';
```

## 8. Testing locally

- **Unit and server tests:** `pnpm check` (the Postgres tests need `TEST_DATABASE_URL`).
- **Browser tests (CI):** `pnpm e2e` runs `e2e/signup.spec.ts` against the fake Supabase Auth, which answers the code
  endpoints as GoTrue v2.199.0 does.
- **The real journey (by hand, before merging):** the local Supabase stack, never production:
  1. `supabase start -x realtime,storage-api,imgproxy,edge-runtime,logflare,vector,supavisor,postgrest,studio,postgres-meta`
     in a folder whose `supabase/config.toml` has `[auth.captcha]` on with Cloudflare's always-pass test secret
     (`1x0000000000000000000000000000000AA`), email confirmations on, OTP length 8 and expiry 300, the three
     templates, and `supabase/.temp/gotrue-version` set to production's version (`v2.199.0`, from
     `<project URL>/auth/v1/health`);
  2. `LOCAL_SUPABASE_PUBLISHABLE_KEY=<from supabase status> pnpm --filter @vegas/web exec playwright test -c playwright.local-supabase.config.ts`.
  Mailpit (http://127.0.0.1:54324) is the inbox. The local Auth doesn't enforce the per-IP limit on code checks (it
  needs the client-IP header Supabase's hosted service sets): "Too many tries" is checked by A8's label check and the
  error mapping, not by a live limit.
