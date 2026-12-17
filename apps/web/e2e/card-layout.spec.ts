// Cards never cover anything, and nothing covers a card (pilot feedback, 2026-12-17). Every seat position of every
// table size (2 to 9), every game (2, 3 and 4 hole cards), at the desktop size and the phones players use, in each
// moment cards are face up: the all-in runout with bets still out, the showdown with every hand shown and every other
// player winning, run it twice, the 7-2 bounty, and cards shown after a hand without a showdown. The dev screen
// /dev/screen/Layout builds the table; names and stacks are long on purpose.
import { expect, test, type Page } from "@playwright/test";
import { checkDown, closePlayers, createTable, heroCards, joinAndSit, newPlayer, startGame } from "./helpers";

test.afterEach(closePlayers);

const SCREENS = [
  { name: "desktop 1440x900", width: 1440, height: 900, minRank: 32 },
  { name: "laptop 1280x720", width: 1280, height: 720, minRank: 25 },
  { name: "phone 390x844", width: 390, height: 844, minRank: 25 },
  { name: "phone 390x664", width: 390, height: 664, minRank: 18 },
  { name: "phone 360x640", width: 360, height: 640, minRank: 16 },
] as const;
const VARIANTS = ["NLHE", "PIN", "PLO4", "DBO"] as const;
const MOMENTS = [
  { state: "runout" },
  { state: "result" },
  { state: "result", rows: 2 },
  { state: "result", bounty: 1 },
  { state: "folded" },
] as const;

interface Found {
  readonly problems: string[];
  readonly cards: number;
  readonly smallestRank: number;
}

/** Every overlap between a face-up card and anything else on the table, in words. Runs in the page. */
async function overlaps(page: Page): Promise<Found> {
  return page.evaluate(async () => {
    await document.fonts.ready;
    // Let one-off animations reach their end: what stays on the table is what players look at.
    await Promise.all(document.getAnimations().filter((a) => Number.isFinite(Number(a.effect?.getComputedTiming().endTime))).map((a) => a.finished.catch(() => undefined)));
    type Box = { what: string; seat: string; l: number; t: number; r: number; b: number; card: boolean };
    const seatOf = (el: Element) => el.closest('[data-testid^="seat-"]')?.getAttribute("data-testid") ?? (el.closest('[data-testid="hero-cards"]') ? "you" : "table");
    const visible = (el: Element) => {
      for (let e: Element | null = el; e; e = e.parentElement) {
        const s = getComputedStyle(e);
        if (s.visibility === "hidden" || s.display === "none" || Number(s.opacity) === 0) return false;
      }
      return true;
    };
    const boxes: Box[] = [];
    const add = (sel: string, what: string, card = false, text = false) => {
      for (const el of Array.from(document.querySelectorAll(sel))) {
        if (!visible(el)) continue;
        let r = el.getBoundingClientRect();
        if (text) {
          // The drawn text, not its (wider) box: the part of the text inside its line (a font's own line area is taller
          // than its letters, and a clipped name ends at its box).
          const range = document.createRange();
          range.selectNodeContents(el);
          const t = range.getBoundingClientRect();
          const [l, top] = [Math.max(t.left, r.left), Math.max(t.top, r.top)];
          r = new DOMRect(l, top, Math.min(t.right, r.right) - l, Math.min(t.bottom, r.bottom) - top);
        }
        // Only the part on screen counts: cut it to every ancestor that hides its overflow.
        for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) {
          if (getComputedStyle(e).overflowX === "visible") continue;
          const c = e.getBoundingClientRect();
          const [l, top] = [Math.max(r.left, c.left), Math.max(r.top, c.top)];
          r = new DOMRect(l, top, Math.max(0, Math.min(r.right, c.right) - l), Math.max(0, Math.min(r.bottom, c.bottom) - top));
        }
        if (r.width < 1 || r.height < 1) continue;
        boxes.push({ what: what || (el.getAttribute("data-card") ?? ""), seat: seatOf(el), l: r.left, t: r.top, r: r.right, b: r.bottom, card });
      }
    };
    add('[data-testid^="seat-"] .c-card, [data-testid="hero-cards"] .c-card', "", true);
    add('[data-testid="board"] .c-card, [data-testid="board"] .c-slot', "board card");
    add(".c-bet", "bet");
    add(".c-trail__chip, .t-flight", "chip");
    add(".c-seat__name, .c-plate__name", "name", false, true);
    add(".c-seat__stack, .c-plate__stack, .c-hand__stack", "stack", false, true);
    add('[data-testid^="seat-"] .c-pill, .c-hand__pill > *', "amount");
    add(".c-dealer", "dealer button");
    add(".c-pot__label, .c-pot__amount, .c-pot__hand", "pot", false, true);
    add(".c-board__overline, .c-board__winner, .c-board__tag", "board label", false, true);
    add(".t-bounty > *", "bounty");
    add(".c-hand__badge, .c-hand__label, .c-hand__sub", "hand label", false, true);
    add(".t-header", "header");
    const out = new Set<string>();
    const SLACK = 0.75; // rounding of scaled boxes
    boxes.forEach((a, i) => {
      if (!a.card) return;
      boxes.forEach((b, j) => {
        if (i === j || (b.card && j < i)) return;
        const w = Math.min(a.r, b.r) - Math.max(a.l, b.l);
        const h = Math.min(a.b, b.b) - Math.max(a.t, b.t);
        if (w > SLACK && h > SLACK) out.add(`${a.seat} ${a.what} and ${b.seat} ${b.what}: ${w.toFixed(1)}x${h.toFixed(1)}`);
      });
      if (a.l < -SLACK || a.r > innerWidth + SLACK) out.add(`${a.seat} ${a.what} runs off the screen`);
    });
    const ranks = Array.from(document.querySelectorAll('[data-testid^="seat-"] .c-card .c-card__rank')).map((el) => {
      const stage = el.closest(".t-stage") as HTMLElement;
      return parseFloat(getComputedStyle(el).fontSize) * (stage.getBoundingClientRect().width / stage.offsetWidth);
    });
    // A rank wider than its card would spill over the next one.
    for (const el of Array.from(document.querySelectorAll('[data-testid^="seat-"] .c-card'))) {
      const r = el.getBoundingClientRect();
      for (const part of Array.from(el.querySelectorAll(".c-card__rank, .c-card__suit"))) {
        const p = part.getBoundingClientRect();
        if (p.left < r.left - SLACK || p.right > r.right + SLACK) out.add(`${seatOf(el)} ${el.getAttribute("data-card")}: the rank or suit is wider than the card`);
      }
    }
    return { problems: [...out], cards: boxes.filter((b) => b.card).length, smallestRank: ranks.length ? Math.min(...ranks) : Infinity };
  });
}

