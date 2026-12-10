// A guest's seat survives a new tab and reopening the invite (QA-02, QA audit 2026-12-09); one browser can't take a
// second seat; the seat is forgotten when the session ends (owner, 2026-12-09).
import { expect, test } from "@playwright/test";
import { closePlayers, createTable, joinAndSit, newPlayer } from "./helpers";

test.afterEach(closePlayers);

test("a guest keeps their seat in a new tab and through the invite link; it is forgotten when the session ends", async ({ browser }) => {
  const host = await newPlayer(browser, "Ana");
  const ben = await newPlayer(browser, "Ben");
  const invite = await createTable(host);
  await joinAndSit(ben, host, invite, 2);
  const tableUrl = ben.page.url();

  // A new tab with the table link: the same seat, not "This table link doesn't work".
  const tab = await ben.context.newPage();
  await tab.goto(tableUrl);
  await expect(tab.getByTestId("table")).toBeVisible();
  await expect(tab.getByText("You're watching")).toHaveCount(0);
  await expect(tab.getByRole("button", { name: /^Sit in seat/ })).toHaveCount(0); // seated: empty seats show numbers

  // The invite link again, in another tab: back to the same seat, no second identity asking for a seat.
  const again = await ben.context.newPage();
  await again.goto(invite);
  await expect(again).toHaveURL(tableUrl);
  await expect(again.getByText("You're watching")).toHaveCount(0);
  await expect(again.getByRole("button", { name: /^Sit in seat/ })).toHaveCount(0);
  await expect(host.page.getByRole("button", { name: /requests?/i })).toHaveCount(0);

  // The host ends the session: Ben's browser forgets the seat (the open tab keeps showing the results).
  await host.page.getByRole("button", { name: "Menu" }).click();
  await host.page.getByRole("menuitem", { name: "End session" }).click();
  await host.page.getByRole("alertdialog").getByRole("button", { name: "End session" }).click();
  await expect(ben.page.getByRole("heading", { name: /is over$/ })).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => ben.page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("vegas.token.")).length)).toBe(0);
});
