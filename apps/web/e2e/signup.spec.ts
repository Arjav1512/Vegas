// P5 · open sign-up end to end (A7-A11, frames approved 2026-12-12), against the fake Supabase Auth, which answers the
// code endpoints as GoTrue v2.199.0 does (apps/server/test/auth-support.ts). The code a person reads in their inbox is
// read here from the fake's test endpoint. The same journey against the real local Supabase stack (Mailpit, captcha)
// is apps/web/e2e/signup.local.ts (playwright.local-supabase.config.ts), run by hand before merging.
import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { ACCOUNTS_WEB_PORT, FAKE_SUPABASE_PORT } from "../playwright.config";
import { closePlayers, newPlayer } from "./helpers";

const BASE = `http://localhost:${ACCOUNTS_WEB_PORT}`;
const FAKE = `http://127.0.0.1:${FAKE_SUPABASE_PORT}`;
test.afterEach(closePlayers);

/** A fresh address per test: tests run in parallel against one fake Auth. */
const fresh = () => `p5-${randomUUID().slice(0, 8)}@signup.example.com`;

async function codeFor(email: string): Promise<string> {
  let code = "";
  await expect
    .poll(async () => {
      const r = await fetch(`${FAKE}/__test/code?email=${encodeURIComponent(email)}`);
      code = r.ok ? ((await r.json()) as { code: string }).code : "";
      return code;
    })
    .toMatch(/^\d{6}$/);
  return code;
}

/** A7 from A1: open Sign in from the header, then Create an account, send a code to `email`. */
async function startSignUp(page: Page, email: string) {
  await page.getByRole("button", { name: "Sign in", exact: true }).first().click();
  await page.getByRole("dialog", { name: "Sign in" }).getByRole("button", { name: "Create an account" }).click();
  const dialog = page.getByRole("dialog", { name: "Create an account" });
  await dialog.getByLabel("Email").fill(email);
  await dialog.getByRole("button", { name: "Send code" }).click();
  return page.getByRole("dialog", { name: "Enter the code" });
}

test("sign up: email, a wrong code, the right one, passwords that differ, then signed in with the welcome toast", async ({ browser }) => {
  const maya = await newPlayer(browser, "Maya", undefined, { baseURL: BASE });
  const { page } = maya;
  await page.goto("/");
  const email = fresh();
  const code = await startSignUp(page, email);
  await expect(code).toContainText(`We sent a 6-digit code to ${email}. It works for 10 minutes.`);
  // The resend waits 60 s.
  await expect(code.getByRole("button", { name: /^Send a new code in 0:[0-5]\d$/ })).toBeDisabled();
  const right = await codeFor(email);
  const wrong = right === "111111" ? "222222" : "111111";
  await code.getByLabel("Code").fill(wrong);
  await code.getByRole("button", { name: "Continue" }).click();
  await expect(code.getByText("That code isn't right. Check the email and try again.")).toBeVisible();
  await code.getByLabel("Code").fill(right);
  await code.getByRole("button", { name: "Continue" }).click();

  const pw = page.getByRole("dialog", { name: "Create a password" });
  await expect(pw).toContainText(`Your email is confirmed. Choose a password for ${email}.`);
  await pw.getByLabel("Password", { exact: true }).fill("first-password-2026");
  await pw.getByLabel("Confirm password").fill("first-password-2025");
  await expect(pw.getByText("The passwords don't match.")).toBeVisible();
  await expect(pw.getByRole("button", { name: "Create account" })).toBeDisabled();
  await pw.getByLabel("Confirm password").fill("first-password-2026");
  await pw.getByRole("button", { name: "Create account" }).click();
  await expect(pw).toBeHidden();
  await expect(page.getByText("Account created. Welcome to Vegas.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Account" })).toBeVisible();

  // Signing in afterwards with that password, on another device.
  const other = await newPlayer(browser, "Maya", { width: 390, height: 844 }, { baseURL: BASE });
  await other.page.goto("/");
  await other.page.getByRole("button", { name: "Sign in", exact: true }).click();
  const signin = other.page.getByRole("dialog", { name: "Sign in" });
  await signin.getByLabel("Email").fill(email);
  await signin.getByLabel("Password").fill("first-password-2026");
  await signin.getByRole("button", { name: "Sign in" }).click();
  await expect(signin).toBeHidden();
  await expect(other.page.getByRole("button", { name: "Account" })).toBeVisible();
});

