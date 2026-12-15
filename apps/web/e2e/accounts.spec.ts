// Accounts end to end (P3; A1-A5 in docs/design-system/screens/): against a fake Supabase Auth and a game server that
// checks its tokens (playwright.config.ts). Signing in to host, a wrong password, the signed-in header, a guest
// moving their session to an account, the account's seat on another device, and signing out.
import { expect, test, type Page } from "@playwright/test";
import { ACCOUNTS_WEB_PORT, FAKE_SUPABASE_PORT } from "../playwright.config";
import { actionPanel, actor, closePlayers, handNumber, newPlayer, requestSeat, startGame } from "./helpers";

const BASE = `http://localhost:${ACCOUNTS_WEB_PORT}`;
test.afterEach(closePlayers);

async function signIn(page: Page, email: string, password: string) {
  const dialog = page.getByRole("dialog", { name: "Sign in" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Email").fill(email);
  await dialog.getByLabel("Password").fill(password);
  await dialog.getByRole("button", { name: "Sign in" }).click();
  await expect(dialog).toBeHidden();
}

test("signing in to host, a wrong password, the signed-in header, and signing out", async ({ browser }) => {
  const maya = await newPlayer(browser, "Maya", undefined, { baseURL: BASE });
  const { page } = maya;
  await page.goto("/new");
  // A3: signed out, the form is usable and the action asks to sign in.
  await page.getByLabel("Table name").fill("Friday Night");
  await page.getByLabel("Your name").fill("Maya");
  await expect(page.getByText("Only signed-in players host. Your friends join from your link, no account needed.")).toBeVisible();
  await page.getByRole("button", { name: "Sign in to host" }).click();

  // A1: a wrong password keeps the dialog open, says so, and puts focus in the password with it selected.
  const dialog = page.getByRole("dialog", { name: "Sign in" });
  await dialog.getByLabel("Email").fill("maya@example.com");
  await dialog.getByLabel("Password").fill("wrong-password");
  await dialog.getByRole("button", { name: "Sign in" }).click();
  await expect(dialog.getByText("That email and password don't match. Try again.")).toBeVisible();
  const password = dialog.getByLabel("Password");
  await expect(password).toBeFocused();
  expect(await password.evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd])).toEqual([0, "wrong-password".length]);
  await password.fill("maya-test-password");
  await dialog.getByRole("button", { name: "Sign in" }).click();
  await expect(dialog).toBeHidden();

  // Signed in: the form is untouched, the action is Create table, the note says who hosts; the header has the account.
  await expect(page.getByLabel("Table name")).toHaveValue("Friday Night");
  await expect(page.getByText("Hosting as maya@example.com.")).toBeVisible();
  await page.getByRole("button", { name: "Account" }).click();
  const menu = page.getByRole("menu", { name: "Account" });
  await expect(menu.getByText("maya@example.com")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Create table", exact: true }).click();
  await expect(page).toHaveURL(/\/t\/tbl_/);

  // Signing out from an entry page brings "Sign in" back.
  await page.goto("/");
  await page.getByRole("button", { name: "Account" }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
});

test("a guest moves the session to an account, which then gets the seat back on another device", async ({ browser }) => {
  const maya = await newPlayer(browser, "Maya", undefined, { baseURL: BASE });
  // This server has no WebSocket compression, as behind Render's edge: big card-free messages come compressed by the
  // server itself (D7) as binary frames, which the browser unpacks.
  let binaryFrames = 0;
  maya.page.on("websocket", (ws) => ws.on("framereceived", (f) => (binaryFrames += typeof f.payload === "string" ? 0 : 1)));
  await maya.page.goto("/new");
  await maya.page.getByLabel("Your name").fill("Maya");
  await maya.page.getByRole("button", { name: "Sign in to host" }).click();
  await signIn(maya.page, "maya@example.com", "maya-test-password");
  await maya.page.getByRole("button", { name: "Create table", exact: true }).click();
  await expect(maya.page).toHaveURL(/\/t\/tbl_/);
  await expect(maya.page.getByTestId("table")).toBeVisible();
  await expect.poll(() => binaryFrames).toBeGreaterThan(0);
  const tableUrl = maya.page.url();
  const invite = await maya.page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("vegas.invite."));
    return key ? localStorage.getItem(key) : null;
  });
  expect(invite).toBeTruthy();

  // Ben follows the invite as a guest and watches: the console's guest line offers Sign in.
  const ben = await newPlayer(browser, "Ben", undefined, { baseURL: BASE });
  await ben.page.goto(invite!);
  await expect(ben.page).toHaveURL(/\/t\/tbl_/);
  await expect(ben.page.getByText("to keep your history")).toBeVisible();
  await ben.page.getByRole("button", { name: "Sign in", exact: true }).last().click();
  await signIn(ben.page, "ben@example.com", "ben-test-password");

  // A4, then A5: confirm, and the toast says it's saved; the guest line is gone.
  const keep = ben.page.getByRole("alertdialog", { name: "Keep this session on your account?" });
  await expect(keep).toContainText("move to ben@example.com");
  await keep.getByRole("button", { name: "Keep it" }).click();
  await expect(ben.page.getByText("Saved to your account")).toBeVisible();
  await expect(ben.page.getByText("to keep your history")).toBeHidden();

  // Another device: a fresh browser signs in on the landing page and opens the table link, with no seat token.
  const benPhone = await newPlayer(browser, "Ben", { width: 390, height: 844 }, { baseURL: BASE });
  await benPhone.page.goto("/");
  await benPhone.page.getByRole("button", { name: "Sign in", exact: true }).click();
  await signIn(benPhone.page, "ben@example.com", "ben-test-password");
  await benPhone.page.goto(tableUrl);
  await expect(benPhone.page.getByTestId("table")).toBeVisible();
  await expect(benPhone.page.getByText("This table link doesn't work")).toHaveCount(0);
});

