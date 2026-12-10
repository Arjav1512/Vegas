// Menu (docs/design-system/screens/P1Menu.md): a click opens it without a focus ring; the keyboard opens it with the
// first item focused; Escape closes it. Preferences live in the settings window, not in the menu.
import { expect, test } from "@playwright/test";
import { closePlayers, createTable, newPlayer } from "./helpers";

test.afterEach(closePlayers);

test("menu: click or keyboard, Escape closes; items as designed", async ({ browser }) => {
  const ana = await newPlayer(browser, "Ana");
  await createTable(ana);
  const button = ana.page.getByRole("button", { name: "Menu" });
  await button.click();
  const menu = ana.page.getByRole("menu", { name: "Menu" });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: "Game settings" })).not.toBeFocused();
  await expect(menu.getByRole("menuitem", { name: "Preferences" })).toHaveCount(0);
  await expect(menu.getByRole("menuitem", { name: /Verify shuffle/ })).toBeDisabled();
  await ana.page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await button.focus();
  await ana.page.keyboard.press("Enter");
  await expect(menu.getByRole("menuitem", { name: "Game settings" })).toBeFocused();
});

// Phones show the header (table name, Menu) at a live table; a toast takes its slot only while it shows (E3). Until
// 2026-12-09 an empty toast slot replaced the header on every phone table, so there was no Menu at all.
test("menu on a phone: the header is there, a toast borrows its slot and gives it back", { tag: "@webkit" }, async ({ browser }) => {
  const ana = await newPlayer(browser, "Ana", { width: 390, height: 844 });
  await createTable(ana);
  const header = ana.page.getByTestId("table-header");
  await expect(header.getByText("E2E game")).toBeVisible();
  await ana.page.screenshot({ path: test.info().outputPath("phone-header.png") });
  await ana.page.getByRole("button", { name: "Copy invite link" }).click();
  await expect(header.getByText("Invite link copied")).toBeVisible();
  await expect(header.getByRole("button", { name: "Menu" })).toBeHidden();
  await expect(header.getByRole("button", { name: "Menu" })).toBeVisible({ timeout: 10_000 });
  await header.getByRole("button", { name: "Menu" }).click();
  await expect(ana.page.getByRole("menu", { name: "Menu" }).getByRole("menuitem", { name: "Ledger" })).toBeVisible();
});
