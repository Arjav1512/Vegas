// Text on the table keeps WCAG AA contrast in every theme (owner, 2026-12-20). axe-core can't judge text over gradients,
// and names cross the rail, so this measures the pixels: the text's colour against what is really drawn behind it.
import { expect, test, type Page } from "@playwright/test";

const TEXT = ".c-pot__label, .c-pot__amount, .c-pot__hand, .c-seat__name, .c-seat__stack, .c-plate__name, .c-plate__stack, .c-bet__amount, .c-avatar__initials, .c-board__overline, .c-board__tag, .c-board__winner, .t-felt-note";

interface Measured {
  readonly what: string;
  readonly ratio: number;
}

/** Each text's lowest contrast: its colour against the darkest and brightest tenth of the pixels behind it. */
async function measure(page: Page): Promise<Measured[]> {
  await page.evaluate(() => document.fonts.ready);
  const items = await page.evaluate((sel) => {
    const out: { what: string; color: string; x: number; y: number; w: number; h: number }[] = [];
    for (const el of Array.from(document.querySelectorAll<HTMLElement>(sel))) {
      let opacity = 1;
      for (let e: Element | null = el; e; e = e.parentElement) opacity *= Number(getComputedStyle(e).opacity);
      if (opacity < 0.95) continue; // a folded or away player's dimmed avatar (foundations §7)
      const range = document.createRange();
      range.selectNodeContents(el);
      const [t, r] = [range.getBoundingClientRect(), el.getBoundingClientRect()];
      const [l, top] = [Math.max(t.left, r.left, 0), Math.max(t.top, r.top, 0)];
      const [w, h] = [Math.min(t.right, r.right, innerWidth) - l, Math.min(t.bottom, r.bottom, innerHeight) - top];
      if (w < 2 || h < 2) continue;
      out.push({ what: `${el.className.split(" ")[0]} "${el.innerText.trim().slice(0, 16)}"`, color: getComputedStyle(el).color, x: l, y: top, w, h });
    }
    return out;
  }, TEXT);
  await page.addStyleTag({ content: `${TEXT} { -webkit-text-fill-color: transparent !important; text-shadow: none !important; }` });
  const png = (await page.screenshot({ scale: "css" })).toString("base64");
  return page.evaluate(
    async ({ png, items }) => {
      const im = new Image();
      im.src = `data:image/png;base64,${png}`;
      await im.decode();
      const canvas = document.createElement("canvas");
      [canvas.width, canvas.height] = [im.width, im.height];
      const g = canvas.getContext("2d", { willReadFrequently: true })!;
      g.drawImage(im, 0, 0);
      const lum = (r: number, gr: number, b: number) => {
        const [x, y, z] = [r, gr, b].map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
        return 0.2126 * x! + 0.7152 * y! + 0.0722 * z!;
      };
      return items.map((it) => {
        const [r, gr, b] = it.color.match(/[\d.]+/g)!.map(Number);
        const text = lum(r!, gr!, b!);
        const d = g.getImageData(it.x, it.y, it.w, it.h).data;
        const behind: number[] = [];
        for (let i = 0; i < d.length; i += 4) behind.push(lum(d[i]!, d[i + 1]!, d[i + 2]!));
        behind.sort((a, c) => a - c);
        const at = (q: number) => behind[Math.min(behind.length - 1, Math.floor(behind.length * q))]!;
        const ratio = Math.min(...[at(0.05), at(0.95)].map((l) => (Math.max(text, l) + 0.05) / (Math.min(text, l) + 0.05)));
        return { what: it.what, ratio: Math.round(ratio * 10) / 10 };
      });
    },
    { png, items },
  );
}

for (const theme of ["jade", "oxblood", "ink", "carbon"]) {
  for (const [frame, viewport] of [
    ["desktop", { width: 1440, height: 900 }],
    ["phone", { width: 390, height: 844 }],
  ] as const) {
    test(`${theme} ${frame}: every text on the table reads at 4.5 to 1 or better`, async ({ page }) => {
      await page.setViewportSize(viewport);
      const low: string[] = [];
      let seen = 0;
      // Bets and a timer; a win; folded and away seats in every place; two boards; run it twice; the waiting room.
      for (const screen of ["B2Bets", "B2Win", "H1Showdown", "H2SplitPot", "H4RunItTwiceResult", "V4DoubleBoardOmaha", "H7BombPot", "S4WaitingHost", "Layout?seats=9&state=bets&acting=3&bet=12500"]) {
        await page.goto(`/dev/screen/${screen}${screen.includes("?") ? "&" : "?"}frame=${frame}&theme=${theme}`);
        await expect(page.getByTestId("table")).toBeVisible();
        for (const m of await measure(page)) {
          seen += 1;
          if (m.ratio < 4.5) low.push(`${screen}: ${m.what} ${m.ratio}`);
        }
      }
      expect(seen).toBeGreaterThan(80);
      expect(low).toEqual([]);
    });
  }
}
