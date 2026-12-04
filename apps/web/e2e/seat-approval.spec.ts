// Host approval (docs/design-system/screens/S3HostApproval.md): Approve seats the player; "Don't ask again" (owner
// request, SPEC-GAP) also turns on auto-approve, so the next request is seated at once with no card.
import { expect, test } from "@playwright/test";
import { closePlayers, createTable, newPlayer, requestSeat } from "./helpers";

test.afterEach(closePlayers);

test("\"Don't ask again\" approves this request and turns on auto-approve for the next", async ({ browser }) => {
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
