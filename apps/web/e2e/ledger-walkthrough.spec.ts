// The ledger walkthrough (owner, 2026-12-09): the whole P4 flow with two accounts and a guest, on desktop and phone,
// against the fake Supabase Auth (playwright.config.ts). It replaces the owner's manual test, so every step leaves a
// screenshot (test output folder, `ledger-NN-*.png`).
//
// Maya hosts on desktop, Ben (an account) plays on a phone, Sam is a guest on desktop. The hands are steered so that
// Ben ends up owing both: Ben → Maya is a debt between two accounts, Ben → Sam one between an account and a guest.
import { expect, test, type Page } from "@playwright/test";
import { ACCOUNTS_SERVER_PORT, ACCOUNTS_WEB_PORT } from "../playwright.config";
import { actionPanel, actor, closePlayers, handNumber, newPlayer, requestSeat, startGame, type Player } from "./helpers";

const BASE = `http://localhost:${ACCOUNTS_WEB_PORT}`;
const API = `http://127.0.0.1:${ACCOUNTS_SERVER_PORT}`;
const PHONE = { width: 390, height: 844 };
test.afterEach(closePlayers);

async function signIn(page: Page, email: string, password: string) {
  const dialog = page.getByRole("dialog", { name: "Sign in" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Email").fill(email);
  await dialog.getByLabel("Password").fill(password);
  await dialog.getByRole("button", { name: "Sign in" }).click();
  await expect(dialog).toBeHidden();
}

/** The signed-in account's access token, as supabase-js keeps it (src/account/auth.ts). */
function accessToken(page: Page): Promise<string> {
  return page.evaluate(() => {
    return (JSON.parse(localStorage.getItem("vegas.auth")!) as { access_token: string }).access_token;
  });
}

test("ledger walkthrough: two accounts and a guest, desktop and phone (P4)", async ({ browser }) => {
  test.setTimeout(240_000);
  // Accounts of this run's own (the fake accepts any address at walk.example.com), so parallel runs and the other
  // account tests never see each other's sessions in a lifetime ledger.
  const run = `${Date.now().toString(36)}${test.info().workerIndex}${test.info().repeatEachIndex}`;
  const MAYA = `maya-${run}@walk.example.com`;
  const BEN = `ben-${run}@walk.example.com`;
  let step = 0;
  const shot = async (p: Player, what: string) => {
    step += 1;
    // Let transitions finish (a tab's sliding highlight), so each picture shows the settled screen.
    await p.page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))));
    await p.page.screenshot({ path: test.info().outputPath(`ledger-${String(step).padStart(2, "0")}-${p.name.toLowerCase()}-${what}.png`) });
  };

  // ------------------------------------------------------------ the table: Maya hosts, Ben and Sam join
  const maya = await newPlayer(browser, "Maya", undefined, { baseURL: BASE });
  await maya.page.goto("/new");
  await maya.page.getByLabel("Table name").fill("Walkthrough");
  await maya.page.getByLabel("Your name").fill("Maya");
  const rules = maya.page.getByRole("group", { name: "House rules" });
  const on = rules.getByRole("button", { pressed: true });
  while ((await on.count()) > 0) await on.first().click();
  await maya.page.getByRole("button", { name: "Sign in to host" }).click();
  await signIn(maya.page, MAYA, "walk-test-password");
  await maya.page.getByRole("button", { name: "Create table", exact: true }).click();
  await expect(maya.page).toHaveURL(/\/t\/tbl_/);
  await requestSeat(maya, 1);
  await expect(maya.page.getByTestId("hero")).toBeVisible();
  const invite = await maya.page.evaluate(() => sessionStorage.getItem(Object.keys(sessionStorage).find((k) => k.startsWith("vegas.invite."))!));

  const ben = await newPlayer(browser, "Ben", PHONE, { baseURL: BASE });
  await ben.page.goto("/");
  await ben.page.getByRole("button", { name: "Sign in", exact: true }).click();
  await signIn(ben.page, BEN, "walk-test-password");
  await ben.page.goto(invite!);
  await requestSeat(ben, 2);
  await maya.page.getByRole("alertdialog", { name: "Seat request from Ben" }).getByRole("button", { name: "Approve" }).click();
  await expect(ben.page.getByTestId("hero")).toBeVisible();

  const sam = await newPlayer(browser, "Sam", undefined, { baseURL: BASE });
  await sam.page.goto(invite!);
  await requestSeat(sam, 3);
  await maya.page.getByRole("alertdialog", { name: "Seat request from Sam" }).getByRole("button", { name: "Approve" }).click();
  await expect(sam.page.getByTestId("hero")).toBeVisible();

  // ------------------------------------------------------------ the hands, steered (blinds 1/2, three-handed)
  // Ben folds every time. Of Maya and Sam, whoever is behind raises when it's their turn and the other folds, so
  // every hand goes to the one behind and both end up ahead while Ben loses his blinds. The first to act preflop is
  // the button; the next seats post the blinds. Each hand's result is therefore known in advance.
  const players = [maya, ben, sam];
  const order = ["Maya", "Ben", "Sam"] as const;
  type Name = (typeof order)[number];
  const nets: Record<Name, number> = { Maya: 0, Ben: 0, Sam: 0 };
  const after = (button: Name, winner: Name) => {
    const i = order.indexOf(button);
    const posted: Record<Name, number> = { Maya: 0, Ben: 0, Sam: 0 };
    posted[order[(i + 1) % 3]!] = 1;
    posted[order[(i + 2) % 3]!] = 2;
    const next = { ...nets };
    for (const n of order) if (n !== winner) {
      next[n] -= posted[n];
      next[winner] += posted[n];
    }
    return next;
  };
  const done = (n: Record<Name, number>) => n.Maya > 0 && n.Sam > 0 && n.Ben < 0 && n.Maya !== n.Sam;
  await startGame(maya);
  let ending = false;
  let previewed = false;
  for (let hand = 1; !ending; hand++) {
    expect(hand, "the steering should finish within a few hands").toBeLessThan(12);
    await expect.poll(() => handNumber(maya), { timeout: 30_000 }).toBe(hand);
    const first = await actor(players);
    const winner: Name = nets.Maya < nets.Sam ? "Maya" : "Sam";
    const next = after(first.name as Name, winner);
    if (done(next)) {
      // Read-only preview during play (P9), on the phone, before the last hand: no Record payment anywhere.
      if (!previewed) {
        await ben.page.getByRole("button", { name: "Menu" }).click();
        await ben.page.getByRole("menuitem", { name: "Ledger" }).click();
        const sheet = ben.page.getByRole("dialog", { name: /Ledger/ });
        await sheet.getByRole("tab", { name: "Settle up" }).click();
        await expect(sheet).toContainText("Preview from the stacks so far.");
        await expect(sheet.getByRole("button", { name: /Record payment/ })).toHaveCount(0);
        await shot(ben, "preview-during-play");
        await sheet.getByRole("button", { name: "Close" }).first().click();
        previewed = true;
      }
      // The host ends the session during this hand; it is played out first.
      await maya.page.getByRole("button", { name: "Menu" }).click();
      await maya.page.getByRole("menuitem", { name: "End session" }).click();
      await maya.page.getByRole("alertdialog").getByRole("button", { name: "End session" }).click();
      ending = true;
    }
    if (hand === 1) await shot(maya, "table");
    for (;;) {
      let p: Player;
      try {
        p = await actor(players, 4_000);
      } catch {
        break; // nobody left to act: a walk, or the hand is over
      }
      if ((await handNumber(maya)) !== hand) break;
      const panel = actionPanel(p);
      // One tap raises the minimum.
      await panel.getByRole("button", { name: p.name === winner ? /^Raise \d+$/ : /^Fold/ }).click();
      await expect(panel).toBeHidden();
    }
    Object.assign(nets, next);
  }
  const benOwesMaya = nets.Maya;
  const benOwesSam = nets.Sam;
  expect(benOwesMaya + benOwesSam).toBe(-nets.Ben);

  // ------------------------------------------------------------ the results page (E7), for each of them
  await expect(maya.page.getByRole("heading", { name: "Walkthrough is over" })).toBeVisible({ timeout: 30_000 });
  const mayaSettle = maya.page.getByRole("list", { name: "Settle up" });
  await expect(mayaSettle.getByRole("listitem")).toHaveCount(2);
  await expect(mayaSettle).toContainText(`Ben pays you${benOwesMaya}`);
  await expect(mayaSettle).toContainText(`Ben pays Sam${benOwesSam}`);
  await shot(maya, "results");

  await expect(ben.page.getByRole("heading", { name: "Walkthrough is over" })).toBeVisible({ timeout: 30_000 });
  await ben.page.getByRole("tab", { name: "Settle up" }).click();
  const benSettle = ben.page.getByRole("list", { name: "Settle up" });
  await expect(benSettle).toContainText(`You pay Maya${benOwesMaya}`);
  await expect(benSettle).toContainText(`You pay Sam${benOwesSam}`);
  await shot(ben, "results");

  // ------------------------------------------------------------ a partial payment, from the phone
  const part = Math.max(1, Math.floor(benOwesMaya / 2));
  await benSettle.getByRole("button", { name: "Record payment: You to Maya" }).click();
  const benRecord = ben.page.getByRole("dialog", { name: "Record a payment" });
  await expect(benRecord.getByLabel("Chips paid")).toHaveValue(String(benOwesMaya));
  await benRecord.getByLabel("Chips paid").fill(String(part));
  await shot(ben, "partial-payment");
  await benRecord.getByRole("button", { name: "Record" }).click();
  await expect(benRecord).toBeHidden();
  await expect(ben.page.getByRole("status").filter({ hasText: `Recorded ${part} chips. ${benOwesMaya - part} left.` })).toBeVisible();
  await expect(mayaSettle).toContainText(`${part} paid · ${benOwesMaya - part} left`);
  await shot(maya, "partly-paid");

  // ------------------------------------------------------------ overpaying is refused: by the dialog and by the server
  await mayaSettle.getByRole("button", { name: "Record payment: Ben to you" }).click();
  const mayaRecord = maya.page.getByRole("dialog", { name: "Record a payment" });
  await mayaRecord.getByLabel("Chips paid").fill(String(benOwesMaya));
  await expect(mayaRecord.getByText(`That's more than the ${benOwesMaya - part} left.`)).toBeVisible();
  await expect(mayaRecord.getByRole("button", { name: "Record" })).toBeDisabled();
  await shot(maya, "overpay-refused");
  await mayaRecord.getByRole("button", { name: "Cancel" }).click();
  const mayaToken = await accessToken(maya.page);
  const ledger = await (await maya.page.request.get(`${API}/api/v1/me/ledger`, { headers: { authorization: `Bearer ${mayaToken}` } })).json();
  const benToMaya = (ledger.settlements as { id: string; amount: number }[]).find((s) => s.amount === benOwesMaya)!;
  const overpay = await maya.page.request.post(`${API}/api/v1/settlements/${benToMaya.id}/payments`, { headers: { authorization: `Bearer ${mayaToken}` }, data: { amount: benOwesMaya } });
  expect(overpay.status()).toBe(409);
  expect((await overpay.json()).error.message).toBe(`That's more than the ${benOwesMaya - part} left.`);

  // ------------------------------------------------------------ the payee reverses it (L4, L5)
  await mayaSettle.getByRole("button", { name: /^Payments: Ben pays you/ }).click();
  const history = maya.page.getByRole("dialog", { name: `Ben pays you · ${benOwesMaya} chips` });
  await expect(history.getByRole("list", { name: "Payments" })).toContainText("Ben recorded a payment");
  await history.getByRole("button", { name: `Reverse the payment of ${part}` }).click();
  const reverse = maya.page.getByRole("alertdialog", { name: "Reverse this payment?" });
  await shot(maya, "reverse-confirm");
  await reverse.getByRole("button", { name: "Reverse payment" }).click();
  await expect(history.getByRole("list", { name: "Payments" })).toContainText(`You reversed the payment of ${part}`);
  await shot(maya, "reversed");
  await history.getByRole("button", { name: "Close" }).last().click();
  await expect(maya.page.getByRole("status").filter({ hasText: `Payment reversed. ${benOwesMaya} left.` })).toBeVisible();

  // ------------------------------------------------------------ the guest's limited view (E7 and /ledger)
  await expect(sam.page.getByRole("heading", { name: "Walkthrough is over" })).toBeVisible({ timeout: 30_000 });
  const samSettle = sam.page.getByRole("list", { name: "Settle up" });
  await expect(samSettle.getByRole("listitem")).toHaveCount(2);
  // Not a party to Ben → Maya: its status only. A party to Ben → Sam: may record.
  await expect(samSettle.getByRole("button", { name: "Record payment: Ben to Maya" })).toHaveCount(0);
  await expect(samSettle.getByRole("button", { name: "Record payment: Ben to you" })).toBeVisible();
  await shot(sam, "results-guest");
  const samLedger = await newPlayer(browser, "Sam", undefined, { baseURL: BASE });
  await samLedger.page.goto("/ledger");
  await expect(samLedger.page.getByRole("dialog", { name: "Sign in" })).toBeVisible();
  await samLedger.page.getByRole("dialog", { name: "Sign in" }).getByRole("button", { name: "Cancel" }).click();
  await expect(samLedger.page.getByText("Sign in to see your ledger")).toBeVisible();
  await shot(samLedger, "ledger-signed-out");

  // ------------------------------------------------------------ two payments at once: only one may succeed
  // Ben (from his lifetime ledger, over the API) and Sam (from the results page, over the table's socket) both pay
  // the whole Ben → Sam while the other's payment is in flight. Two clicks can't be made truly simultaneous (the
  // first one's live update would reach the other dialog and turn its Record off, as it should), so Ben's request
  // is held on its way out until Sam's payment is recorded, then let through: the server must refuse it.
  await ben.page.goto("/ledger");
  await ben.page.getByRole("tab", { name: "Settle up" }).click();
  await ben.page.getByRole("button", { name: "Record payment: You to Sam (guest)" }).click();
  const benRace = ben.page.getByRole("dialog", { name: "Record a payment" });
  await expect(benRace.getByLabel("Chips paid")).toHaveValue(String(benOwesSam));
  await samSettle.getByRole("button", { name: "Record payment: Ben to you" }).click();
  const samRace = sam.page.getByRole("dialog", { name: "Record a payment" });
  await expect(samRace.getByLabel("Chips paid")).toHaveValue(String(benOwesSam));
  let release!: () => void;
  const released = new Promise<void>((r) => (release = r));
  let held!: () => void;
  const inFlight = new Promise<void>((r) => (held = r));
  await ben.page.route("**/api/v1/settlements/*/payments", async (route) => {
    held();
    await released;
    await route.continue();
  });
  await benRace.getByRole("button", { name: "Record" }).click();
  await inFlight; // Ben's payment has left the browser
  await samRace.getByRole("button", { name: "Record" }).click();
  await expect(samRace).toBeHidden(); // Sam's is recorded
  release();
  const loser = { p: ben, dialog: benRace };
  await expect(loser.dialog.getByText("This is already paid in full.")).toBeVisible();
  await ben.page.unroute("**/api/v1/settlements/*/payments");
  // Behind the refusal, the loser's dialog shows the winner's payment.
  await expect(loser.dialog).toContainText(`Paid${benOwesSam}Left0`);
  await shot(loser.p, "simultaneous-refused");
  await loser.dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(samSettle).toContainText(`Ben pays you${benOwesSam}`);
  await samSettle.getByRole("button", { name: /^Payments: Ben pays you/ }).click();
  const samHistory = sam.page.getByRole("dialog", { name: `Ben pays you · ${benOwesSam} chips` });
  await expect(samHistory.getByRole("listitem")).toHaveCount(1); // one payment, not two
  await expect(samHistory).toContainText(`Paid${benOwesSam}`);
  await shot(sam, "simultaneous-one-payment");
  await samHistory.getByRole("button", { name: "Close" }).last().click();

  // ------------------------------------------------------------ pay in full, from the lifetime ledger (desktop)
  await maya.page.goto("/");
  await maya.page.getByRole("button", { name: "Account" }).click();
  await maya.page.getByRole("menuitem", { name: "Your ledger" }).click();
  await expect(maya.page).toHaveURL(/\/ledger$/);
  await maya.page.getByRole("button", { name: "Record payment: Ben to you" }).click();
  const full = maya.page.getByRole("dialog", { name: "Record a payment" });
  await expect(full.getByLabel("Chips paid")).toHaveValue(String(benOwesMaya));
  await full.getByRole("button", { name: "Record" }).click();
  await expect(maya.page.getByRole("status")).toContainText(`Recorded ${benOwesMaya} chips. You're paid in full.`);

  // ------------------------------------------------------------ both accounts' lifetime ledgers
  await expect(maya.page.getByRole("table", { name: "Your sessions" }).getByRole("link", { name: "Walkthrough" })).toBeVisible();
  await expect(maya.page.getByText("Completed · 1")).toBeVisible();
  await expect(maya.page.getByRole("main")).not.toContainText("Sam"); // Ben → Sam isn't Maya's
  await shot(maya, "lifetime-ledger");
  await ben.page.reload();
  await expect(ben.page.getByRole("heading", { name: "Lifetime ledger" })).toBeVisible();
  await shot(ben, "lifetime-ledger");
  await ben.page.getByRole("tab", { name: "Settle up" }).click();
  await expect(ben.page.getByText("Completed · 2")).toBeVisible();
  await expect(ben.page.getByRole("main")).toContainText(`You pay Sam (guest) Walkthrough`);
  await expect(ben.page.getByRole("main")).toContainText(`You pay Maya Walkthrough`);
  await shot(ben, "lifetime-settle-up");
});