/** Shows one table: the page loads once per test, then draws each next table in place (dev/screens-main.tsx). */
async function show(page: Page, q: string, motion = true): Promise<void> {
  if (!page.url().includes("/dev/screen/Layout")) {
    await page.goto(`/dev/screen/Layout?fit${motion ? "&motion=normal" : ""}&${q}`);
    await expect(page.getByTestId("table")).toBeVisible();
    return;
  }
  await page.evaluate((x) => (window as unknown as { drawLayout: (query: string) => void }).drawLayout(x), q);
}

const query = (o: Record<string, string | number>) => new URLSearchParams(Object.entries(o).map(([k, v]) => [k, String(v)])).toString();

for (const size of SCREENS) {
  test.describe(size.name, () => {
    test.use({ viewport: { width: size.width, height: size.height } });

    for (const variant of VARIANTS) {
      test(`${variant}: shown cards touch nothing, at every seat of every table size`, async ({ page }) => {
        const failures: string[] = [];
        let smallest = Infinity;
        for (let seats = 2; seats <= 9; seats++) {
          for (const m of MOMENTS) {
            const q = query({ variant, seats, dealer: (seats % 8) + 2 > seats ? 2 : (seats % 8) + 2, ...m });
            await show(page, q);
            const found = await overlaps(page);
            expect(found.cards, q).toBeGreaterThan(2);
            failures.push(...found.problems.map((p) => `${q}: ${p}`));
            smallest = Math.min(smallest, found.smallestRank);
          }
        }
        expect(failures).toEqual([]);
        // Readable from your seat: the smallest rank drawn on any shown card, in points on the screen.
        expect(smallest, "smallest rank on a shown card").toBeGreaterThanOrEqual(size.minRank);
      });
    }

    for (const variant of VARIANTS) {
      test(`${variant}: your own cards never touch your stack or hand label`, async ({ page }) => {
        const failures: string[] = [];
        for (const m of [{ state: "turn" }, { state: "runout" }, { state: "runout", rows: 2 }, { state: "result" }, { state: "result", rows: 2 }, { state: "folded" }]) {
          const q = query({ variant, seats: 2, ...m });
          await show(page, q);
          await expect(page.getByTestId("hero-stack")).toBeVisible();
          failures.push(...(await overlaps(page)).problems.filter((p) => p.startsWith("you")).map((p) => `${q}: ${p}`));
        }
        expect(failures).toEqual([]);
      });
    }
  });
}