test("forgot password: a code, a new password, other devices signed out, then that password signs in", async ({ browser }) => {
  // An account with a password first (through sign-up).
  const a = await newPlayer(browser, "Ana", undefined, { baseURL: BASE });
  await a.page.goto("/");
  const email = fresh();
  const code = await startSignUp(a.page, email);
  await code.getByLabel("Code").fill(await codeFor(email));
  await code.getByRole("button", { name: "Continue" }).click();
  const pw = a.page.getByRole("dialog", { name: "Create a password" });
  await pw.getByLabel("Password", { exact: true }).fill("old-password-2026");
  await pw.getByLabel("Confirm password").fill("old-password-2026");
  await pw.getByRole("button", { name: "Create account" }).click();
  await expect(a.page.getByRole("button", { name: "Account" })).toBeVisible();

  // Another browser has forgotten it.
  const b = await newPlayer(browser, "Ana", undefined, { baseURL: BASE });
  await b.page.goto("/");
  await b.page.getByRole("button", { name: "Sign in", exact: true }).click();
  await b.page.getByRole("dialog", { name: "Sign in" }).getByRole("button", { name: "Forgot password?" }).click();
  const reset = b.page.getByRole("dialog", { name: "Reset your password" });
  await expect(reset).toContainText("If an account uses this address, we'll email it a 6-digit code.");
  await reset.getByLabel("Email").fill(email);
  await reset.getByRole("button", { name: "Send code" }).click();
  const resetCode = b.page.getByRole("dialog", { name: "Enter the code" });
  await expect(resetCode).toContainText(`If an account uses this address, we sent a 6-digit code to ${email}.`);
  await resetCode.getByLabel("Code").fill(await codeFor(email));
  await resetCode.getByRole("button", { name: "Continue" }).click();
  const set = b.page.getByRole("dialog", { name: "Set a new password" });
  await set.getByLabel("New password", { exact: true }).fill("new-password-2026");
  await set.getByLabel("Confirm new password").fill("new-password-2026");
  await set.getByRole("button", { name: "Save password" }).click();
  const done = b.page.getByRole("dialog", { name: "Password changed" });
  await expect(done).toContainText("Your other devices are signed out.");
  await done.getByRole("button", { name: "Done" }).click();
  await expect(b.page.getByRole("button", { name: "Account" })).toBeVisible();

  // The old password no longer works; the new one does.
  const c = await newPlayer(browser, "Ana", undefined, { baseURL: BASE });
  await c.page.goto("/");
  await c.page.getByRole("button", { name: "Sign in", exact: true }).click();
  const signin = c.page.getByRole("dialog", { name: "Sign in" });
  await signin.getByLabel("Email").fill(email);
  await signin.getByLabel("Password").fill("old-password-2026");
  await signin.getByRole("button", { name: "Sign in" }).click();
  await expect(signin.getByText("That email and password don't match. Try again.")).toBeVisible();
  await signin.getByLabel("Password").fill("new-password-2026");
  await signin.getByRole("button", { name: "Sign in" }).click();
  await expect(signin).toBeHidden();
});

test("an unknown address gets the same reset screens as a real one (no enumeration)", async ({ page }) => {
  await page.goto(`${BASE}/`);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByRole("dialog", { name: "Sign in" }).getByRole("button", { name: "Forgot password?" }).click();
  const reset = page.getByRole("dialog", { name: "Reset your password" });
  await reset.getByLabel("Email").fill(`nobody-${randomUUID().slice(0, 6)}@signup.example.com`);
  await reset.getByRole("button", { name: "Send code" }).click();
  await expect(page.getByRole("dialog", { name: "Enter the code" })).toContainText("If an account uses this address, we sent a 6-digit code to");
});

test("an existing account through Create an account gets reset wording", async ({ page }) => {
  await page.goto(`${BASE}/`);
  // maya@example.com has a password in the fake (an account from before P5).
  const code = await startSignUp(page, "maya@example.com");
  await code.getByLabel("Code").fill(await codeFor("maya@example.com"));
  await code.getByRole("button", { name: "Continue" }).click();
  const pw = page.getByRole("dialog", { name: "Set a new password" });
  await expect(pw).toContainText("Your email is confirmed. Choose a new password for maya@example.com.");
  await expect(pw).toContainText("Saving signs out your other devices.");
  await pw.getByRole("button", { name: "Cancel" }).click();
});

test("a reload while the code is open (iPhone Mail) reopens the code step; Use a different email goes back", async ({ page }) => {
  await page.goto(`${BASE}/`);
  const email = fresh();
  await expect(await startSignUp(page, email)).toBeVisible();
  await page.reload();
  const code = page.getByRole("dialog", { name: "Enter the code" });
  await expect(code).toContainText(email);
  await code.getByRole("button", { name: "Use a different email" }).click();
  await expect(page.getByRole("dialog", { name: "Create an account" }).getByLabel("Email")).toHaveValue(email);
});

test("the landing footer links the Privacy notice and Terms; both pages load directly", async ({ page }) => {
  await page.goto(`${BASE}/`);
  await page.getByRole("navigation", { name: "Legal" }).getByRole("button", { name: "Privacy notice" }).click();
  await expect(page).toHaveURL(/\/privacy$/);
  await expect(page.getByRole("heading", { name: "Privacy notice" })).toBeVisible();
  await page.goto(`${BASE}/terms`);
  await expect(page.getByRole("heading", { name: "Terms" })).toBeVisible();
  await expect(page.getByText("These terms are governed by the laws of India.")).toBeVisible();
});
