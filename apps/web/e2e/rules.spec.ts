// Step 3 (game features): the settings window and the home-game rules at the table.
import { expect, test, type Page } from "@playwright/test";
import { actionPanel, actor, boardCount, createTable, joinAndSit, newPlayer, startGame, handNumber, closePlayers } from "./helpers";

// Close every player opened by the test, so stale table pages never slow the next one.
test.afterEach(closePlayers);

async function gameSettings(page: Page) {
  await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("menuitem", { name: /Game settings|Table rules/ }).click();
  return page.getByRole("dialog", { name: "Game settings" });
}

// House rules are switches in the settings window (P2).
const turnOn = async (scope: ReturnType<Page["getByRole"]>, name: string) => {
  const sw = scope.getByRole("switch", { name, exact: true });
  if ((await sw.getAttribute("aria-checked")) !== "true") await sw.click();
};

test("settings window: Update on next hand, presets in the host's browser, read-only rules for players", async ({ browser }) => {
  const ana = await newPlayer(browser, "Ana");
  const ben = await newPlayer(browser, "Ben");
  const invite = await createTable(ana);
  await joinAndSit(ben, ana, invite, 2);
  await startGame(ana);

  const s = await gameSettings(ana.page);
  await expect(s.getByRole("tab", { name: "Game", selected: true })).toBeVisible();
  const update = s.getByRole("button", { name: "Update on next hand" });
  await expect(update).toBeDisabled();
  await s.getByLabel("Small blind", { exact: true }).fill("2");
  await s.getByLabel("Big blind", { exact: true }).fill("4");
  await turnOn(s, "Run it twice");
  await expect(s.getByRole("status").filter({ hasText: "3 changes" })).toBeVisible();
  // Save the draft as a preset, in this browser.
  await s.getByRole("button", { name: "+ Save current" }).click();
  await s.getByLabel("Preset name").fill("Friday 2/4");
  await s.getByRole("button", { name: "Save", exact: true }).click();
  await expect(s.getByRole("group", { name: "Presets" })).toContainText("Friday 2/4");
  await ana.page.screenshot({ path: test.info().outputPath("game-settings.png") });
  await update.click();
  await expect(ana.page.getByTestId("table-header")).toContainText("New settings next hand");
  await expect(s).toContainText("Saved changes apply from the next hand.");
  await ana.page.keyboard.press("Escape");

  // Ben sees the rules read-only.
  const r = await gameSettings(ben.page);
  await expect(r.getByRole("tab", { name: "Table rules", selected: true })).toBeVisible();
  await expect(r.getByRole("switch", { name: "Run it twice" })).toBeDisabled();
  await expect(r.getByRole("button", { name: "Update on next hand" })).toHaveCount(0);
  await ben.page.keyboard.press("Escape");

  // Finish the hand: the next one uses 2/4.
  const first = await actor([ana, ben]);
  await actionPanel(first).getByRole("button", { name: /^Fold/ }).click();
  await expect.poll(() => handNumber(ana), { timeout: 20_000 }).toBe(2);
  await expect(ana.page.getByTestId("table-header")).toContainText("NLH 2/4");
  await expect(ana.page.getByTestId("table-header")).not.toContainText("New settings next hand");

  // The preset is still there after a reload.
  await ana.page.reload();
  const again = await gameSettings(ana.page);
  await expect(again.getByRole("group", { name: "Presets" })).toContainText("Friday 2/4");
});

