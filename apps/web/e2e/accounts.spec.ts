// Accounts end to end (P3; A1-A5 in docs/design-system/screens/): against a fake Supabase Auth and a game server that
// checks its tokens (playwright.config.ts). Signing in to host, a wrong password, the signed-in header, a guest
// moving their session to an account, the account's seat on another device, and signing out.
import { expect, test, type Page } from "@playwright/test";
import { ACCOUNTS_WEB_PORT } from "../playwright.config";
import { closePlayers, newPlayer } from "./helpers";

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
  await maya.page.goto("/new");
  await maya.page.getByLabel("Your name").fill("Maya");
  await maya.page.getByRole("button", { name: "Sign in to host" }).click();
  await signIn(maya.page, "maya@example.com", "maya-test-password");
  await maya.page.getByRole("button", { name: "Create table", exact: true }).click();
  await expect(maya.page).toHaveURL(/\/t\/tbl_/);
  const tableUrl = maya.page.url();
  const invite = await maya.page.evaluate(() => {
    const key = Object.keys(sessionStorage).find((k) => k.startsWith("vegas.invite."));
    return key ? sessionStorage.getItem(key) : null;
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
