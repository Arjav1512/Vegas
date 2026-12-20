// Pacing as players see it (owner, 2026-12-20): an all-in, watched frame by frame in both browsers. Nobody is told who
// won (pot, console, seat amounts, outlined cards) while any card of the runout or any shown hand is still face down.
import { expect, test } from "@playwright/test";
import { actionPanel, actor, closePlayers, createTable, joinAndSit, newPlayer, startGame } from "./helpers";

test.afterEach(closePlayers);

interface Seen {
  /** Frames on which a winner was named while a card was missing, face down or still turning. */
  readonly early: string[];
  /** Cards face up before their turn to be dealt: a frame between the new cards and their animation. */
  readonly flashed: string[];
  readonly named: boolean;
  /** The board sizes seen, with how long each stood complete and face up, in ms. */
  readonly stood: Record<number, number>;
  /** Frames on which somebody was lit between an action and the next turn. */
  readonly rested: boolean;
}

test("an all-in: every street is seen, and the winner is named only after the last card is up", { tag: "@webkit" }, async ({ browser }) => {
  const ana = await newPlayer(browser, "Ana");
  const ben = await newPlayer(browser, "Ben", { width: 390, height: 844 });
  const players = [ana, ben];
  const invite = await createTable(ana);
  await joinAndSit(ben, ana, invite, 2);
  for (const p of players)
    await p.page.evaluate(() => {
      const w = window as unknown as { __pace: { early: string[]; flashed: string[]; named: boolean; stood: Record<number, number>; rested: boolean }; __done?: boolean };
      w.__pace = { early: [], flashed: [], named: false, stood: {}, rested: false };
      const seen = w.__pace;
      let last = performance.now();
      let until = Infinity;
      const down = new Set<string>();
      const upFirst = new Set<string>();
      const faceUp = (c: Element) => {
        const cover = c.querySelector(".c-card__cover");
        return (!cover || Number(getComputedStyle(cover).opacity) < 0.01) && Number(getComputedStyle(c).opacity) > 0.99 && !/scaleX?\(0/.test((c as HTMLElement).style.transform);
      };
      const frame = (now: number) => {
        const q = (s: string) => Array.from(document.querySelectorAll<HTMLElement>(s));
        const board = q('[data-testid="board"] .c-card');
        const shown = q('[data-testid^="seat-"] .c-card');
        const up = board.every(faceUp);
        if (board.length >= 3 && up) seen.stood[board.length] = (seen.stood[board.length] ?? 0) + now - last;
        last = now;
        const text = [...q('[data-testid="pot"], .c-console')].map((e) => e.innerText).join(" ");
        const named = /\b(wins?|split pot)\b/i.test(text) || q('[data-testid="board"] .is-lifted, .c-pill--win').length > 0;
        // A card that is face down now was face up before: it flashed.
        for (const c of board) {
          const id = c.getAttribute("data-card")!;
          if (!faceUp(c) && upFirst.has(id) && !down.has(id)) seen.flashed.push(id);
          (faceUp(c) ? upFirst : down).add(id);
        }
        if (named && (board.length < 5 || !up || !shown.every(faceUp))) seen.early.push(`${board.length} board cards${up ? "" : ", turning"}, ${shown.filter((c) => !faceUp(c)).length} hands face down`);
        if (named && !seen.named) until = now + 1000; // the cards turn after the words, if they are late
        seen.named ||= named;
        // Lit without a clock: the table rests on what this player just did.
        seen.rested ||= q(".c-avatar--acting, .c-plate--acting").length > 0 && q(".c-timer-pill").length === 0;
        if (now < until) requestAnimationFrame(frame);
        else w.__done = true;
      };
      requestAnimationFrame(frame);
    });
  await startGame(ana);
  const first = await actor(players);
  await first.page.getByRole("group", { name: "Raise amount" }).getByRole("radio", { name: /^All-in / }).click();
  await actionPanel(first).getByRole("button", { name: /^All-in/ }).click();
  const second = players.find((p) => p !== first)!;
  await actionPanel(second).getByRole("button", { name: /^Call/ }).click();
  const read = (p: typeof ana) => p.page.evaluate(() => (window as unknown as { __pace: Seen }).__pace);
  for (const p of players) {
    await expect.poll(() => p.page.evaluate(() => Boolean((window as unknown as { __done?: boolean }).__done)), { message: `${p.name} sees the result`, timeout: 30_000 }).toBe(true);
    const seen = await read(p);
    expect(seen.early, `${p.name}: the winner was named early`).toEqual([]);
    expect(seen.flashed, `${p.name}: cards shown before they were dealt`).toEqual([]);
    // Each street stood face up long enough to look at (2.5 s a street less its deal; 1.5 s on the river), with room
    // for a slow machine's late frames.
    for (const n of [3, 4, 5]) expect(seen.stood[n], `${p.name}: ${n} cards`).toBeGreaterThan(1000);
  }
  expect((await read(second)).rested, "the player who went all in stayed lit before the turn passed").toBe(true);
});
