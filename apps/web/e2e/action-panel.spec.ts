// The decision controls and the table layout (docs/design-system/components/action-panel.md, pre-action-toggle.md,
// foundations §3 stage scaling, §7.3 keyboard).
import { expect, test } from "@playwright/test";
import { actionPanel, actor, boardCount, createTable, insideWindow, joinAndSit, newPlayer, prePanel, startGame, closePlayers } from "./helpers";

// Close every player opened by the test, so stale table pages never slow the next one.
test.afterEach(closePlayers);

test("action panel: amounts, key hints, pre-actions, raise sizing and keyboard", { tag: "@webkit" }, async ({ browser }) => {
  const ana = await newPlayer(browser, "Ana");
  const ben = await newPlayer(browser, "Ben");
  const invite = await createTable(ana);
  await joinAndSit(ben, ana, invite, 2);
  await startGame(ana);

  // Heads-up preflop: the button (small blind) acts first and faces 1 more.
  const first = await actor([ana, ben]);
  const other = first === ana ? ben : ana;
  const panel = actionPanel(first);
  await expect(panel.getByRole("button", { name: "Fold" })).toBeVisible();
  await expect(panel.getByRole("button", { name: "Call 1" })).toBeVisible();
  await expect(panel.getByRole("button", { name: "Raise 4" })).toBeVisible();
  for (const key of ["F", "C", "R"]) await expect(panel.locator("kbd", { hasText: new RegExp(`^${key}$`) })).toBeVisible();
  expect(await insideWindow(first.page, panel)).toBe(true);
  await expect(first.page.getByTestId("table")).toBeVisible();

  // The raise sizing is always open on your turn: presets, slider, −/+.
  const raise = first.page.getByRole("group", { name: "Raise amount" });
  await expect(raise.getByRole("radio", { name: /^Min / })).toBeVisible();
  await expect(raise.getByRole("radio", { name: /^All-in / })).toBeVisible();
  await expect(raise.getByRole("slider", { name: "Raise amount" })).toBeVisible();

  // The big blind gets pre-action toggles in the same footprint; choose "Check".
  const pre = prePanel(other);
  for (const [i, name] of ["Check/Fold", "Check", "Call any"].entries()) await expect(pre.getByRole("button").nth(i)).toHaveAccessibleName(name);
  await pre.getByRole("button", { name: "Check", exact: true }).click();
  await expect(pre.getByRole("button", { name: "Check", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(other.page.getByText("Checks. Clears if anyone bets.")).toBeVisible();

  // R moves focus to the amount; Esc leaves it.
  await first.page.keyboard.press("r");
  await expect(raise.getByRole("slider", { name: "Raise amount" })).toBeFocused();
  await first.page.screenshot({ path: test.info().outputPath("your-turn-desktop.png") });
  await other.page.screenshot({ path: test.info().outputPath("pre-actions-desktop.png") });
  await first.page.keyboard.press("Escape");
  for (const size of [{ width: 390, height: 844 }, { width: 360, height: 640 }, { width: 844, height: 390 }]) {
    await first.page.setViewportSize(size);
    // The stage rescales on resize: wait for the button to fit rather than a fixed 300 ms (QA-15).
    await expect.poll(() => insideWindow(first.page, actionPanel(first).getByRole("button", { name: "Raise 4" })), { message: `raise button at ${size.width}x${size.height}` }).toBe(true);
    await first.page.screenshot({ path: test.info().outputPath(`your-turn-${size.width}x${size.height}.png`) });
  }
  await first.page.setViewportSize({ width: 1440, height: 900 });

  // C calls; the big blind's "Check" pre-action then plays itself and the flop comes.
  await first.page.keyboard.press("c");
  await expect.poll(() => boardCount(first)).toBe(3);

  // Postflop the big blind acts first. Folding when checking is free asks first.
  const flopActor = await actor([ana, ben]);
  expect(flopActor).toBe(other);
  // K is the only Check key: the button shows K, and C does nothing when there is nothing to call.
  await expect(actionPanel(flopActor).getByRole("button", { name: "Check" })).toHaveAttribute("aria-keyshortcuts", "K");
  await flopActor.page.keyboard.press("c");
  await expect(actionPanel(flopActor).getByRole("button", { name: "Check" })).toBeEnabled();
  await expect.poll(() => boardCount(flopActor)).toBe(3);
  await actionPanel(flopActor).getByRole("button", { name: "Fold" }).click();
  await expect(actionPanel(flopActor).getByRole("button", { name: "Fold, not check?" })).toBeVisible();
  // Pick the Pot preset, then R and Enter bet it.
  await flopActor.page.getByRole("group", { name: "Bet amount" }).getByRole("radio", { name: /^Pot / }).click();
  await expect(actionPanel(flopActor).getByRole("button", { name: "Bet 4" })).toBeVisible();
  await flopActor.page.keyboard.press("r");
  await flopActor.page.keyboard.press("Enter");
  await expect(actionPanel(first).getByRole("button", { name: "Call 4" })).toBeVisible();

  // The bet sits in front of the bettor; the pot in the middle holds the chips already in.
  await expect(first.page.getByTestId(/^bet-\d+$/)).toHaveCount(1);
  await expect(first.page.getByTestId(/^bet-\d+$/)).toContainText("4");
  // ...on the bettor's own screen too (pilot feedback, 2026-12-20: their own bet was never shown).
  await expect(flopActor.page.getByTestId(/^bet-\d+$/)).toHaveCount(1);
  await expect(flopActor.page.getByTestId(/^bet-\d+$/)).toContainText("4");
  await expect(flopActor.page.getByTestId(/^bet-\d+$/)).toBeInViewport({ ratio: 1 });
  await expect(first.page.getByTestId("pot")).toContainText("4");

  await ana.context.close();
  await ben.context.close();
});

test('pre-action "Call N" is cleared when someone raises; "Call any" survives and plays', async ({ browser }) => {
  const ana = await newPlayer(browser, "Ana");
  const ben = await newPlayer(browser, "Ben");
  const cat = await newPlayer(browser, "Cat");
  const invite = await createTable(ana);
  await joinAndSit(ben, ana, invite, 2);
  await joinAndSit(cat, ana, invite, 3);
  await startGame(ana);
  const players = [ana, ben, cat];

  // Three-handed preflop: the button acts first; the small blind (facing 1 more) sees Fold · Call 1 · Call any.
  const first = await actor(players);
  const waiting = players.filter((p) => p !== first);
  let caller = waiting[0]!;
  for (const p of waiting) if (await prePanel(p).getByRole("button", { name: "Call 1" }).isVisible()) caller = p;
  const bigBlind = waiting.find((p) => p !== caller)!;
  for (const [i, name] of ["Fold", "Call 1", "Call any"].entries()) await expect(prePanel(caller).getByRole("button").nth(i)).toHaveAccessibleName(name);
  await prePanel(caller).getByRole("button", { name: "Call 1" }).click();
  await expect(prePanel(caller).getByRole("button", { name: "Call 1" })).toHaveAttribute("aria-pressed", "true");
  // The big blind chooses "Call any".
  await prePanel(bigBlind).getByRole("button", { name: "Call any" }).click();

  // The button raises the minimum with one tap.
  await actionPanel(first).getByRole("button", { name: "Raise 4" }).click();
  // "Call 1" no longer matches the price, so it is cleared and the small blind decides for themselves.
  await expect(actionPanel(caller).getByRole("button", { name: "Call 3" })).toBeVisible();
  await actionPanel(caller).getByRole("button", { name: "Fold" }).click();
  // "Call any" then plays for the big blind, and the flop comes.
  await expect.poll(() => boardCount(first)).toBe(3);
  await expect(bigBlind.page.getByTestId("hero-stack")).toHaveText("196");

  await Promise.all(players.map((p) => p.context.close()));
});

test("the stage scales so every seat and your console fit the window at every size", async ({ browser }) => {
  const ana = await newPlayer(browser, "Ana");
  const ben = await newPlayer(browser, "Ben");
  const invite = await createTable(ana);
  await joinAndSit(ben, ana, invite, 2);
  await startGame(ana);
  await actor([ana, ben]);

  const sizes = [
    { width: 1920, height: 1080 },
    { width: 1440, height: 900 },
    { width: 1280, height: 720 },
    { width: 1024, height: 640 },
    { width: 844, height: 390 },
    { width: 390, height: 844 },
    { width: 360, height: 640 },
  ];
  for (const p of [ana, ben]) {
    for (const size of sizes) {
      await p.page.setViewportSize(size);
      // The other eight seats (seat 1 is you, drawn as the console).
      const seats = p.page.getByTestId(/^seat-\d+$/);
      await expect(seats).toHaveCount(8);
      await expect
        .poll(async () => {
          let out = 0;
          for (let i = 0; i < 8; i++) if (!(await insideWindow(p.page, seats.nth(i)))) out++;
          return out;
        }, { message: `seats off-screen at ${size.width}x${size.height}` })
        .toBe(0);
      expect(await insideWindow(p.page, p.page.getByTestId("hero")), `console at ${size.width}x${size.height}`).toBe(true);
    }
  }
  await ana.context.close();
  await ben.context.close();
});
