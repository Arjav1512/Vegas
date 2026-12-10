// QA-12 (owner, 2026-12-10): on a short iPhone screen every target in your console stays at least 44 x 44 pt.
// Safari leaves 390 x 664 for the page on an iPhone 13-15 (toolbar shown), and 375 x 600 is shorter still (iPhone SE
// class). The dev screens with ?fit size the stage to the real window exactly as the table does (useStage), so these
// measure what a player gets: the action buttons, pre-actions, bet-size presets, the −/+ steppers and the time bank.
// Tagged @webkit: iPhones play in WebKit.
import { expect, test } from "@playwright/test";

const VIEWPORTS = [
  { width: 390, height: 664 },
  { width: 375, height: 600 },
] as const;

// Your turn (NLHE with five presets, PLO with four, PLO facing all-in), pre-actions (checked to you, facing a bet,
// a bomb pot), the Pineapple discard and the run-it-twice vote.
const SCREENS = ["V1cNLHETurn", "V1PLOTurn", "V1bPLOAllIn", "S6PreActions", "S6bPreActionsBet", "H7BombPot", "V3PineappleDiscard", "H3RunItTwiceVote"] as const;

const MIN = 44;

for (const vp of VIEWPORTS) {
  test.describe(`${vp.width}x${vp.height}`, () => {
    test.use({ viewport: vp, hasTouch: true, deviceScaleFactor: 3 });
    for (const screen of SCREENS) {
      test(`${screen}: every console target is at least 44 x 44 pt`, { tag: "@webkit" }, async ({ page }) => {
        await page.goto(`/dev/screen/${screen}?fit`);
        const hero = page.getByTestId("hero");
        await expect(hero.getByRole("button").first()).toBeVisible();
        const targets = await hero.locator("button").evaluateAll((els) =>
          els
            .map((el) => {
              const r = el.getBoundingClientRect();
              const name = (el.getAttribute("aria-label") ?? el.textContent ?? "").replace(/\s+/g, " ").trim();
              return { name, w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10 };
            })
            .filter((t) => t.w > 0 && t.h > 0),
        );
        expect(targets.length).toBeGreaterThan(0);
        const small = targets.filter((t) => t.w < MIN || t.h < MIN).map((t) => `${t.name} ${t.w}x${t.h}`);
        expect(small, `targets under ${MIN} pt`).toEqual([]);
        // The console is on screen in full: nothing hidden under the window's bottom edge.
        const box = (await hero.boundingBox())!;
        expect(box.y + box.height).toBeLessThanOrEqual(vp.height);
      });
    }
  });
}
