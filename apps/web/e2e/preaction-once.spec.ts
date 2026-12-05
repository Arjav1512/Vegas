// A pre-action fires exactly once per turn, in the development setup (React StrictMode runs mount effects twice there)
// and in a production build (vite build + vite preview). Counts the ACTION messages the browser actually sends.
import { expect, test, type Page } from "@playwright/test";
import { PROD_WEB_PORT } from "../playwright.config";
import { actionPanel, actor, boardCount, createTable, joinAndSit, newPlayer, prePanel, startGame, closePlayers } from "./helpers";

// Close every player opened by the test, so stale table pages never slow the next one.
test.afterEach(closePlayers);

/** Records every ACTION intent this page sends over its WebSocket. */
function countActions(page: Page): { readonly sent: Array<{ action: string; handNumber: number }> } {
  const log = { sent: [] as Array<{ action: string; handNumber: number }> };
  page.on("websocket", (ws) =>
    ws.on("framesent", (f) => {
      try {
        const msg = JSON.parse(String(f.payload)) as { type?: string; action?: string; handNumber?: number };
        if (msg.type === "ACTION") log.sent.push({ action: msg.action!, handNumber: msg.handNumber! });
      } catch {
        // not JSON
      }
    }),
  );
  return log;
}

for (const [build, baseURL] of [
  ["development (StrictMode)", undefined],
  ["production build", `http://localhost:${PROD_WEB_PORT}`],
] as const) {
  test(`a pre-action plays exactly once per turn: ${build}`, async ({ browser }) => {
    const ctx = baseURL ? { baseURL } : {};
    const ana = await newPlayer(browser, "Ana", undefined, ctx);
    const ben = await newPlayer(browser, "Ben", undefined, ctx);
    const anaSent = countActions(ana.page);
    const benSent = countActions(ben.page);
    const invite = await createTable(ana);
    await joinAndSit(ben, ana, invite, 2);
    await startGame(ana);

    // Heads-up preflop: the button acts first; the big blind picks "Check" while waiting.
    const first = await actor([ana, ben]);
    const bigBlind = first === ana ? ben : ana;
    const bbSent = bigBlind === ana ? anaSent : benSent;
    await prePanel(bigBlind).getByRole("button", { name: "Check", exact: true }).click();
    await actionPanel(first).getByRole("button", { name: "Call 1" }).click();

    // The big blind's pre-action checks for them: one ACTION, and the flop comes with the big blind to act.
    await expect.poll(() => boardCount(first)).toBe(3);
    await expect(actionPanel(bigBlind)).toBeVisible();
    await bigBlind.page.waitForTimeout(500); // any duplicate send would arrive in this window
    expect(bbSent.sent).toEqual([{ action: "CHECK", handNumber: 1 }]);
    await expect(actionPanel(bigBlind).getByRole("button", { name: "Check" })).toBeVisible();

    await ana.context.close();
    await ben.context.close();
  });
}