test("the lifetime ledger: a session's result and settle-up, a partial payment and a reversal from /ledger (P4)", async ({ browser }) => {
  // Maya hosts and Ben joins, both signed in, so the session goes into both lifetime ledgers. With accounts of this
  // run's own, so no other run's sessions are in them.
  const run = `${Date.now().toString(36)}${test.info().workerIndex}${test.info().repeatEachIndex}`;
  const MAYA = `maya-${run}@walk.example.com`;
  const BEN = `ben-${run}@walk.example.com`;
  const maya = await newPlayer(browser, "Maya", undefined, { baseURL: BASE });
  await maya.page.goto("/new");
  await maya.page.getByLabel("Table name").fill("Ledger night");
  await maya.page.getByLabel("Your name").fill("Maya");
  await maya.page.getByRole("button", { name: "Sign in to host" }).click();
  await signIn(maya.page, MAYA, "walk-test-password");
  await maya.page.getByRole("button", { name: "Create table", exact: true }).click();
  await expect(maya.page).toHaveURL(/\/t\/tbl_/);
  await requestSeat(maya, 1);
  await expect(maya.page.getByTestId("hero")).toBeVisible();
  const invite = await maya.page.evaluate(() => localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith("vegas.invite."))!));
  const ben = await newPlayer(browser, "Ben", undefined, { baseURL: BASE });
  await ben.page.goto("/");
  await ben.page.getByRole("button", { name: "Sign in", exact: true }).click();
  await signIn(ben.page, BEN, "walk-test-password");
  await ben.page.goto(invite!);
  await expect(ben.page).toHaveURL(/\/t\/tbl_/);
  await requestSeat(ben, 2);
  await maya.page.getByRole("alertdialog", { name: "Seat request from Ben" }).getByRole("button", { name: "Approve" }).click();
  await expect(ben.page.getByTestId("hero")).toBeVisible();

  // Hand 1: the first to act folds. Hand 2: Maya ends the session during it.
  await startGame(maya);
  await actionPanel(await actor([maya, ben])).getByRole("button", { name: /^Fold/ }).click();
  await expect.poll(() => handNumber(maya), { timeout: 20_000 }).toBe(2);
  await maya.page.getByRole("button", { name: "Menu" }).click();
  await maya.page.getByRole("menuitem", { name: "End session" }).click();
  await maya.page.getByRole("alertdialog").getByRole("button", { name: "End session" }).click();
  // As in ledger.spec.ts: the small blind min-raises and the big blind folds, so the two hands don't cancel out.
  const second = await actor([maya, ben]);
  await second.page.keyboard.press("r");
  await second.page.keyboard.press("Enter");
  await expect(actionPanel(second)).toBeHidden();
  await actionPanel(await actor([maya, ben])).getByRole("button", { name: /^Fold/ }).click();
  await expect(maya.page.getByRole("heading", { name: "Ledger night is over" })).toBeVisible({ timeout: 20_000 });
  const settle = maya.page.getByRole("list", { name: "Settle up" });
  await expect(settle.getByRole("listitem")).toHaveCount(1);
  const row = (await settle.getByRole("listitem").innerText()).replace(/\s+/g, " ");
  const amount = Number(/(\d+)/.exec(row.replace(/^.*?(pay|pays) \S+ /, ""))![1]);
  const mayaPays = row.startsWith("You pay");

  // Maya opens her ledger from the account menu (A2).
  await maya.page.goto("/");
  await maya.page.getByRole("button", { name: "Account" }).click();
  await maya.page.getByRole("menuitem", { name: "Your ledger" }).click();
  await expect(maya.page).toHaveURL(/\/ledger$/);
  await expect(maya.page.getByRole("heading", { name: "Lifetime ledger" })).toBeVisible();
  const sessions = maya.page.getByRole("table", { name: "Your sessions" });
  await expect(sessions.getByRole("row")).toHaveCount(2);
  await expect(sessions.getByRole("link", { name: "Ledger night" })).toBeVisible(); // ended minutes ago: inside the window
  await expect(maya.page.getByText(mayaPays ? `You pay Ben` : `Ben pays you`)).toBeVisible();

  // A partial payment (L3), then its reversal (L4, L5): both entries stay.
  const part = Math.max(1, Math.floor(amount / 2));
  await maya.page.getByRole("button", { name: /^Record payment/ }).click();
  const record = maya.page.getByRole("dialog", { name: "Record a payment" });
  await record.getByLabel("Chips paid").fill(String(part));
  await record.getByRole("button", { name: "Record" }).click();
  await expect(record).toBeHidden();
  await expect(maya.page.getByRole("status")).toContainText(`Recorded ${part} chips.`);
  await maya.page.getByRole("button", { name: /^Payments: / }).click();
  const history = maya.page.getByRole("dialog", { name: /· Ledger night, .* · \d+ chips$/ });
  await expect(history).toContainText("You recorded a payment");
  await history.getByRole("button", { name: /^Reverse the payment of/ }).click();
  await maya.page.getByRole("alertdialog", { name: "Reverse this payment?" }).getByRole("button", { name: "Reverse payment" }).click();
  await expect(history).toContainText(`You reversed the payment of ${part}`);
  await history.getByRole("button", { name: "Close" }).last().click(); // the footer button (the header X is also "Close")
  await expect(maya.page.getByText("Outstanding · 1")).toBeVisible();

  // Ben sees the same settlement, with both entries, in his own ledger on another device.
  const benPhone = await newPlayer(browser, "Ben", { width: 390, height: 844 }, { baseURL: BASE });
  await benPhone.page.goto("/");
  await benPhone.page.getByRole("button", { name: "Sign in", exact: true }).click();
  await signIn(benPhone.page, BEN, "walk-test-password");
  await benPhone.page.goto("/ledger");
  await benPhone.page.getByRole("tab", { name: "Settle up" }).click();
  await benPhone.page.getByRole("button", { name: /^Payments: / }).click();
  await expect(benPhone.page.getByRole("dialog")).toContainText("Maya reversed the payment of");
});

