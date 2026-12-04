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

  // V3: the discard takes over the console; the third card starts picked; seats say Choosing / Done.
  const pick = (p: typeof ana) => p.page.getByRole("group", { name: "Pick a card to discard" });
  await expect(pick(ana)).toBeVisible();
  await expect(ana.page.getByTestId("hero")).toContainText(/Discard one card.*\d:\d\d/s);
  await expect(pick(ana).getByRole("button").nth(2)).toHaveAttribute("aria-pressed", "true");
  await ana.page.screenshot({ path: test.info().outputPath("discard.png") });
  await ana.page.getByTestId("hero").getByRole("button", { name: /^Discard / }).click();
  await expect(ana.page.getByTestId("hero")).toContainText("Waiting for the others to discard");
  await expect(ana.page.getByTestId(/^seat-\d+$/).filter({ hasText: "Ben" })).toContainText("Choosing");
  await pick(ben).getByRole("button").first().click();
  await expect(pick(ben).getByRole("button").first()).toHaveAttribute("aria-pressed", "true");
  await ben.page.getByTestId("hero").getByRole("button", { name: /^Discard / }).click();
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
  await expect(ana.page.getByTestId("result")).toContainText(/board 2/i); // "Board 2 goes to …" (V4)
  await ana.page.screenshot({ path: test.info().outputPath("dbo.png") });
});
