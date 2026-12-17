// The phone header is two single lines: the table's name and the game (pilot feedback, 2026-12-17: at 360 px
// "Pineapple 1/2 · 2/4 in 8:12" wrapped onto three lines and pushed the name off the top).
import { expect, test } from "@playwright/test";

const CASES = [
  { variant: "PIN" },
  { variant: "PIN", sb: 25 },
  { variant: "PIN", away: 1 },
  { variant: "NLHE", sb: 500 },
  { variant: "PLO4" },
  { variant: "DBO", sb: 500 },
  { variant: "NLHE", name: "Friday night with the whole gang" },
] as const;

for (const width of [360, 375, 390]) {
  test(`${width} px: the table's name and the game stay on one line each, inside the header`, async ({ page }) => {
    await page.setViewportSize({ width, height: 640 });
    for (const c of CASES) {
      const q = new URLSearchParams(Object.entries(c).map(([k, v]) => [k, String(v)])).toString();
      await page.goto(`/dev/screen/Layout?fit&state=turn&seats=6&${q}`);
      const header = page.getByTestId("table-header");
      await expect(header).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      const lines = await header.evaluate((el) => {
        const box = el.getBoundingClientRect();
        return Array.from(el.querySelectorAll<HTMLElement>(".c-header__title, .c-header__sub")).map((x) => {
          const r = x.getBoundingClientRect();
          return { text: x.innerText.replace(/\s+/g, " "), lines: Math.round(r.height / parseFloat(getComputedStyle(x).lineHeight)), inside: r.top >= box.top && r.bottom <= box.bottom, fontSize: parseFloat(getComputedStyle(x).fontSize) };
        });
      });
      expect(lines, q).toHaveLength(2);
      for (const l of lines) expect(l, `${q}: "${l.text}"`).toMatchObject({ lines: 1, inside: true });
      // Never below the type scale's floor.
      expect(Math.min(...lines.map((l) => l.fontSize)), q).toBeGreaterThanOrEqual(12);
      // The game and the blinds are always there in full.
      const blinds = "sb" in c ? `${c.sb}/${2 * c.sb}` : "1/2";
      expect(lines[1]!.text, q).toContain(blinds);
    }
  });
}

test("360 px: Pineapple with rising blinds keeps its countdown", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto("/dev/screen/Layout?fit&state=turn&seats=2&variant=PIN");
  const extra = page.getByTestId("table-header").locator(".c-header__extra");
  await expect(extra).toHaveText("· 2/4 in 8:12");
  // Fully on the line, not cut off under it.
  const [line, part] = [await page.locator(".c-header__sub").boundingBox(), await extra.boundingBox()];
  expect(part!.y + part!.height).toBeLessThanOrEqual(line!.y + line!.height + 1);
});