/**
 * Whose bet is it? (owner, 2026-12-17) Every bet lies clearly nearest its own seat: any other seat is at least half as
 * far away again, plus 2 px of the table at full size. A seat is everything drawn for it: the phone plate; the avatar or cards, name, stack and
 * pill on desktop. The bets also touch no name, stack, pill, timer, other bet, pot, board card or other seat.
 */
async function strayBets(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    await document.fonts.ready;
    type R = { l: number; t: number; r: number; b: number };
    const rect = (el: Element): R => {
      const r = el.getBoundingClientRect();
      return { l: r.left, t: r.top, r: r.right, b: r.bottom };
    };
    const textRect = (el: Element): R => {
      const range = document.createRange();
      range.selectNodeContents(el);
      const [t, r] = [range.getBoundingClientRect(), el.getBoundingClientRect()];
      return { l: Math.max(t.left, r.left), t: Math.max(t.top, r.top), r: Math.min(t.right, r.right), b: Math.min(t.bottom, r.bottom) };
    };
    const apart = (a: R, b: R) => Math.hypot(Math.max(0, a.l - b.r, b.l - a.r), Math.max(0, a.t - b.b, b.t - a.b));
    const overlap = (a: R, b: R) => Math.min(a.r, b.r) - Math.max(a.l, b.l) > 0.75 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 0.75;
    const seats = new Map<string, R[]>();
    for (const el of Array.from(document.querySelectorAll('[data-testid^="seat-"]'))) {
      const plate = el.querySelector(".c-plate");
      const parts = plate ? [rect(plate)] : [...Array.from(el.querySelectorAll(".c-avatar, .c-back, .c-card, .c-seat__under > *")).map(rect), ...Array.from(el.querySelectorAll(".c-seat__name, .c-seat__stack")).map(textRect)];
      seats.set(el.getAttribute("data-testid")!.slice(5), parts);
    }
    const stage = document.querySelector<HTMLElement>(".t-stage")!;
    const scale = stage.getBoundingClientRect().width / stage.offsetWidth;
    const bets = Array.from(document.querySelectorAll("[data-bet-seat]")).map((el) => ({ seat: el.getAttribute("data-bet-seat")!, r: rect(el.querySelector(".c-bet") ?? el) }));
    const out: string[] = [];
    if (bets.length !== seats.size) out.push(`${bets.length} bets for ${seats.size} seats`);
    const others: [string, R][] = [
      ...Array.from(document.querySelectorAll(".c-seat__name, .c-seat__stack, .c-plate__name, .c-plate__stack, .c-pot__label, .c-pot__amount, .c-board__overline, .c-board__tag")).map((el): [string, R] => [el.textContent ?? "", textRect(el)]),
      ...Array.from(document.querySelectorAll(".c-timer-pill, .c-pill, .c-dealer, [data-testid^=seat-] .c-card, [data-testid=board] .c-card, [data-testid=board] .c-slot, .c-back")).map((el): [string, R] => [el.className, rect(el)]),
    ];
    for (const bet of bets) {
      const near = [...seats].map(([seat, parts]) => ({ seat, d: Math.min(...parts.map((p) => apart(bet.r, p))) }));
      const own = near.find((x) => x.seat === bet.seat)!.d;
      // A bet drawn inside its own plate can't be anyone else's.
      const inside = seats.get(bet.seat)!.some((p) => bet.r.l >= p.l && bet.r.r <= p.r && bet.r.t >= p.t && bet.r.b <= p.b);
      for (const x of near) if (!inside && x.seat !== bet.seat && x.d < own * 1.5 + 2 * scale) out.push(`seat ${bet.seat}'s bet: ${own.toFixed(1)} from its own seat, ${x.d.toFixed(1)} from seat ${x.seat}`);
      for (const [what, r] of others) if (overlap(bet.r, r)) out.push(`seat ${bet.seat}'s bet lies on "${what}"`);
      for (const b of bets) if (b.seat > bet.seat && overlap(bet.r, b.r)) out.push(`the bets of seats ${bet.seat} and ${b.seat} overlap`);
    }
    return out;
  });
}

