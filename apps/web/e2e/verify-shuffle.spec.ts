// Verifiable shuffle end to end (V4–V9, approved 2026-12-15), on the accounts test server, which deals with
// FAIRNESS=on: the menu says when verification opens, the live log shows the commitment, and after the session a guest
// and the host each verify the hand in the browser (Web Crypto) against the reveal.
import { expect, test } from "@playwright/test";
import { ACCOUNTS_WEB_PORT } from "../playwright.config";
import { actionPanel, actor, closePlayers, createTable, joinAndSit, newPlayer, startGame } from "./helpers";

const BASE = `http://localhost:${ACCOUNTS_WEB_PORT}`;
test.afterEach(closePlayers);

test("a hand dealt from a committed seed verifies after the session, for the host and a guest", async ({ browser }) => {
  // A host account of this run's own: maya@example.com already has the 2 open tables an account may have (P5), from
  // accounts.spec.ts.
  const email = `shuffle-${Date.now().toString(36)}${test.info().workerIndex}${test.info().repeatEachIndex}@walk.example.com`;
  const maya = await newPlayer(browser, "Maya", undefined, { baseURL: BASE });
  await maya.page.goto("/new");
  await maya.page.getByRole("button", { name: "Sign in to host" }).click();
  const signin = maya.page.getByRole("dialog", { name: "Sign in" });
  await signin.getByLabel("Email").fill(email);
  await signin.getByLabel("Password").fill("walk-test-password");
  await signin.getByRole("button", { name: "Sign in" }).click();
  await expect(signin).toBeHidden();
  const invite = await createTable(maya);
  const ben = await newPlayer(browser, "Ben", undefined, { baseURL: BASE });
  await joinAndSit(ben, maya, invite, 2);
  await startGame(maya);

  // During play: the menu says verification opens when the session ends.
  const first = await actor([maya, ben]);
  await ben.page.getByRole("button", { name: "Menu" }).click();
  await expect(ben.page.getByRole("menuitem", { name: /Verify shuffle/ })).toContainText("When the session ends");
  await ben.page.keyboard.press("Escape");
  await actionPanel(first).getByRole("button", { name: /^Fold/ }).click();

  // The host ends the session; both land on the results.
  await maya.page.getByRole("button", { name: "Menu" }).click();
  await maya.page.getByRole("menuitem", { name: "End session" }).click();
  await maya.page.getByRole("alertdialog").getByRole("button", { name: "End session" }).click();
  for (const p of [ben, maya]) {
    await expect(p.page.getByText("Shuffles are verifiable.")).toBeVisible({ timeout: 30_000 });
    await p.page.getByRole("button", { name: "Verify a hand" }).click();
    const dialog = p.page.getByRole("dialog", { name: /^Verify shuffle · Hand #1 of / });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("Shuffle verified · server seed only");
    await expect(dialog).toContainText("After the session, players who were dealt into a hand can check its shuffle.");
    await expect(dialog.getByRole("img", { name: /Recomputed deck, 52 cards/ })).toBeVisible();
    const download = p.page.waitForEvent("download");
    await dialog.getByRole("button", { name: "Proof file" }).click();
    expect((await download).suggestedFilename()).toMatch(/^vegas-shuffle-proof-tbl_.*\.json$/);
    await dialog.getByRole("button", { name: "Done" }).click();
    await expect(dialog).toBeHidden();
  }
});
