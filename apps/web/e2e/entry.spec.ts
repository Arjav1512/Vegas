// Entry pages (E1 landing, E2 create a table): getting from the landing page to a table, and joining by pasting a link.
import { expect, test } from "@playwright/test";
import { createTable, newPlayer } from "./helpers";

test("landing: Create a table opens the form; the summary follows the choices", async ({ browser }) => {
  const ana = await newPlayer(browser, "Ana");
  const { page } = ana;
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Your home game, online." })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in" })).toBeDisabled();
  await page.getByRole("button", { name: "Create a table" }).first().click();
  await expect(page).toHaveURL(/\/new$/);
  const summary = page.getByRole("complementary", { name: "Summary" });
  await expect(summary).toContainText("3 on");
  await page.getByRole("group", { name: "House rules" }).getByRole("button", { name: "Bomb pots" }).click();
  await expect(summary).toContainText("4 on");
  await page.getByRole("radiogroup", { name: "Game" }).getByRole("radio", { name: /Pot-limit Omaha/ }).click();
  await expect(summary).toContainText("PLO 1/2");
  await page.getByLabel("Your name").fill("Ana");
  await page.getByRole("button", { name: "Create table", exact: true }).click();
  await expect(page).toHaveURL(/\/t\/tbl_/);
});

test("landing: pasting an invite link opens the table; anything else says what a link looks like", { tag: "@webkit" }, async ({ browser }) => {
  const ana = await newPlayer(browser, "Ana");
  const ben = await newPlayer(browser, "Ben");
  const invitePath = await createTable(ana);
  await ben.page.goto("/");
  const link = ben.page.getByLabel("Invite link");
  await link.fill("hello");
  await ben.page.getByRole("button", { name: "Join" }).click();
  await expect(ben.page.getByText("That isn't a Vegas invite link.", { exact: false })).toBeVisible();
  await link.fill(`https://example.test${invitePath}`);
  await ben.page.getByRole("button", { name: "Join" }).click();
  await expect(ben.page).toHaveURL(/\/t\/tbl_/);
});

test("a bad invite, a table link this browser is not seated at, and an unknown page all say the link doesn't work", async ({ browser }) => {
  const ana = await newPlayer(browser, "Ana");
  const { page } = ana;
  for (const path of ["/join/abcdefghijklmnopqrstuvwx", "/t/tbl_nothere", "/nowhere"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "This table link doesn't work" })).toBeVisible();
    await expect(page.getByText(path.slice(1))).toBeVisible();
  }
  await page.getByRole("button", { name: "Create your own table" }).click();
  await expect(page).toHaveURL(/\/new$/);
});
