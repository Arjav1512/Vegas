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

const standingsRow = (page: Page, name: string) => page.getByRole("table", { name: "Final standings" }).getByRole("row").filter({ has: page.getByRole("rowheader", { name: new RegExp(`^${name}`) }) });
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
  const add = ben.page.getByRole("dialog", { name: "Add chips" });
  await add.getByLabel("Amount", { exact: true }).fill("100");
  await add.getByRole("button", { name: "Add 100", exact: true }).click();
  // P7: buy-in (with chips added) and stack.
  await expect(ledgerRow(cat.page, "Ben").getByRole("cell").nth(0)).toHaveText("300");
  await expect(ledgerRow(cat.page, "Ben").getByRole("cell").nth(1)).toHaveText("300");

  // Timeline and CSV, while the session runs (once it ends the results page replaces the table and this sheet).
  await sheet.getByRole("tab", { name: "Timeline" }).click();
  const timeline = sheet.getByRole("list", { name: "Timeline" });
  await expect(timeline).toContainText("Ben added chips");
  await expect(timeline).toContainText("Ana sat in seat 1 · buy-in 200");
  // P8 filters (NEW): Seats shows who sat; Hands shows no buy-ins.
  await sheet.getByRole("radio", { name: "Hands" }).click();
  await expect(timeline).not.toContainText("buy-in");
  await sheet.getByRole("radio", { name: "All" }).click();
  const [download] = await Promise.all([cat.page.waitForEvent("download"), sheet.getByRole("button", { name: "Export CSV" }).click()]);
  expect(download.suggestedFilename()).toMatch(/^vegas-ledger-e2e-game-\d{4}-\d{2}-\d{2}\.csv$/);
  const csv = await readFile((await download.path())!, "utf8");
  expect(csv).toContain("Player,Buy-in,Rebuys,Rebuy chips,Adjustments,Cash-out,Stack,Net");
  expect(csv).toMatch(/\r\nTotal,400,1,100,0,\d+,\d+,0\r\n/);
  await sheet.getByRole("tab", { name: "Players" }).click();

  // Hand 1: the button folds its small blind.
  await startGame(ana);
  const first = await actor([ana, ben]);
  await actionPanel(first).getByRole("button", { name: /^Fold/ }).click();
  await expect.poll(() => handNumber(ana), { timeout: 20_000 }).toBe(2);
  // The hand-1 result reached Cat's open ledger: Ana either lost her small blind or won Ben's.
  await expect(ledgerRow(cat.page, "Ana").getByRole("cell").nth(1)).not.toHaveText("200");
  await expect(cat.page.getByTestId("ledger-total-net")).toHaveText("0");
  await sheet.getByRole("button", { name: "Close" }).click();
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

  // After the session ends (E7): the results page with final standings and the settle-up (Ana lost 1 + 2 to Ben).
  await expect(ana.page.getByRole("heading", { name: "E2E game is over" })).toBeVisible({ timeout: 20_000 });
  const settle = ana.page.getByRole("list", { name: "Settle up" });
  await expect(settle.getByRole("listitem")).toHaveCount(1);
  await expect(settle).toContainText("You pay Ben3");
  // Mark paid (NEW): shared with everyone.
  await settle.getByRole("button", { name: /^Mark paid/ }).click();
  await expect(settle.getByRole("button", { name: /^Paid/ })).toBeVisible();
  await expect(standingsRow(ana.page, "You").getByRole("cell").last()).toHaveText("−3");
  await expect(standingsRow(ana.page, "Ben").getByRole("cell").last()).toHaveText("+3");
  // Verify a hand ships later with the provably fair shuffle: disabled.
  await expect(ana.page.getByRole("button", { name: "Verify a hand" })).toBeDisabled();
  await ana.page.screenshot({ path: test.info().outputPath("final-ledger.png") });

  // Everyone else sees the same final ledger.
  const catSettle = cat.page.getByRole("list", { name: "Settle up" });
  await expect(catSettle).toContainText("Ana pays Ben3", { timeout: 20_000 });
  await expect(catSettle.getByRole("button", { name: /^Paid/ })).toBeVisible(); // marked by Ana, seen by Cat

  // Start a new table with these settings (NEW): Create table starts from this table's settings.
  await ana.page.getByRole("button", { name: "Start a new table with these settings" }).click();
  await expect(ana.page).toHaveURL(/\/new$/);
  await expect(ana.page.getByLabel("Table name")).toHaveValue("E2E game");
  await expect(ana.page.getByLabel("Your name")).toHaveValue("Ana");
});
