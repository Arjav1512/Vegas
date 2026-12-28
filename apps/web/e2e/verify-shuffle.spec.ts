// Verifiable shuffle end to end (V4–V9, approved 2026-12-15), on the accounts test server, which deals with
// FAIRNESS=on: the menu says when verification opens, the live log shows the commitment, both browsers mix their own
// seeds into the deck (phase 2), and after the session a guest and the host each verify the hand in the browser (Web
// Crypto) against the reveal, their own seed included, and the proof file passes the standalone script.
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
// @ts-expect-error: a plain .mjs script without types (deliberately independent of the app's code)
import { checkHand } from "../../../scripts/verify-shuffle.mjs";
import { ACCOUNTS_WEB_PORT } from "../playwright.config";
import { actionPanel, actor, closePlayers, createTable, joinAndSit, newPlayer, startGame } from "./helpers";

const BASE = `http://localhost:${ACCOUNTS_WEB_PORT}`;
test.afterEach(closePlayers);

test("a hand dealt from committed seeds (the server's and both players') verifies after the session, for the host and a guest", async ({ browser }) => {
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
  // Before the first hand the menu already says when verification opens, not "Coming later".
  await maya.page.getByRole("button", { name: "Menu" }).click();
  await expect(maya.page.getByRole("menuitem", { name: /Verify shuffle/ })).toContainText("When the session ends");
  await maya.page.keyboard.press("Escape");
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
    await expect(dialog).toContainText("Deck matches its commitment");
    await expect(dialog).not.toContainText("server seed only");
    // Both players' seeds were mixed in, this browser's among them.
    await expect(dialog).toContainText(/3 · Player seeds[0-9a-f]{8}… \+ 1 more · yours ends …[0-9a-f]{4}/);
    await expect(dialog).toContainText("After the session, players who were dealt into a hand can check its shuffle.");
    await expect(dialog.getByRole("img", { name: /Recomputed deck, 52 cards/ })).toBeVisible();
    const download = p.page.waitForEvent("download");
    await dialog.getByRole("button", { name: "Proof file" }).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/^vegas-shuffle-proof-tbl_.*\.json$/);
    // The standalone script accepts the proof: seeds against the commitments this device saw, its own seed included.
    const proof = JSON.parse(readFileSync((await file.path())!, "utf8")) as { reveal: { tableId: string; hands: { hand: number }[] }; mine: { hand: number }[] };
    const mine = proof.mine.find((m) => m.hand === 1);
    expect(mine).toMatchObject({ rounds: [{ seed: expect.stringMatching(/^[0-9a-f]{64}$/), sent: true }] });
    expect(checkHand(proof.reveal.tableId, proof.reveal.hands[0], mine).result).toBe("deck matches");
    await dialog.getByRole("button", { name: "Done" }).click();
    await expect(dialog).toBeHidden();
  }
});

test("a seed lost on the way (A6): its player gets the strong warning, the other one sees a seed missing", async ({ browser }) => {
  // An account of this run's own (the fake accepts any address at walk.example.com).
  const email = `lost-${Date.now().toString(36)}${test.info().workerIndex}${test.info().repeatEachIndex}@walk.example.com`;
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
  // Ben's browser sends its seed, but it never reaches the server.
  let lost = 0;
  await ben.page.routeWebSocket(/\/ws$/, (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((m) => {
      if (typeof m === "string" && m.includes('"SEED_REVEAL"')) lost += 1;
      else server.send(m);
    });
  });
  await joinAndSit(ben, maya, invite, 2);
  await startGame(maya);
  await actionPanel(await actor([maya, ben])).getByRole("button", { name: /^Fold/ }).click();
  expect(lost).toBe(1);
  await maya.page.getByRole("button", { name: "Menu" }).click();
  await maya.page.getByRole("menuitem", { name: "End session" }).click();
  await maya.page.getByRole("alertdialog").getByRole("button", { name: "End session" }).click();
  for (const [p, title, result] of [
    [ben, "Your seed was sent but not used", "deck matches (seed missing: seat 2; YOUR SEED WAS SENT BUT NOT USED)"],
    [maya, "Deck matches · 1 of 2 player seeds missing", "deck matches (seed missing: seat 2)"],
  ] as const) {
    await expect(p.page.getByText("Shuffles are verifiable.")).toBeVisible({ timeout: 30_000 });
    await p.page.getByRole("button", { name: "Verify a hand" }).click();
    const dialog = p.page.getByRole("dialog", { name: /^Verify shuffle · Hand #1 of / });
    await expect(dialog.getByRole("status")).toContainText(title);
    await expect(dialog).not.toContainText("Deck matches its commitment");
    const download = p.page.waitForEvent("download");
    await dialog.getByRole("button", { name: "Proof file" }).click();
    const proof = JSON.parse(readFileSync((await (await download).path())!, "utf8")) as { reveal: { tableId: string; hands: unknown[] }; mine: unknown[] };
    expect(checkHand(proof.reveal.tableId, proof.reveal.hands[0], proof.mine[0]).result).toBe(result);
  }
});
