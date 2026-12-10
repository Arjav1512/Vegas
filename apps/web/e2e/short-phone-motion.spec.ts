// QA-12: on a short phone the console is drawn apart from the table (it keeps its size; the table shrinks), so the
// motion that flies to you must land on your cards in the console, not where the console would be on the full-size
// stage (inside the shrunken table). Reads where each flight lands as it is created (data-to, % of the table stage):
// on a loaded runner the next snapshot can finish a flight before the browser paints a frame of it.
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
    // Every card flight's landing point, in window pixels, as soon as it is added.
    await guest.page.evaluate(() => {
      const w = window as unknown as { __lands: [number, number][] };
      w.__lands = [];
      new MutationObserver((records) => {
        for (const r of records)
          for (const n of Array.from(r.addedNodes)) {
            if (!(n instanceof HTMLElement)) continue;
            for (const el of [n, ...Array.from(n.querySelectorAll<HTMLElement>(".t-flight"))]) {
              if (!el.matches(".t-flight[data-kind=card]")) continue;
              const stage = el.closest(".t-flights")!.getBoundingClientRect();
              const [x, y] = el.dataset.to!.split(",").map(Number);
              w.__lands.push([stage.left + (x! / 100) * stage.width, stage.top + (y! / 100) * stage.height]);
            }
          }
      }).observe(document.body, { childList: true, subtree: true });
    });
    await startGame(host);
    const cards = guest.page.getByTestId("hero-cards").locator(".c-hand__cards");
    await expect(cards.locator(".c-card")).toHaveCount(2);
    // The flights are planned from the same snapshot, in the commit after it: wait for them rather than read at once.
    const read = () => guest.page.evaluate(() => (window as unknown as { __lands: [number, number][] }).__lands);
    await expect.poll(async () => (await read()).length, { message: "the deal was animated" }).toBeGreaterThan(0);
    const lands = await read();
    const box = (await cards.boundingBox())!;
    const pad = 8;
    const onCards = lands.filter(([x, y]) => x >= box.x - pad && x <= box.x + box.width + pad && y >= box.y - pad && y <= box.y + box.height + pad);
    const lowest = Math.max(...lands.map(([, y]) => y));
    expect(onCards.length, `a dealt card lands on your cards (${Math.round(box.x)},${Math.round(box.y)} ${Math.round(box.width)}x${Math.round(box.height)}); the lowest landing was y ${Math.round(lowest)}`).toBeGreaterThan(0);
  });
}