for (const size of SCREENS) {
  test(`${size.name}: every bet is clearly nearest its own seat`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height });
    const failures: string[] = [];
    for (let seats = 2; seats <= 9; seats++) {
      for (const bet of [2, 125, 12500]) {
        const cases = [
          // The flop with everyone's bet out, each seat to act in turn (its timer stands by its plate).
          ...Array.from({ length: seats - 1 }, (_, i) => ({ state: "bets", acting: i + 2, variant: i % 2 ? "DBO" : "NLHE" })),
          // All in with the cards face up and the bets not yet gathered.
          ...["NLHE", "PLO4", "DBO"].map((variant) => ({ state: "runout", variant })),
        ];
        for (const c of cases) {
          const q = query({ ...c, seats, bet, dealer: (seats % 8) + 2 > seats ? 2 : (seats % 8) + 2 });
          await show(page, q, false);
          failures.push(...(await strayBets(page)).map((p) => `${q}: ${p}`));
        }
      }
    }
    expect(failures).toEqual([]);
  });
}

// The pilot's bug: the chips pushed to the winner flew over the shown cards and then stayed on them until the next hand.
for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 664 }]) {
  test(`${size.width}x${size.height}: in a live hand, chips fly under the cards and none stays behind`, async ({ browser }) => {
    const ana = await newPlayer(browser, "Ana", size);
    const ben = await newPlayer(browser, "Ben", size);
    const invite = await createTable(ana);
    await joinAndSit(ben, ana, invite, 2);
    // Every frame: each visible chip sprite that lies over a face-up card, and which of the two is drawn on top (the
    // table's layers are the children of a stage, ordered by z-index; the phone console is a later stage, on top).
    for (const p of [ana, ben]) await p.page.evaluate(() => {
      const w = window as unknown as { __chips: { seen: number; over: string[]; parked: number } };
      w.__chips = { seen: 0, over: [], parked: 0 };
      const layer = (el: Element) => {
        let e = el;
        while (e.parentElement && !e.parentElement.classList.contains("t-stage")) e = e.parentElement;
        const stages = Array.from(document.querySelectorAll(".t-stage"));
        return stages.indexOf(e.parentElement!) * 1000 + (Number(getComputedStyle(e).zIndex) || 0);
      };
      const tick = () => {
        const chips = Array.from(document.querySelectorAll('.t-flight[data-kind="chips"], .c-trail__chip')).filter((c) => Number(getComputedStyle(c).opacity) > 0.05);
        w.__chips.seen += chips.length;
        w.__chips.parked = chips.length;
        for (const chip of chips) {
          const a = chip.getBoundingClientRect();
          for (const card of Array.from(document.querySelectorAll(".c-card"))) {
            const b = card.getBoundingClientRect();
            if (a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top && layer(chip) >= layer(card)) w.__chips.over.push(card.getAttribute("data-card")!);
          }
        }
        requestAnimationFrame(tick);
      };
      tick();
    });
    await startGame(ana);
    for (const p of [ana, ben]) await expect(heroCards(p)).toHaveCount(2);
    // Not awaited yet: it returns only once the next hand is dealt, and the cards are gone by then.
    const played = checkDown([ana, ben]);
    // The loser may muck, but the winner's cards are always shown: watch the screen that shows the winner's, where the
    // pot is pushed to them.
    const shownTo = (p: typeof ana) => p.page.locator('[data-testid^="seat-"] .c-card');
    await expect.poll(async () => (await shownTo(ana).count()) + (await shownTo(ben).count()), { message: "the winner's cards are shown", timeout: 30_000 }).toBeGreaterThanOrEqual(2);
    const loser = (await shownTo(ana).count()) > 0 ? ana : ben;
    const read = () => loser.page.evaluate(() => (window as unknown as { __chips: { seen: number; over: string[]; parked: number } }).__chips);
    // The pot's chips have landed and gone while the cards are still shown.
    await expect.poll(async () => (await read()).parked, { message: "no chip stays on the table after the pot is paid", timeout: 5_000 }).toBe(0);
    await expect(shownTo(loser)).toHaveCount(2);
    const result = await read();
    expect(result.seen, "chips were animated").toBeGreaterThan(0);
    expect([...new Set(result.over)], "cards a chip was drawn over").toEqual([]);
    await played;
  });
}
