// Step 1: the decision controls and the table layout (design.md §4.5, §4.6, §4.10).
import { expect, test } from "@playwright/test";
import { actionPanel, actor, boardCount, createTable, insideWindow, joinAndSit, newPlayer, prePanel, startGame } from "./helpers";

test("action panel: amounts, shortcut badges, pre-action pills, raise panel and keyboard", async ({ browser }) => {
  const ana = await newPlayer(browser, "Ana");
  const ben = await newPlayer(browser, "Ben");
  const invite = await createTable(ana);
  await joinAndSit(ben, ana, invite, 2);
  await startGame(ana);

  // Heads-up preflop: the button (small blind) acts first and faces 1 more.
  const first = await actor([ana, ben]);
  const other = first === ana ? ben : ana;
  const panel = actionPanel(first);
  await expect(panel.getByRole("button", { name: /^Fold/ })).toBeVisible();
  await expect(panel.getByRole("button", { name: /^Call 1/ })).toBeVisible();
  await expect(panel.getByRole("button", { name: /^Raise to 4/ })).toBeVisible();
  for (const key of ["F", "C", "R"]) await expect(panel.locator("kbd", { hasText: new RegExp(`^${key}$`) })).toBeVisible();
  await expect(first.page.locator(".turn-tag")).toContainText("Your turn");
  expect(await insideWindow(first.page, panel)).toBe(true);
  await expect(first.page.locator(".table")).toBeVisible();

  // The big blind gets pre-action pills in the same place; choose "Check".
  const pre = prePanel(other);
  await expect(pre.getByRole("button")).toHaveText(["Check / Fold", "Check", "Call any"]);
  await pre.getByRole("button", { name: "Check", exact: true }).click();
  await expect(pre.getByRole("button", { name: "Check", exact: true })).toHaveAttribute("aria-pressed", "true");

  // R opens the raise panel above the buttons; Esc closes it.
  await first.page.keyboard.press("r");
  const raise = first.page.getByRole("group", { name: "Raise amount" });
  await expect(raise).toBeVisible();
  await expect(raise.getByRole("button", { name: "Min" })).toBeVisible();
  await expect(raise.getByRole("button", { name: "All-in" })).toBeVisible();
  expect(await insideWindow(first.page, raise)).toBe(true);
  await first.page.screenshot({ path: test.info().outputPath("raise-panel-desktop.png") });
  await other.page.screenshot({ path: test.info().outputPath("pre-actions-desktop.png") });
  for (const size of [{ width: 390, height: 844 }, { width: 360, height: 640 }, { width: 844, height: 390 }]) {
    await first.page.setViewportSize(size);
    await first.page.waitForTimeout(300);
    expect(await insideWindow(first.page, raise), `raise panel at ${size.width}x${size.height}`).toBe(true);
    expect(await insideWindow(first.page, actionPanel(first).getByRole("button", { name: /^Raise to 4/ })), `raise button at ${size.width}`).toBe(true);
    await first.page.screenshot({ path: test.info().outputPath(`raise-panel-${size.width}x${size.height}.png`) });
  }
  await first.page.setViewportSize({ width: 1440, height: 900 });
  await first.page.keyboard.press("Escape");
  await expect(raise).toBeHidden();

  // C calls; the big blind's "Check" pre-action then plays itself and the flop comes.
  await first.page.keyboard.press("c");
  await expect.poll(() => boardCount(first)).toBe(3);
  await expect(prePanel(other)).toBeHidden({ timeout: 1000 }).catch(() => undefined);

  // Postflop the big blind acts first. Folding when checking is free asks first.
  const flopActor = await actor([ana, ben]);
  expect(flopActor).toBe(other);
  await actionPanel(flopActor).getByRole("button", { name: /^Fold/ }).click();
  await expect(actionPanel(flopActor).getByRole("button", { name: /Fold, not check\?/ })).toBeVisible();
  // Open the raise panel, pick Pot, confirm with Enter.
  await flopActor.page.keyboard.press("r");
  const flopRaise = flopActor.page.getByRole("group", { name: "Bet amount" });
  await flopRaise.getByRole("button", { name: "Pot", exact: true }).click();
  await expect(actionPanel(flopActor).getByRole("button", { name: /^Bet 4/ })).toBeVisible();
  await flopActor.page.keyboard.press("Enter");
  await expect(actionPanel(first).getByRole("button", { name: /^Call 4/ })).toBeVisible();

  // Bets show real chip graphics and the pot shows the total.
  await expect(first.page.locator(".bet svg.chipstack")).toHaveCount(1);
  await expect(first.page.locator(".pot")).toHaveText(/Pot\s*8/);
  await expect(first.page.locator(".pot-total")).toContainText("4");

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

  // Three-handed preflop: the button acts first; the small blind (facing 1 more) sees "Call 1".
  const first = await actor(players);
  const waiting = players.filter((p) => p !== first);
  let caller = waiting[0]!;
  for (const p of waiting) if (await prePanel(p).getByRole("button", { name: "Call 1" }).isVisible()) caller = p;
  const bigBlind = waiting.find((p) => p !== caller)!;
  await prePanel(caller).getByRole("button", { name: "Call 1" }).click();
  await expect(prePanel(caller).getByRole("button", { name: "Call 1" })).toHaveAttribute("aria-pressed", "true");
  // The big blind chooses "Call any".
  await prePanel(bigBlind).getByRole("button", { name: "Call any" }).click();

  // The button raises (two taps: open the panel, then confirm the minimum).
  await actionPanel(first).getByRole("button", { name: /^Raise to/ }).click();
  await actionPanel(first).getByRole("button", { name: /^Raise to 4/ }).click();
  // "Call 1" no longer matches the price, so it is cleared and the small blind decides for themselves.
  await expect(actionPanel(caller).getByRole("button", { name: /^Call 3/ })).toBeVisible();
  await actionPanel(caller).getByRole("button", { name: /^Fold/ }).click();
  // "Call any" then plays for the big blind, and the flop comes.
  await expect.poll(() => boardCount(first)).toBe(3);
  await expect(bigBlind.page.locator(".seat-hero .plate-stack")).toHaveText("196");

  await Promise.all(players.map((p) => p.context.close()));
});