test("run it twice: both players asked, votes shown live, two runs dealt", async ({ browser }) => {
  const ana = await newPlayer(browser, "Ana");
  const ben = await newPlayer(browser, "Ben");
  const invite = await createTable(ana);
  await joinAndSit(ben, ana, invite, 2);
  const s = await gameSettings(ana.page);
  await turnOn(s, "Run it twice");
  await s.getByRole("button", { name: "Update on next hand" }).click();
  await ana.page.keyboard.press("Escape");
  await startGame(ana);

  const first = await actor([ana, ben]);
  await first.page.getByRole("group", { name: "Raise amount" }).getByRole("radio", { name: /^All-in / }).click();
  await first.page.keyboard.press("r");
  await first.page.keyboard.press("Enter");
  await expect(actionPanel(first)).toBeHidden();
  const second = await actor([ana, ben]);
  await actionPanel(second).getByRole("button", { name: /^Call/ }).click();

  // H3: the vote takes over the console; keys 2 and 1 vote too.
  const vote = (p: typeof ana) => p.page.getByRole("group", { name: "Run it twice vote" });
  for (const p of [ana, ben]) await expect(vote(p)).toBeVisible();
  const row = (p: typeof ana, name: string) => p.page.getByRole("list", { name: "Votes" }).getByRole("listitem").filter({ hasText: name });
  await expect(row(ben, "Ana")).toContainText("Deciding");
  await vote(ana).getByRole("button", { name: "Run it twice" }).click();
  await expect(row(ben, "Ana")).toContainText("Twice");
  await expect(vote(ana).getByRole("button", { name: "Run it twice" })).toBeDisabled();
  await ben.page.screenshot({ path: test.info().outputPath("rit-prompt.png") });
  await ben.page.keyboard.press("2");
  await expect(ana.page.getByLabel(/^Run 2: /)).toBeVisible({ timeout: 10_000 });
  await expect(ana.page.getByLabel(/^Run 1: /)).toBeVisible();
  await expect(ana.page.getByTestId("result")).toContainText(/Run 2 goes to (you|Ana|Ben)/);
  await ana.page.screenshot({ path: test.info().outputPath("run-twice.png") });
});

test("after the hand: show cards and rabbit hunt; bomb pot called by the host", async ({ browser }) => {
  const ana = await newPlayer(browser, "Ana");
  const ben = await newPlayer(browser, "Ben");
  const invite = await createTable(ana);
  await joinAndSit(ben, ana, invite, 2);
  const s = await gameSettings(ana.page);
  await turnOn(s, "Rabbit hunt");
  await s.getByRole("button", { name: "Update on next hand" }).click();
  await ana.page.keyboard.press("Escape");
  await startGame(ana);

  const first = await actor([ana, ben]);
  const other = first === ana ? ben : ana;
  await actionPanel(first).getByRole("button", { name: /^Fold/ }).click();
  // The post-hand window is short (5 s): hunt the rabbit and show a card straight away.
  // H5: Rabbit hunt, then Rabbit shown; Show cards opens H6's per-card buttons.
  await other.page.getByTestId("hero").getByRole("button", { name: "Rabbit hunt", exact: true }).click();
  await expect(other.page.getByTestId("hero").getByRole("button", { name: "Rabbit shown" })).toBeDisabled();
  await first.page.getByTestId("hero").getByRole("button", { name: "Show cards", exact: true }).click();
  const pick = first.page.getByRole("group", { name: "Show cards" });
  await expect(pick.getByRole("button", { name: "Show both" })).toBeVisible();
  await pick.getByRole("button", { name: /^Show (Ace|King|Queen|Jack|Ten|Two|Three|Four|Five|Six|Seven|Eight|Nine) of / }).first().click();
  await expect(first.page.getByTestId("rabbit-label")).toBeVisible();
  await expect(first.page.getByTestId("board").getByRole("img", { name: /rabbit card$/ })).toHaveCount(5);
  await expect(other.page.getByRole("group", { name: new RegExp(`^${first.name}, \\d+, shown`) })).toBeVisible();
  await first.page.screenshot({ path: test.info().outputPath("rabbit.png") });

  // Bomb pot for the next hand, called from the settings window.
  const g = await gameSettings(ana.page);
  await g.getByRole("button", { name: "Bomb pot next hand" }).click();
  await expect(ben.page.getByTestId("table-header")).toContainText("Bomb pot next hand");
  await ana.page.keyboard.press("Escape");
  // If another hand already started, fold through it: the bomb pot is the next hand dealt.
  await expect
    .poll(
      async () => {
        if (await ana.page.getByTestId("table-header").getByText(/^Bomb pot( · double board)?$/).isVisible()) return true;
        for (const p of [ana, ben]) {
          const fold = actionPanel(p).getByRole("button", { name: /^Fold/ });
          if (await fold.isVisible()) await fold.click().catch(() => undefined);
        }
        return false;
      },
      { timeout: 30_000 },
    )
    .toBe(true);
  expect(await boardCount(ana)).toBe(3); // the flop comes at once
});

