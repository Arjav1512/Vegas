// Shared steps for the end-to-end tests: each player is a separate browser context (its own tab identity).
import { expect, type Browser, type BrowserContext, type Locator, type Page } from "@playwright/test";

export interface Player {
  readonly name: string;
  readonly context: BrowserContext;
  readonly page: Page;
}

/** Every player context opened by a test, closed after it (closePlayers) so pages never pile up in a worker. */
const openContexts = new Set<BrowserContext>();

export async function closePlayers(): Promise<void> {
  await Promise.all([...openContexts].map((c) => c.close().catch(() => undefined)));
  openContexts.clear();
}

export async function newPlayer(browser: Browser, name: string, viewport = { width: 1440, height: 900 }, options: { baseURL?: string } = {}): Promise<Player> {
  const context = await browser.newContext({ viewport, ...options });
  openContexts.add(context);
  const page = await context.newPage();
  return { name, context, page };
}

/** The host creates a table and takes seat 1. Returns the invite URL. */
export async function createTable(host: Player, opts: { seat?: number; tableName?: string; game?: string } = {}): Promise<string> {
  const { page } = host;
  await page.goto("/new");
  await page.getByLabel("Table name").fill(opts.tableName ?? "E2E game");
  await page.getByLabel("Your name").fill(host.name);
  // Create table starts with three house rules on; the tests start from none and turn on what they need.
  const rules = page.getByRole("group", { name: "House rules" });
  const on = rules.getByRole("button", { pressed: true });
  while ((await on.count()) > 0) await on.first().click();
  await expect(rules.getByRole("button", { pressed: true })).toHaveCount(0);
  if (opts.game) await page.getByRole("radiogroup", { name: "Game" }).getByRole("radio", { name: opts.game }).click();
  await page.getByRole("button", { name: "Create table" }).click();
  await expect(page).toHaveURL(/\/t\/tbl_/);
  await requestSeat(host, opts.seat ?? 1);
  await expect(page.getByTestId("hero")).toBeVisible();
  const invite = await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("vegas.invite."));
    return key ? localStorage.getItem(key) : null;
  });
  if (!invite) throw new Error("no invite path saved for the host");
  return invite;
}

/** Open the seat popover for an empty seat (the console's "Sit in seat N", or the seat itself) and request it. */
export async function requestSeat(p: Player, seat: number, stack?: number): Promise<void> {
  await p.page.getByRole("button", { name: new RegExp(`^(Sit in seat ${seat}|Seat ${seat}, open\\. Sit here)$`) }).first().click();
  const dialog = p.page.getByRole("dialog", { name: `Sit in seat ${seat}` });
  // The phone sheet slides up: a click while it moves can land where the button was (below the screen), which happened
  // in WebKit on a loaded runner (the request was never sent). Act once it has arrived.
  await dialog.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished)));
  await dialog.getByLabel("Your name").fill(p.name);
  if (stack !== undefined) await dialog.getByLabel("Buy-in").fill(String(stack));
  await dialog.getByRole("button", { name: "Request seat" }).click();
  await expect(dialog).toBeHidden();
}

/** A guest opens the invite link, asks for a seat, and the host accepts. */
export async function joinAndSit(guest: Player, host: Player, invite: string, seat: number): Promise<void> {
  await guest.page.goto(invite);
  await expect(guest.page).toHaveURL(/\/t\/tbl_/);
  await requestSeat(guest, seat);
  const ask = host.page.getByRole("alertdialog", { name: `Seat request from ${guest.name}` });
  await expect(ask).toBeVisible();
  await ask.getByRole("button", { name: "Approve" }).click();
  await expect(guest.page.getByTestId("hero")).toBeVisible();
}

export async function startGame(host: Player): Promise<void> {
  await host.page.getByRole("button", { name: /Start game/ }).click();
}

/** The player whose action panel is showing, among the given players (waits through the gap between hands). */
export async function actor(players: readonly Player[], timeoutMs = 25_000): Promise<Player> {
  for (let i = 0; i < timeoutMs / 100; i++) {
    for (const p of players) if (await p.page.getByRole("group", { name: "Your action" }).isVisible()) return p;
    await players[0]!.page.waitForTimeout(100);
  }
  throw new Error("nobody got the action");
}

export function actionPanel(p: Player): Locator {
  return p.page.getByRole("group", { name: "Your action" });
}

export function prePanel(p: Player): Locator {
  return p.page.getByRole("group", { name: /Pre-actions/ });
}

export async function boardCount(p: Player): Promise<number> {
  return p.page.getByTestId("board").getByRole("img").count();
}

/** Your hole cards in the console. */
export function heroCards(p: Player): Locator {
  return p.page.getByTestId("hero-cards").getByRole("img");
}

/** The number of the hand on the table (0 before the first). */
export async function handNumber(p: Player): Promise<number> {
  return Number(await p.page.getByTestId("table").getAttribute("data-hand"));
}

/** True when the element's box lies fully inside the window. */
export async function insideWindow(page: Page, locator: Locator): Promise<boolean> {
  const box = await locator.boundingBox();
  const vp = page.viewportSize()!;
  return Boolean(box && box.x >= -1 && box.y >= -1 && box.x + box.width <= vp.width + 1 && box.y + box.height <= vp.height + 1);
}

/** Checks or calls with whoever is to act until the current hand ends (showdown, or no one left to act). */
export async function checkDown(players: readonly Player[], maxActions = 12): Promise<void> {
  const hand = await handNumber(players[0]!);
  const result = players[0]!.page.getByTestId("result");
  for (let i = 0; i < maxActions; i++) {
    let p: Player;
    try {
      // The next turn or the result, whichever comes: the hands are shown for a moment before the result (pacing), and
      // waiting only for a turn would wait through it into the next hand.
      const next = await Promise.race([actor(players, 10_000), result.waitFor({ state: "visible", timeout: 10_000 }).then(() => null)]);
      if (!next) return;
      p = next;
    } catch {
      return;
    }
    // The pause between hands is shorter than the wait above: never act in the next hand.
    if ((await handNumber(players[0]!)) !== hand) return;
    const panel = actionPanel(p);
    await panel.getByRole("button", { name: /^(Check|Call)/ }).click();
    // The same player may act again on the next street (heads-up), so the panel can reappear at once.
    await panel.waitFor({ state: "hidden", timeout: 1500 }).catch(() => undefined);
    if (await result.isVisible()) return;
  }
}

/**
 * Runs `check` against a float panel (chat, hand log) that may be collapsed to its rail: on desktop it collapses while
 * the acting seat is under it (P11b) and the rail comes and goes as turns change, so a check-then-click can lose the
 * race. Reopens it from the rail until the check passes.
 */
export async function withFloatOpen(page: Page, name: "Chat" | "Hand log", check: (panel: Locator) => Promise<void>): Promise<void> {
  const rail = page.getByRole("button", { name: `Open ${name.toLowerCase()}` });
  const panel = page.getByRole("complementary", { name, exact: true });
  await expect(async () => {
    if (await rail.isVisible()) await rail.click({ timeout: 1_000 });
    await check(panel);
  }).toPass({ timeout: 20_000 });
}