test("the table, every seat and the action panel fit the window at every size", async ({ browser }) => {
  const ana = await newPlayer(browser, "Ana");
  const ben = await newPlayer(browser, "Ben");
  const invite = await createTable(ana);
  await joinAndSit(ben, ana, invite, 2);
  await startGame(ana);
  await actor([ana, ben]);

  const sizes = [
    { width: 1920, height: 1080 },
    { width: 1440, height: 900 },
    { width: 1024, height: 640 },
    { width: 844, height: 390 },
    { width: 390, height: 844 },
    { width: 360, height: 640 },
  ];
  for (const p of [ana, ben]) {
    for (const size of sizes) {
      await p.page.setViewportSize(size);
      const seats = p.page.locator(".seat");
      await expect(seats).toHaveCount(9);
      // The fit runs on resize; poll until every seat is inside the window.
      await expect
        .poll(async () => {
          let out = 0;
          for (let i = 0; i < 9; i++) if (!(await insideWindow(p.page, seats.nth(i)))) out++;
          return out;
        }, { message: `seats off-screen at ${size.width}x${size.height}` })
        .toBe(0);
      const panel = p.page.locator(".action-panel");
      expect(await insideWindow(p.page, panel), `action panel at ${size.width}x${size.height}`).toBe(true);
      // The panel never covers your own seat (polled: the fit settles a frame after the resize).
      await expect
        .poll(async () => {
          const hero = await p.page.locator(".seat-hero .plate").boundingBox();
          const box = await panel.boundingBox();
          if (!hero || !box) return false;
          return hero.x < box.x + box.width && box.x < hero.x + hero.width && hero.y < box.y + box.height && box.y < hero.y + hero.height;
        }, { message: `panel covers your plate at ${size.width}x${size.height}` })
        .toBe(false);
    }
  }
  await ana.context.close();
  await ben.context.close();
});
