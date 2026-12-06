// Table motion never holds up the game (ADR 0004): with animations on, a player acts the moment their turn arrives,
// while the deal, the bets, the gather and the board are still animating, and the server takes the action at once.
import { expect, test, type Page } from "@playwright/test";
import { actionPanel, actor, boardCount, closePlayers, createTable, joinAndSit, newPlayer, startGame, type Player } from "./helpers";

test.afterEach(closePlayers);

/** True while something on the table is mid-animation: a chip or card in flight, or a board card dealing in. */
async function animating(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const flying = Array.from(document.querySelectorAll<HTMLElement>(".t-flight")).some((el) => Number(getComputedStyle(el).opacity) > 0.01);
    const dealing = Array.from(document.querySelectorAll<HTMLElement>('[data-testid="board"] .c-card')).some((el) => el.style.transform !== "" || el.style.opacity !== "");
    return flying || dealing;
  });
}

/**
 * Acts as soon as the button is there, and checks the click needed no waiting and the server took it at once
 * (`accepted` waits for the server's next state, the turn passing on or the next street, within 2.5 s).
 */
async function actNow(p: Player, name: RegExp, accepted: () => Promise<void>): Promise<{ animatingAtClick: boolean }> {
  const button = actionPanel(p).getByRole("button", { name });
  await expect(button).toBeEnabled();
  const animatingAtClick = await animating(p.page);
  const t0 = Date.now();
  // Playwright's actionability checks (visible, enabled, stable, receives events) with a short limit: if anything
  // (an overlay, a moving target, a disabled state) made input wait for the animation, this trial would time out.
  // A trial click does not include Playwright's own wait after a real click, which a slow runner can stretch.
  await button.click({ trial: true, timeout: 400 });
  await button.click();
  await accepted();
  expect(Date.now() - t0).toBeLessThan(2_500);
  return { animatingAtClick };
}

test("input never waits on an animation: acting during the deal, the bets, the gather and the board", async ({ browser }) => {
  test.setTimeout(90_000);
  const ana = await newPlayer(browser, "Ana");
  const ben = await newPlayer(browser, "Ben");
  // Animations on (the default is Normal unless the system asks for reduced motion).
  for (const p of [ana, ben]) await p.context.addInitScript(() => localStorage.setItem("vegas.prefs.v1", JSON.stringify({ animation: "normal" })));
  const invite = await createTable(ana);
  await joinAndSit(ben, ana, invite, 2);
  await startGame(ana);
  const players = [ana, ben];

  // Preflop: the deal and the blinds are still flying when the small blind's buttons appear.
  const first = await actor(players);
  const pre = await actNow(first, /^Call /, () => expect(actionPanel(first)).toBeHidden({ timeout: 2_500 }));

  // The big blind checks; the bets gather into the pot and the flop deals in.
  // (Heads-up the big blind also acts first on the flop, so here the server's answer is the flop itself.)
  const second = await actor(players);
  await actNow(second, /^Check$/, () => expect.poll(() => boardCount(second), { timeout: 2_500 }).toBe(3));

  // Flop: the first player acts while the gather and the board deal are still animating.
  const flopActor = await actor(players);
  const flop = await actNow(flopActor, /^Check$/, () => expect(actionPanel(flopActor)).toBeHidden({ timeout: 2_500 }));

  // At least one of the two quick actions really happened mid-animation (the deal, the gather or the flop).
  expect(pre.animatingAtClick || flop.animatingAtClick).toBe(true);
});