test("changing the password from the account menu (A6), on desktop and on a phone", async ({ browser }) => {
  const email = `pw-${Date.now().toString(36)}${test.info().workerIndex}${test.info().repeatEachIndex}@walk.example.com`;
  for (const [frame, viewport] of [["desktop", { width: 1440, height: 900 }], ["phone", { width: 390, height: 844 }]] as const) {
    const old = frame === "desktop" ? "walk-test-password" : "a-new-password-1";
    const next = frame === "desktop" ? "a-new-password-1" : "a-new-password-2";
    const maya = await newPlayer(browser, "Maya", viewport, { baseURL: BASE });
    const { page } = maya;
    await page.goto("/");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await signIn(page, email, old);
    // Another device, signed in to the same account before the change (QA-16).
    const laptop = await newPlayer(browser, "Maya's laptop", undefined, { baseURL: BASE });
    await laptop.page.goto("/");
    await laptop.page.getByRole("button", { name: "Sign in", exact: true }).click();
    await signIn(laptop.page, email, old);
    const laptopRefresh = await laptop.page.evaluate(() => (JSON.parse(localStorage.getItem("vegas.auth") ?? "{}") as { refresh_token?: string }).refresh_token ?? "");
    expect(laptopRefresh).not.toBe("");
    await page.getByRole("button", { name: "Account" }).click();
    await page.getByRole("menuitem", { name: "Change password" }).click();
    const dialog = page.getByRole("dialog", { name: "Change password" });
    const current = dialog.getByLabel("Current password");
    await expect(current).toBeFocused();
    const submit = dialog.getByRole("button", { name: "Change password" });

    // Too short, then not matching: the action stays off.
    await current.fill("wrong-password");
    await dialog.getByLabel("New password", { exact: true }).fill("short");
    await dialog.getByLabel("Confirm new password").fill("short");
    await expect(dialog.getByText("At least 10 characters.")).toBeVisible();
    await expect(submit).toBeDisabled();
    await dialog.getByLabel("New password", { exact: true }).fill(next);
    await dialog.getByLabel("Confirm new password").fill(`${next.slice(0, -1)}x`);
    await expect(dialog.getByText("The new passwords don't match.")).toBeVisible();
    await expect(submit).toBeDisabled();
    await dialog.getByLabel("Confirm new password").fill(next);
    await expect(submit).toBeEnabled();

    // A wrong current password: refused, focus back on it with its contents selected.
    await submit.click();
    await expect(dialog.getByText("That's not your current password. Try again.")).toBeVisible();
    await expect(current).toBeFocused();
    expect(await current.evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd])).toEqual([0, "wrong-password".length]);

    // The same password as now: refused on the new password.
    await current.fill(old);
    await dialog.getByLabel("New password", { exact: true }).fill(old);
    await dialog.getByLabel("Confirm new password").fill(old);
    await submit.click();
    await expect(dialog.getByText("That's your current password. Choose a new one.")).toBeVisible();

    // Done.
    await dialog.getByLabel("New password", { exact: true }).fill(next);
    await dialog.getByLabel("Confirm new password").fill(next);
    await submit.click();
    const done = page.getByRole("dialog", { name: "Password changed" });
    await expect(done).toContainText("Use your new password the next time you sign in.");
    await expect(done.getByRole("button", { name: "Done" })).toBeFocused();
    await done.getByRole("button", { name: "Done" }).click();
    await expect(done).toBeHidden();

    // "Your other devices are signed out": the laptop's session can no longer be renewed (QA-16).
    const renew = await fetch(`http://127.0.0.1:${FAKE_SUPABASE_PORT}/auth/v1/token?grant_type=refresh_token`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ refresh_token: laptopRefresh }) });
    expect(renew.status).toBe(400);
    await laptop.context.close();

    // The old password no longer signs in; the new one does.
    await page.getByRole("button", { name: "Account" }).click();
    await page.getByRole("menuitem", { name: "Sign out" }).click();
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    const signInDialog = page.getByRole("dialog", { name: "Sign in" });
    await signInDialog.getByLabel("Email").fill(email);
    await signInDialog.getByLabel("Password").fill(old);
    await signInDialog.getByRole("button", { name: "Sign in" }).click();
    await expect(signInDialog.getByText("That email and password don't match. Try again.")).toBeVisible();
    await signInDialog.getByLabel("Password").fill(next);
    await signInDialog.getByRole("button", { name: "Sign in" }).click();
    await expect(signInDialog).toBeHidden();
    await expect(page.getByRole("button", { name: "Account" })).toBeVisible();
    await maya.context.close();
  }
});

test("closing Sign in returns focus to the button that opened it, by Escape or Cancel (QA-05, WCAG 2.4.3)", async ({ page }) => {
  await page.goto(BASE);
  const opener = page.getByRole("banner").getByRole("button", { name: "Sign in" });
  const dialog = page.getByRole("dialog", { name: "Sign in" });
  // Opened from the keyboard, closed with Escape.
  await opener.focus();
  await page.keyboard.press("Enter");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("Email")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();
  // Opened with the mouse, closed with Cancel.
  await opener.click();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();
});
