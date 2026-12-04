// Step 4 (game features): PLO4, Pineapple and Double Board Omaha at the table.
import { expect, test } from "@playwright/test";
import { actionPanel, actor, boardCount, checkDown, createTable, heroCards, joinAndSit, newPlayer, startGame, closePlayers } from "./helpers";

// Close every player opened by the test, so stale table pages never slow the next one.
test.afterEach(closePlayers);

test("Pot-Limit Omaha chosen at creation: four hole cards, pot-limit raise", async ({ browser }) => {
  const ana = await newPlayer(browser, "Ana");
  const ben = await newPlayer(browser, "Ben");
  const invite = await createTable(ana, { game: "Pot-Limit Omaha" });
  await joinAndSit(ben, ana, invite, 2);
  await startGame(ana);
  await expect(ana.page.getByTestId("table-header")).toContainText("PLO 1/2");
  for (const p of [ana, ben]) await expect(heroCards(p)).toHaveCount(4);
  const first = await actor([ana, ben]);
  const raise = first.page.getByRole("group", { name: "Raise amount" });
  await expect(raise.getByRole("radio", { name: /^Pot / })).toBeVisible();
  await expect(raise.getByRole("slider", { name: "Raise amount" })).toHaveAttribute("max", "6"); // pot limit heads-up at 1/2
  await first.page.screenshot({ path: test.info().outputPath("plo.png") });
});

test("Pineapple: three cards, discard one in private with a timer, then two-card Hold'em", async ({ browser }) => {
  const ana = await newPlayer(browser, "Ana");
  const ben = await newPlayer(browser, "Ben");
  const invite = await createTable(ana, { game: "Pineapple" });
  await joinAndSit(ben, ana, invite, 2);
  await startGame(ana);
  for (const p of [ana, ben]) await expect(heroCards(p)).toHaveCount(3);
  const first = await actor([ana, ben]);
  await actionPanel(first).getByRole("button", { name: /^Call/ }).click();
  await expect(actionPanel(first)).toBeHidden();
  const second = await actor([ana, ben]);
  await actionPanel(second).getByRole("button", { name: /^Check/ }).click();

  const prompt = ana.page.getByRole("dialog", { name: "Discard one card" });
  await expect(prompt).toBeVisible();
  await expect(prompt).toContainText(/\d+s/);
  await ana.page.screenshot({ path: test.info().outputPath("discard.png") });
  await prompt.locator(".pick-card").nth(2).click();
  await prompt.getByRole("button", { name: /^Discard / }).click();
  await expect(ana.page.getByRole("status").filter({ hasText: "Discarding: Ben" })).toBeVisible();
  const benPrompt = ben.page.getByRole("dialog", { name: "Discard one card" });
  await benPrompt.locator(".pick-card").first().click();
  await benPrompt.getByRole("button", { name: /^Discard / }).click();
  await expect.poll(() => boardCount(ana)).toBe(3);
  for (const p of [ana, ben]) await expect(heroCards(p)).toHaveCount(2);
  await expect(ben.page.getByTestId(/^seat-\d+$/).getByTestId("card-back")).toHaveCount(2);
});

test("Double Board Omaha: two labelled boards and each board's winner", async ({ browser }) => {
  const ana = await newPlayer(browser, "Ana");
  const ben = await newPlayer(browser, "Ben");
  const invite = await createTable(ana, { game: "Double Board Omaha" });
  await joinAndSit(ben, ana, invite, 2);
  await startGame(ana);
  for (const p of [ana, ben]) await expect(heroCards(p)).toHaveCount(4);
  await checkDown([ana, ben]);
  await expect(ana.page.getByLabel(/^Board 1: /)).toBeVisible({ timeout: 15_000 });
  await expect(ana.page.getByLabel(/^Board 2: /)).toBeVisible();
  await expect(ana.page.getByTestId("board-winner")).toHaveCount(2, { timeout: 15_000 });
  await expect(ana.page.getByTestId("board-winner").first()).toHaveText(/\S/); // "Ana · Two pair" (H4 shape: who · hand)
  await expect(ana.page.getByTestId("result")).toContainText("board 2");
  await ana.page.screenshot({ path: test.info().outputPath("dbo.png") });
});
