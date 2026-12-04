// Step 2 (game features): the session ledger, live for everyone from the Menu; final ledger and settlement after End session.
import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { actionPanel, actor, createTable, joinAndSit, newPlayer, startGame, handNumber, closePlayers } from "./helpers";

// Close every player opened by the test, so stale table pages never slow the next one.
test.afterEach(closePlayers);

async function openLedger(page: Page) {
  await page.getByRole("button", { name: "Ledger", exact: true }).click();
  return page.getByRole("dialog", { name: /Ledger/ });
}

const ledgerRow = (page: Page, name: string) => page.getByRole("table", { name: "Ledger by player" }).getByRole("row").filter({ has: page.getByRole("rowheader", { name: new RegExp(`^${name}`) }) });

test("ledger: live rows and totals for everyone, timeline, CSV, final ledger and settlement", async ({ browser }) => {
  const ana = await newPlayer(browser, "Ana");
  const ben = await newPlayer(browser, "Ben");
  const cat = await newPlayer(browser, "Cat");
  const invite = await createTable(ana);
  await joinAndSit(ben, ana, invite, 2);
  await cat.page.goto(invite); // Cat watches without a seat
  await expect(cat.page).toHaveURL(/\/t\/tbl_/);

  // A player without a seat sees the live ledger.
  const sheet = await openLedger(cat.page);
  await expect(ledgerRow(cat.page, "Ana")).toContainText("200");
  await expect(ledgerRow(cat.page, "Ben")).toContainText("200");
  await expect(cat.page.getByTestId("ledger-total-net")).toHaveText("0");

  // Ben adds chips from the Menu: Cat's open ledger updates live.
  await ben.page.getByRole("button", { name: "Menu" }).click();
  await ben.page.getByRole("menuitem", { name: "Add chips" }).click();
  await ben.page.getByRole("dialog", { name: "Add chips" }).getByRole("button", { name: "Add chips" }).click();
  await expect(ledgerRow(cat.page, "Ben")).toContainText("1 · 80");
  await expect(ledgerRow(cat.page, "Ben").getByRole("cell").nth(4)).toHaveText("280");

  // Hand 1: the button folds its small blind.
  await startGame(ana);
  const first = await actor([ana, ben]);
  await actionPanel(first).getByRole("button", { name: /^Fold/ }).click();
  await expect.poll(() => handNumber(ana), { timeout: 20_000 }).toBe(2);
  // Hand 2: the new small blind min-raises and the big blind folds. The host ends the session during it.
  const second = await actor([ana, ben]);
  await ana.page.getByRole("button", { name: "Menu" }).click();
  await ana.page.getByRole("menuitem", { name: "End session" }).click();
  await ana.page.getByRole("alertdialog").getByRole("button", { name: "End session" }).click();
  await second.page.keyboard.press("r");
  await second.page.keyboard.press("Enter");
  await expect(actionPanel(second)).toBeHidden();
  const third = await actor([ana, ben]);
  await actionPanel(third).getByRole("button", { name: /^Fold/ }).click();

  // The hand-1 result reached the ledger while it was open (stacks as of the end of the last hand).
  await expect(cat.page.getByTestId("ledger-total-net")).toHaveText("0");

  // Timeline and CSV.
  await sheet.getByRole("tab", { name: "Timeline" }).click();
  await expect(sheet.getByRole("list", { name: "Money timeline" })).toContainText("Ben added 80");
  await expect(sheet.getByRole("list", { name: "Money timeline" })).toContainText("Ana bought in for 200");
  const [download] = await Promise.all([cat.page.waitForEvent("download"), sheet.getByRole("button", { name: "Download CSV" }).click()]);
  expect(download.suggestedFilename()).toMatch(/^vegas-ledger-e2e-game-\d{4}-\d{2}-\d{2}\.csv$/);
  const csv = await readFile((await download.path())!, "utf8");
  expect(csv).toContain("Player,Buy-in,Rebuys,Rebuy chips,Adjustments,Cash-out,Stack,Net");
  expect(csv).toMatch(/\r\nTotal,400,1,80,0,\d+,\d+,0\r\n/);
  await sheet.getByRole("button", { name: "Close" }).click();

  // After the session ends: the final ledger opens on the settlement (Ana lost 1 + 2 to Ben).
  await expect(ana.page.getByRole("heading", { name: "The session has ended" })).toBeVisible({ timeout: 20_000 });
  await ana.page.getByRole("button", { name: "Ledger & settle up" }).click();
  const fin = ana.page.getByRole("dialog", { name: "Final ledger" });
  await expect(fin.getByRole("tab", { name: "Settle up", selected: true })).toBeVisible();
  await expect(fin.getByRole("list", { name: "Settlement" })).toHaveText(["Ana pays Ben 3"]);
  await fin.getByRole("tab", { name: "Players" }).click();
  await expect(ledgerRow(ana.page, "Ana").getByRole("cell").last()).toHaveText("−3");
  await expect(ledgerRow(ana.page, "Ben").getByRole("cell").last()).toHaveText("+3");
  await expect(ana.page.getByTestId("ledger-total-net")).toHaveText("0");
  await ana.page.screenshot({ path: test.info().outputPath("final-ledger.png") });

  // Everyone else sees the same final ledger.
  await expect(cat.page.getByRole("button", { name: "Ledger & settle up" })).toBeVisible();
  await cat.page.getByRole("button", { name: "Ledger & settle up" }).click();
  await expect(cat.page.getByRole("list", { name: "Settlement" })).toHaveText(["Ana pays Ben 3"]);
});
