// Host approval (docs/design-system/screens/S3HostApproval.md): Approve seats the player; "Don't ask again" (owner
// request, SPEC-GAP) also turns on auto-approve, so the next request is seated at once with no card.
import { expect, test } from "@playwright/test";
import { closePlayers, createTable, joinAndSit, newPlayer, requestSeat } from "./helpers";

test.afterEach(closePlayers);

test("\"Don't ask again\" approves this request and turns on auto-approve for the next", { tag: "@webkit" }, async ({ browser }) => {
  const ana = await newPlayer(browser, "Ana");
  const ben = await newPlayer(browser, "Ben");
  const cat = await newPlayer(browser, "Cat");
  const invite = await createTable(ana);

  await ben.page.goto(invite);
  await requestSeat(ben, 2);
  const card = ana.page.getByRole("alertdialog", { name: "Seat request from Ben" });
  await expect(card).toContainText("Ben wants seat 2");
  await card.getByRole("button", { name: "Don't ask again" }).click();
  await expect(card.getByRole("button", { name: "Don't ask again" })).toHaveAttribute("aria-pressed", "true");
  await card.getByRole("button", { name: "Approve" }).click();
  await expect(ben.page.getByTestId("hero")).toBeVisible();

  // Cat's request is seated straight away: no card for the host.
  await cat.page.goto(invite);
  await requestSeat(cat, 3);
  await expect(cat.page.getByTestId("hero")).toBeVisible();
  await expect(ana.page.getByRole("alertdialog", { name: /^Seat request from/ })).toHaveCount(0);
});

test("approve added chips: the player waits; the host approves on the card; the chips arrive", async ({ browser }) => {
  const ana = await newPlayer(browser, "Ana");
  const ben = await newPlayer(browser, "Ben");
  const invite = await createTable(ana);
  await joinAndSit(ben, ana, invite, 2);
  // Ana turns the setting on (Game settings · Players).
  await ana.page.getByRole("button", { name: "Menu" }).click();
  await ana.page.getByRole("menuitem", { name: "Game settings" }).click();
  const gs = ana.page.getByRole("dialog", { name: "Game settings" });
  await gs.getByRole("tab", { name: "Players" }).click();
  await gs.getByRole("switch", { name: "Approve added chips" }).click();
  await expect(gs.getByRole("switch", { name: "Approve added chips" })).toHaveAttribute("aria-checked", "true");
  await ana.page.keyboard.press("Escape");
  // Ben asks for 100 more; the dialog tells him it waits for approval.
  await ben.page.getByRole("button", { name: "Menu" }).click();
  await ben.page.getByRole("menuitem", { name: "Add chips" }).click();
  const add = ben.page.getByRole("dialog", { name: "Add chips" });
  await expect(add).toContainText("once the host or a co-host approves");
  await add.getByLabel("Amount", { exact: true }).fill("100");
  await add.getByRole("button", { name: "Add 100", exact: true }).click();
  await expect(ana.page.getByTestId("seat-2")).toContainText("200");
  // Ana approves on the card; Ben's stack grows.
  const card = ana.page.getByRole("alertdialog", { name: "Chips request from Ben" });
  await expect(card).toContainText("Add 100");
  await card.getByRole("button", { name: "Approve" }).click();
  await expect(ana.page.getByTestId("seat-2")).toContainText("300");
});
