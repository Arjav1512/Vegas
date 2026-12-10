// QA-12: on a short phone the console is drawn apart from the table (it keeps its size; the table shrinks), so the
// motion that flies to you must land on your cards in the console, not where the console would be on the full-size
// stage (inside the shrunken table). Watches the deal frame by frame on the guest's phone.
import { expect, test } from "@playwright/test";
import { closePlayers, createTable, joinAndSit, newPlayer, startGame } from "./helpers";

test.afterEach(closePlayers);

const PHONES = [
  { width: 375, height: 600 },
  { width: 360, height: 640 },
  { width: 390, height: 844 },
] as const;

for (const vp of PHONES) {
  test(`${vp.width}x${vp.height}: the card dealt to you flies onto your cards in the console`, { tag: "@webkit" }, async ({ browser }) => {
    const host = await newPlayer(browser, "Ana");
    const guest = await newPlayer(browser, "Ben", vp);
    const invite = await createTable(host);
    await joinAndSit(guest, host, invite, 2);
    // Record where every face-down card in flight is, on each frame, from before the deal.
    await guest.page.evaluate(() => {
      const w = window as unknown as { __cards: [number, number][]; __stop?: boolean };
      w.__cards = [];
      const frame = () => {
        for (const el of Array.from(document.querySelectorAll<HTMLElement>(".t-flight"))) {
          if (!el.querySelector(".t-flight__card") || Number(getComputedStyle(el).opacity) < 0.05) continue;
          const r = el.getBoundingClientRect();
          w.__cards.push([r.left + r.width / 2, r.top + r.height / 2]);
        }
        if (!w.__stop) requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
    await startGame(host);
    const cards = guest.page.getByTestId("hero-cards").locator(".c-hand__cards");
    await expect(cards.locator(".c-card")).toHaveCount(2);
    // The deal is over once nothing is in flight.
    await expect.poll(() => guest.page.locator(".t-flight .t-flight__card").evaluateAll((els) => els.filter((e) => Number(getComputedStyle(e.parentElement!).opacity) > 0.05).length)).toBe(0);
    const samples = await guest.page.evaluate(() => {
      const w = window as unknown as { __cards: [number, number][]; __stop?: boolean };
      w.__stop = true;
      return w.__cards;
    });
    expect(samples.length, "cards were seen in flight").toBeGreaterThan(0);
    const box = (await cards.boundingBox())!;
    const pad = 8;
    const landed = samples.some(([x, y]) => x >= box.x - pad && x <= box.x + box.width + pad && y >= box.y - pad && y <= box.y + box.height + pad);
    const lowest = Math.max(...samples.map(([, y]) => y));
    expect(landed, `a dealt card reaches your cards (${Math.round(box.x)},${Math.round(box.y)} ${Math.round(box.width)}x${Math.round(box.height)}); the lowest card in flight was at y ${Math.round(lowest)}`).toBe(true);
  });
}
