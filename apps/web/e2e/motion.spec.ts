// Table motion never holds up the game (ADR 0004): with animations on, a player acts the moment their turn arrives,
// while the deal, the bets, the gather and the board are still animating, and the server takes the action at once.
import { expect, test } from "@playwright/test";
import { actionPanel, boardCount, closePlayers, createTable, joinAndSit, newPlayer, startGame, type Player } from "./helpers";

test.afterEach(closePlayers);

interface FirstFrame {
  /** The table was animating then (on the button's first three frames): a chip or card waiting to fly or in flight, or a board card dealing in. */
  readonly animating: boolean;
  /** A tap at the button's centre lands on it: nothing covers it. */
  readonly onTop: boolean;
  /** Enabled for pointers: not disabled, not `pointer-events: none`, not inert. */
  readonly enabled: boolean;
  /** Not moving: the same box two animation frames later. */
  readonly still: boolean;
}

/**
 * Starts watching each player's page, frame by frame, for their action button to appear (to be absent, then
 * present and enabled), and describes that first frame from inside the page. Resolves with the player who got it.
 * Start it before the action that leads to the button, so the first frame is never missed.
 *
 * Why inside the page (the cause of this test's flakiness under load, 2026-12-08): it used to find the actor from the
 * test process (polling each page every 100 ms), then ask whether the table was animating, then make a Playwright
 * trial click with a 400 ms limit. Each of those is a round trip to the browser, so on a loaded machine (six workers
 * in parallel) the 400 ms ran out in Playwright's own steps, even after it had found the button visible, enabled and
 * stable (8 of 12 runs; one worker: 12 of 12 passed), and when the checks did pass the animation was often over
 * before the test looked, so the run proved nothing. The page answers both questions on the very frame the button
 * appears, so the machine's speed doesn't matter, and an overlay, a disabled state or a moving target still fails.
 */
function watchFor(players: readonly Player[], label: RegExp): Promise<{ player: Player; frame: FirstFrame }> {
  const token = String(Math.random());
  const watch = (p: Player) =>
    p.page
      .evaluate(
        async ({ source, token }) => {
          const w = window as unknown as { __vegasWatches?: Set<string> };
          const live = (w.__vegasWatches ??= new Set());
          live.add(token);
          const re = new RegExp(source);
          const next = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
          const find = () =>
            Array.from(document.querySelectorAll<HTMLButtonElement>('[role="group"][aria-label="Your action"] button')).find(
              (b) => !b.disabled && re.test((b.getAttribute("aria-label") ?? b.querySelector(".c-act__label")?.textContent ?? "").trim()),
            );
          // Absent first (a button still showing from the previous action doesn't count), then the first frame it is there.
          while (find()) {
            if (!live.has(token)) return null;
            await next();
          }
          let el = find();
          while (!el) {
            if (!live.has(token)) return null; // another page got the action
            await next();
            el = find();
          }
          live.delete(token);
          // A sprite is part of the animation while it waits for its turn (the deal is staggered: no inline opacity
          // yet, so the stylesheet keeps it hidden) or flies (GSAP set it visible); it is over once GSAP faded it out.
          const animating = () =>
            Array.from(document.querySelectorAll<HTMLElement>(".t-flight")).some((x) => x.style.opacity === "" || Number(getComputedStyle(x).opacity) > 0.01) ||
            Array.from(document.querySelectorAll<HTMLElement>('[data-testid="board"] .c-card')).some((x) => x.style.transform !== "" || x.style.opacity !== "");
          // The button and its snapshot's animation can be a frame apart (the plan is set in an effect after the
          // snapshot renders), so the animation is sampled on the same three frames as the button.
          let moving = animating();
          const before = el.getBoundingClientRect();
          await next();
          moving ||= animating();
          await next();
          moving ||= animating();
          const box = el.getBoundingClientRect();
          const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
          return {
            animating: moving,
            onTop: hit !== null && (hit === el || el.contains(hit)),
            enabled: !el.disabled && getComputedStyle(el).pointerEvents !== "none" && el.closest("[inert]") === null,
            still: before.x === box.x && before.y === box.y && before.width === box.width && before.height === box.height,
          };
        },
        { source: label.source, token },
      )
      .then((frame) => (frame ? { player: p, frame } : new Promise<never>(() => {})));
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Error(`nobody got a ${label} button`)), 25_000)));
  return Promise.race([...players.map(watch), timeout]).finally(async () => {
    clearTimeout(timer);
    // Stop the other pages' watchers.
    await Promise.all(players.map((p) => p.page.evaluate((t) => (window as unknown as { __vegasWatches?: Set<string> }).__vegasWatches?.delete(t), token).catch(() => undefined)));
  });
}

/**
 * The player who got the action acts as soon as the button is there: on its first frame the button must be ready
 * (on top, enabled, still) while the table may still be animating, and the server must take the action at once
 * (`accepted` waits for the server's next state, the turn passing on or the next street, within 2.5 s).
 */
async function actNow(found: { player: Player; frame: FirstFrame }, label: RegExp, accepted: (p: Player) => Promise<void>): Promise<{ player: Player; animating: boolean }> {
  const { player, frame } = found;
  expect({ onTop: frame.onTop, enabled: frame.enabled, still: frame.still }).toEqual({ onTop: true, enabled: true, still: true });
  const t0 = Date.now();
  await actionPanel(player).getByRole("button", { name: label }).click();
  await accepted(player);
  expect(Date.now() - t0).toBeLessThan(2_500);
  return { player, animating: frame.animating };
}

test("input never waits on an animation: acting during the deal, the bets, the gather and the board", async ({ browser }) => {
  test.setTimeout(90_000);
  const ana = await newPlayer(browser, "Ana");
  const ben = await newPlayer(browser, "Ben");
  // Animations on (the default is Normal unless the system asks for reduced motion).
  for (const p of [ana, ben]) await p.context.addInitScript(() => localStorage.setItem("vegas.prefs.v1", JSON.stringify({ animation: "normal" })));
  const invite = await createTable(ana);
  await joinAndSit(ben, ana, invite, 2);
  const players = [ana, ben];
  // Each watcher starts before the action that leads to its button.
  const preflop = watchFor(players, /^Call /);
  await startGame(ana);

  // Preflop: the deal and the blinds are still flying when the small blind's buttons appear.
  const smallBlind = await preflop;
  const bigBlind = watchFor(players, /^Check$/);
  const pre = await actNow(smallBlind, /^Call /, (p) => expect(actionPanel(p)).toBeHidden({ timeout: 2_500 }));

  // The big blind checks; the bets gather into the pot and the flop deals in. The flop watcher starts once the big
  // blind's preflop Check is showing, so it waits for that button to go and the flop's to come.
  // (Heads-up the big blind also acts first on the flop, so here the server's answer is the flop itself.)
  const check = await bigBlind;
  const flopFirst = watchFor(players, /^Check$/);
  await actNow(check, /^Check$/, (p) => expect.poll(() => boardCount(p), { timeout: 2_500 }).toBe(3));

  // Flop: the first player acts while the gather and the board deal are still animating.
  const flop = await actNow(await flopFirst, /^Check$/, (p) => expect(actionPanel(p)).toBeHidden({ timeout: 2_500 }));

  // At least one of the two quick actions really happened mid-animation (the deal, the gather or the flop).
  expect(pre.animating || flop.animating).toBe(true);
});
