// P5 · the whole sign-up journey against the REAL local Supabase stack: GoTrue (production's version), Mailpit as the
// inbox, Turnstile with Cloudflare's test keys. Run by hand (playwright.local-supabase.config.ts); never production.
// Covers the owner's list (2026-12-12): wrong code, expired code, the resend limit, an already registered email, a
// sign-up abandoned before its password, passwords that differ, forgot password, sign-in after sign-up, the invite-link
// return path with guest linking, and two tabs.
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { LOCAL_SUPABASE, MAILPIT } from "../playwright.local-supabase.config";

const DB_CONTAINER = process.env.LOCAL_SUPABASE_DB_CONTAINER ?? "supabase_db_vegas-p5-local";
const fresh = () => `p5-${randomUUID().slice(0, 8)}@example.test`;
/** SQL on the local stack's database only (the container name says so). */
function sql(query: string): string {
  if (!DB_CONTAINER.startsWith("supabase_db_")) throw new Error("local stack only");
  return execFileSync("docker", ["exec", "-i", DB_CONTAINER, "psql", "-U", "postgres", "-d", "postgres", "-tAc", query]).toString().trim();
}

/** The newest code Mailpit holds for this address, and which template sent it (the subject is "Your Vegas code"). */
async function inbox(email: string, after = 0): Promise<{ code: string; count: number }> {
  let found = { code: "", count: 0 };
  await expect
    .poll(async () => {
      const r = (await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`)).json()) as { messages?: { ID: string; Created: string }[] };
      const msgs = (r.messages ?? []).sort((a, b) => b.Created.localeCompare(a.Created));
      if (msgs.length <= after) return "";
      const m = (await (await fetch(`${MAILPIT}/api/v1/message/${msgs[0]!.ID}`)).json()) as { Text?: string; HTML?: string };
      const code = /\b(\d{6})\b/.exec(m.Text || m.HTML || "")?.[1] ?? "";
      found = { code, count: msgs.length };
      return code;
    }, { timeout: 20_000 })
    .toMatch(/^\d{6}$/);
  return found;
}

async function openCreate(page: Page, email: string) {
  await page.getByRole("button", { name: "Sign in", exact: true }).first().click();
  await page.getByRole("dialog", { name: "Sign in" }).getByRole("button", { name: "Create an account" }).click();
  const d = page.getByRole("dialog", { name: "Create an account" });
  await d.getByLabel("Email").fill(email);
  await d.getByRole("button", { name: "Send code" }).click();
  const code = page.getByRole("dialog", { name: "Enter the code" });
  await expect(code).toBeVisible();
  return code;
}
async function enter(code: ReturnType<Page["getByRole"]>, value: string) {
  await code.getByLabel("Code").fill(value);
  await code.getByRole("button", { name: "Continue" }).click();
}
async function choose(page: Page, title: string, password: string, button: string) {
  const pw = page.getByRole("dialog", { name: title });
  const fields = pw.locator('input[type="password"]');
  await fields.nth(0).fill(password);
  await fields.nth(1).fill(password);
  await pw.getByRole("button", { name: button }).click();
  await expect(pw).toBeHidden();
}
async function signIn(page: Page, email: string, password: string) {
  await page.getByRole("button", { name: "Sign in", exact: true }).first().click();
  const d = page.getByRole("dialog", { name: "Sign in" });
  await d.getByLabel("Email").fill(email);
  await d.getByLabel("Password").fill(password);
  await d.getByRole("button", { name: "Sign in" }).click();
  return d;
}
async function fresher(browser: Browser, viewport = { width: 1440, height: 900 }) {
  const ctx = await browser.newContext({ viewport });
  return { ctx, page: await ctx.newPage() };
}

test("sign up: a wrong code, the right one, passwords that differ, the welcome, then sign in elsewhere", async ({ browser }) => {
  const { ctx, page } = await fresher(browser);
  await page.goto("/");
  const email = fresh();
  const code = await openCreate(page, email);
  const { code: right } = await inbox(email);
  await enter(code, right === "000000" ? "111111" : "000000");
  await expect(code.getByText("That code isn't right. Check the email and try again.")).toBeVisible();
  await enter(code, right);
  const pw = page.getByRole("dialog", { name: "Create a password" });
  const fields = pw.locator('input[type="password"]');
  await fields.nth(0).fill("first-password-2026");
  await fields.nth(1).fill("first-password-2025");
  await expect(pw.getByText("The passwords don't match.")).toBeVisible();
  await fields.nth(1).fill("first-password-2026");
  await pw.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("Account created. Welcome to Vegas.")).toBeVisible();
  // Supabase: confirmed, a password, and the mark cleared.
  expect(sql(`select email_confirmed_at is not null, encrypted_password <> '', raw_user_meta_data->>'password_set' from auth.users where email = '${email}'`)).toBe("t|t|true");

  const other = await fresher(browser, { width: 390, height: 844 });
  await other.page.goto("/");
  await expect(await signIn(other.page, email, "first-password-2026")).toBeHidden();
  await expect(other.page.getByRole("button", { name: "Account" })).toBeVisible();
  await other.ctx.close();
  await ctx.close();
});

test("an expired code says so; the resend waits for Supabase's 60 s and says how long", async ({ browser }) => {
  const { ctx, page } = await fresher(browser);
  await page.clock.install();
  await page.goto("/");
  const email = fresh();
  const code = await openCreate(page, email);
  const { code: first } = await inbox(email);
  // Ten minutes pass: for Supabase (the code's send time) and for the browser.
  sql(`update auth.users set confirmation_sent_at = now() - interval '11 minutes' where email = '${email}'`);
  await page.clock.fastForward("11:00");
  await enter(code, first);
  await expect(code.getByText("That code has expired. Send a new one.")).toBeVisible();
  // The browser's 60 s are up, Supabase's aren't (it counts from its own clock): it refuses and says how long.
  sql(`update auth.users set confirmation_sent_at = now() where email = '${email}'`);
  await code.getByRole("button", { name: "Send a new code" }).click();
  await expect(code.getByRole("button", { name: /^Send a new code in 0:[0-5]\d$/ })).toBeDisabled();
  await ctx.close();
});

test("an already registered email: the same screens, then reset wording, and its other devices are signed out", async ({ browser }) => {
  const email = fresh();
  // An account from before P5: confirmed, with a password, no sign-up mark.
  const a = await fresher(browser);
  await a.page.goto("/");
  const first = await openCreate(a.page, email);
  await enter(first, (await inbox(email)).code);
  await choose(a.page, "Create a password", "existing-pass-2026", "Create account");
  sql(`update auth.users set raw_user_meta_data = raw_user_meta_data - 'password_set' where email = '${email}'`);

  const b = await fresher(browser);
  await b.page.goto("/");
  await b.page.clock.install();
  const code = await openCreate(b.page, email);
  await expect(code).toContainText(`We sent a 6-digit code to ${email}. It works for 10 minutes.`); // as for a new address
  await enter(code, (await inbox(email, 1)).code);
  const pw = b.page.getByRole("dialog", { name: "Set a new password" });
  await expect(pw).toContainText("Saving signs out your other devices.");
  const sessionsBefore = Number(sql(`select count(*) from auth.sessions s join auth.users u on u.id = s.user_id where u.email = '${email}'`));
  expect(sessionsBefore).toBe(2);
  await choose(b.page, "Set a new password", "replaced-pass-2026", "Save password");
  await b.page.getByRole("dialog", { name: "Password changed" }).getByRole("button", { name: "Done" }).click();
  expect(Number(sql(`select count(*) from auth.sessions s join auth.users u on u.id = s.user_id where u.email = '${email}'`))).toBe(1);
  await a.ctx.close();
  await b.ctx.close();
});

test("a sign-up abandoned before its password finishes later, from the menu or by signing up again", async ({ browser }) => {
  const email = fresh();
  const a = await fresher(browser);
  await a.page.goto("/");
  const code = await openCreate(a.page, email);
  await enter(code, (await inbox(email)).code);
  await a.page.getByRole("dialog", { name: "Create a password" }).getByRole("button", { name: "Cancel" }).click();
  // Signed in without a password: password sign-in can't work yet.
  const b = await fresher(browser);
  await b.page.goto("/");
  const d = await signIn(b.page, email, "anything-at-all");
  await expect(d.getByText("That email and password don't match. Try again.")).toBeVisible();
  await d.getByRole("button", { name: "Cancel" }).click();
  // Another device: Create an account again, the code, and the first password (not reset wording).
  const again = await openCreate(b.page, email);
  await enter(again, (await inbox(email, 1)).code);
  await expect(b.page.getByRole("dialog", { name: "Create a password" })).toBeVisible();
  await b.page.getByRole("dialog", { name: "Create a password" }).getByRole("button", { name: "Cancel" }).click();
  // The first device: the account menu offers "Set a password" (A11).
  await a.page.reload();
  await a.page.getByRole("button", { name: "Account" }).click();
  await a.page.getByRole("menuitem", { name: "Set a password" }).click();
  await choose(a.page, "Set a password", "finished-later-2026", "Save password");
  await b.page.reload();
  const c = await fresher(browser);
  await c.page.goto("/");
  await expect(await signIn(c.page, email, "finished-later-2026")).toBeHidden();
  await Promise.all([a.ctx.close(), b.ctx.close(), c.ctx.close()]);
});

test("forgot password: an unknown address looks the same; a real one resets and signs in", async ({ browser }) => {
  const email = fresh();
  const a = await fresher(browser);
  await a.page.goto("/");
  await enter(await openCreate(a.page, email), (await inbox(email)).code);
  await choose(a.page, "Create a password", "before-reset-2026", "Create account");

  const b = await fresher(browser);
  await b.page.goto("/");
  for (const address of [`nobody-${randomUUID().slice(0, 6)}@example.test`, email]) {
    await b.page.getByRole("button", { name: "Sign in", exact: true }).click();
    await b.page.getByRole("dialog", { name: "Sign in" }).getByRole("button", { name: "Forgot password?" }).click();
    const r = b.page.getByRole("dialog", { name: "Reset your password" });
    await r.getByLabel("Email").fill(address);
    await r.getByRole("button", { name: "Send code" }).click();
    const code = b.page.getByRole("dialog", { name: "Enter the code" });
    await expect(code).toContainText(`If an account uses this address, we sent a 6-digit code to ${address}.`);
    if (address !== email) {
      await code.getByRole("button", { name: "Cancel" }).click();
      expect(sql(`select count(*) from auth.users where email = '${address}'`)).toBe("0"); // nobody was created
      continue;
    }
    await enter(code, (await inbox(email, 1)).code);
    await choose(b.page, "Set a new password", "after-reset-2026", "Save password");
    await b.page.getByRole("dialog", { name: "Password changed" }).getByRole("button", { name: "Done" }).click();
  }
  const c = await fresher(browser);
  await c.page.goto("/");
  await expect(await signIn(c.page, email, "after-reset-2026")).toBeHidden();
  await Promise.all([a.ctx.close(), b.ctx.close(), c.ctx.close()]);
});

test("an invite link: a guest signs up from the table, keeps the session (A4) and stays at the table", async ({ browser }) => {
  const hostEmail = fresh();
  const host = await fresher(browser);
  await host.page.goto("/new");
  await host.page.getByLabel("Your name").fill("Maya");
  await host.page.getByRole("button", { name: "Sign in to host" }).click();
  await host.page.getByRole("dialog", { name: "Sign in" }).getByRole("button", { name: "Create an account" }).click();
  const d = host.page.getByRole("dialog", { name: "Create an account" });
  await d.getByLabel("Email").fill(hostEmail);
  await d.getByRole("button", { name: "Send code" }).click();
  await enter(host.page.getByRole("dialog", { name: "Enter the code" }), (await inbox(hostEmail)).code);
  await choose(host.page, "Create a password", "host-password-2026", "Create account");
  // Back on the form, signed in: create the table.
  await host.page.getByRole("button", { name: "Create table", exact: true }).click();
  await expect(host.page).toHaveURL(/\/t\/tbl_/);
  const invite = await host.page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("vegas.invite."));
    return key ? localStorage.getItem(key) : null;
  });
  expect(invite).toBeTruthy();

  const guestEmail = fresh();
  const guest = await fresher(browser);
  await guest.page.goto(invite!);
  await expect(guest.page).toHaveURL(/\/t\/tbl_/);
  const tableUrl = guest.page.url();
  await guest.page.getByRole("button", { name: "Sign in", exact: true }).last().click();
  await guest.page.getByRole("dialog", { name: "Sign in" }).getByRole("button", { name: "Create an account" }).click();
  const gd = guest.page.getByRole("dialog", { name: "Create an account" });
  await gd.getByLabel("Email").fill(guestEmail);
  await gd.getByRole("button", { name: "Send code" }).click();
  await enter(guest.page.getByRole("dialog", { name: "Enter the code" }), (await inbox(guestEmail)).code);
  await choose(guest.page, "Create a password", "guest-password-2026", "Create account");
  // Still at the table: the welcome, then A4 Keep this session, then A5.
  expect(guest.page.url()).toBe(tableUrl);
  await expect(guest.page.getByText("Account created. Welcome to Vegas.")).toBeVisible();
  const keep = guest.page.getByRole("alertdialog", { name: "Keep this session on your account?" });
  await expect(keep).toContainText(`move to ${guestEmail}`);
  await keep.getByRole("button", { name: "Keep it" }).click();
  await expect(guest.page.getByText("Saved to your account")).toBeVisible();
  await Promise.all([host.ctx.close(), guest.ctx.close()]);
});

test("two tabs: signing up in one signs the other in too", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const [one, two] = [await ctx.newPage(), await ctx.newPage()];
  await one.goto("/");
  await two.goto("/");
  const email = fresh();
  await enter(await openCreate(one, email), (await inbox(email)).code);
  await choose(one, "Create a password", "two-tabs-2026", "Create account");
  await expect(two.getByRole("button", { name: "Account" })).toBeVisible();
  await ctx.close();
});

test.afterAll(() => {
  // Leave the local stack as found: remove this run's users (local only).
  sql(`delete from auth.users where email like 'p5-%@example.test' or email like 'nobody-%@example.test'`);
  void LOCAL_SUPABASE;
});