// Owner, 2026-12-21: run it twice is not played in Double Board Omaha, the 7-2 bounty only in No-Limit Hold'em.
test("the house rules each game plays: Game settings and Create table show only those", async ({ browser }) => {
  const ana = await newPlayer(browser, "Ana");
  await createTable(ana);
  const s = await gameSettings(ana.page);
  const game = s.getByRole("radiogroup", { name: "Game" });
  const rit = s.getByRole("switch", { name: "Run it twice", exact: true });
  const bounty = s.getByRole("switch", { name: "7-2 bounty", exact: true });
  await expect(rit).toBeVisible();
  await expect(bounty).toBeVisible();
  await turnOn(s, "Run it twice");
  await turnOn(s, "7-2 bounty");
  for (const [name, ritShown, bountyShown] of [["PLO", true, false], ["Pineapple", true, false], ["DB PLO", false, false], ["NLH", true, true]] as const) {
    await game.getByRole("radio", { name, exact: true }).click();
    await expect(rit, name).toHaveCount(ritShown ? 1 : 0);
    await expect(bounty, name).toHaveCount(bountyShown ? 1 : 0);
    if (!ritShown) await expect(s, name).toContainText("Run it twice isn't played in Double Board Omaha.");
    if (!bountyShown) await expect(s, name).toContainText("The 7-2 bounty is played only in No-Limit Hold'em.");
  }
  // Back in Hold'em, the rules a game left out stay off until the host turns them on again.
  await expect(rit).toHaveAttribute("aria-checked", "false");
  await expect(bounty).toHaveAttribute("aria-checked", "false");
  // Saved in Double Board with both turned on before: the server takes the change.
  await turnOn(s, "Run it twice");
  await turnOn(s, "7-2 bounty");
  await game.getByRole("radio", { name: "DB PLO", exact: true }).click();
  await s.getByRole("button", { name: "Update on next hand" }).click();
  await expect(ana.page.getByTestId("table-header")).toContainText(/DB ?PLO|Double board/i);
  await ana.page.keyboard.press("Escape");

  // Create table: the chips follow the game.
  await ana.page.goto("/new");
  const rules = ana.page.getByRole("group", { name: "House rules" });
  const pick = ana.page.getByRole("radiogroup", { name: "Game" });
  for (const [name, ritShown, bountyShown] of [["No-limit Hold'em", true, true], ["Pot-limit Omaha", true, false], ["Pineapple", true, false], ["Double board PLO", false, false]] as const) {
    await pick.getByRole("radio", { name: new RegExp(`^${name}`) }).click();
    await expect(rules.getByRole("button", { name: "Run it twice" }), name).toHaveCount(ritShown ? 1 : 0);
    await expect(rules.getByRole("button", { name: "7-2 bounty" }), name).toHaveCount(bountyShown ? 1 : 0);
  }
  // Run it twice is on by default: a Double Board table is still created, without it.
  await ana.page.getByLabel("Table name").fill("DB game");
  await ana.page.getByLabel("Your name").fill("Ana");
  await ana.page.getByRole("button", { name: "Create table" }).click();
  await expect(ana.page).toHaveURL(/\/t\/tbl_/);
});
