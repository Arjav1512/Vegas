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
