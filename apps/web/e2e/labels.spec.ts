// Text checks for the key labels (owner, 2026-12-08; docs/design-system/proposals/text-assertions.md). The visual
// snapshots allow 0.5% of pixels to differ, so a one-word change can pass them ("CSV" → "Download CSV" did). These
// checks match each label's visible text exactly, on the same dev screens, on every platform: a wording change fails
// here even when the pixels barely change. When a wording change is approved, change it here in the same PR.
import { expect, test, type Page } from "@playwright/test";

type Frame = "desktop" | "phone";
interface Check {
  readonly screen: string;
  /** Both layouts, unless the check lists only one. */
  readonly frames?: readonly Frame[];
  /** Visible text, matched exactly, on every frame the check covers. */
  readonly labels?: readonly string[];
  readonly desktop?: readonly string[];
  readonly phone?: readonly string[];
  /** Text that must not be on the screen. */
  readonly absent?: readonly string[];
  /** Accessible names of icon buttons (no visible text), per layout. */
  readonly names?: Partial<Record<Frame, readonly string[]>>;
}

const PLAY = "Play money, so settle however your group does.";

export const CHECKS: readonly Check[] = [
  // ---------------------------------------------------------------- entry and results
  // Honest fairness wording (owner, 2026-12-09): shuffle verification isn't built, so nothing promises it. Phones
  // show the points' titles only (E1 layout).
  { screen: "E1Landing", labels: ["Your home game, online.", "Play money, real friends. Create a table, send the link, deal. No download. Friends join with just a link.", "Create a table", "Join", "Sign in", "A shuffle you can check"], desktop: ["Every deck is locked before the deal. Players can check their hands after the game."], absent: ["Provably fair shuffle", "Hand checks are coming"] },
  // Exception to "the same words on both layouts" (owner, 2026-12-08): the phone button carries the summary that
  // desktop shows in its side panel (foundations.md §6, Wording).
  { screen: "E2CreateTable", desktop: ["Create table"], phone: ["Create table · NLH 1/2"], labels: ["Create a table", "Run it twice", "Rabbit hunt", "7-2 bounty", "Bomb pots", "Bad beat jackpot", "High hand"] },
  // Phones show the newest toast only.
  { screen: "E3Toasts", labels: ["Invite link copied"], desktop: ["Blinds go up to 3/6 next hand", "Message didn't send", "Retry"] },
  { screen: "E4SittingOut", labels: ["Sit back in"] },
  { screen: "E5LinkInvalid", labels: ["This table link doesn't work", "Create your own table"] },
  {
    screen: "E7SessionEnded",
    labels: ["Friday Night is over", "Copy summary", "Download CSV", "New table, same settings"],
    desktop: ["Final standings", "Settle up", `8 payments square everyone up. ${PLAY}`, "1 of 8 paid · 2 partly paid", "Record payment", "Paid", "Verify a hand", "Shuffle verification comes later. These 48 hands were shuffled by the server's secure random generator."],
    phone: ["Standings", "Settle up", "Verify"],
  },
  // The results page as a guest sees it: rows they can't act on show only their status.
  { screen: "E7SessionEndedGuest", labels: [`8 payments square everyone up. ${PLAY}`, "1 of 8 paid · 2 partly paid", "Record payment", "Paid", "Partly paid", "Copy summary", "Download CSV", "New table, same settings"] },
  // ---------------------------------------------------------------- accounts (P3)
  { screen: "A1SignInError", labels: ["Sign in", "That email and password don't match. Try again.", "Cancel", "Forgot password?", "New to Vegas?", "Create an account"], absent: ["Accounts are by invitation. Forgot your password? Ask the person who invited you to reset it."] },
  { screen: "A2CreateSignedIn", desktop: ["Create table", "You get a link to share and approve every seat. Hosting as maya@example.com."], phone: ["Create table · NLH 1/2", "Hosting as maya@example.com."], absent: ["Sign in to host"] },
  { screen: "A3CreateSignedOut", labels: ["Sign in to host", "Only signed-in players host. Your friends join from your link, no account needed."] },
  { screen: "A4KeepSession", labels: ["Keep this session on your account?", "Keep it", "Not now"] },
  { screen: "A5Saved", labels: ["Saved to your account"] },
  { screen: "A2AccountMenu", labels: ["Signed in", "maya@example.com", "Your ledger", "Change password", "Sign out"] },
  { screen: "A6ChangePassword", labels: ["Change password", "Current password", "New password", "At least 10 characters.", "Confirm new password", "Cancel"] },
  { screen: "A6ChangePasswordMismatch", labels: ["The new passwords don't match."] },
  { screen: "A6ChangePasswordError", labels: ["That's not your current password. Try again."] },
  { screen: "A6PasswordChanged", labels: ["Password changed", "Use your new password the next time you sign in. Your other devices are signed out.", "Done"] },
  // P5 · open sign-up (frames approved 2026-12-12 and 2026-12-13).
  { screen: "P5A1SignIn", labels: ["Sign in", "Forgot password?", "New to Vegas?", "Create an account", "Cancel"] },
  { screen: "P5A7CreateAccount", labels: ["Create an account", "We'll email you a code.", "By creating an account you accept the Terms and the Privacy notice.", "Terms", "Privacy notice", "Already have an account?", "Send code"] },
  { screen: "P5A7Error", labels: ["Enter an email address like you@example.com."] },
  { screen: "P5A8Code", labels: ["Enter the code", "We sent a code to maya@example.com. It works for a few minutes.", "No email? Check your spam folder.", "Send a new code in 0:42", "Use a different email", "Continue"] },
  { screen: "P5A8Wrong", labels: ["That code isn't right. Check the email and try again."] },
  { screen: "P5A8Expired", labels: ["That code has expired. Send a new one.", "Send a new code"] },
  { screen: "P5A8Resent", labels: ["New code sent. Only the newest code works.", "Send a new code in 1:00"] },
  { screen: "P5A8TooMany", labels: ["Too many tries. Wait a few minutes, then try again."] },
  { screen: "P5A9CreatePassword", labels: ["Create a password", "Your email is confirmed. Choose a password for maya@example.com.", "Password", "At least 10 characters.", "Confirm password", "Create account"] },
  { screen: "P5A9Mismatch", labels: ["The passwords don't match."] },
  { screen: "P5A9SetNew", labels: ["Set a new password", "Your email is confirmed. Choose a new password for maya@example.com.", "New password", "Confirm new password", "Saving signs out your other devices.", "Save password"] },
  { screen: "P5A9Changed", labels: ["Password changed", "You're signed in. Use your new password the next time you sign in. Your other devices are signed out.", "Done"] },
  { screen: "P5A10Reset", labels: ["Reset your password", "If an account uses this address, we'll email it a code.", "Remembered it?", "Send code"] },
  { screen: "P5A10Code", labels: ["If an account uses this address, we sent a code to maya@example.com. It works for a few minutes."] },
  { screen: "P5A11FinishSetup", labels: ["Set a password"], absent: ["Change password"] },
  { screen: "P5E2HostLimit", labels: ["You have 2 open tables. End one to create another."] },
  { screen: "P5E2DailyLimit", labels: ["You've created 10 tables in the last 24 hours. Try again later."] },
  { screen: "P5E2Full", labels: ["Vegas is full right now. Try again later."] },
  { screen: "P5E1Footer", labels: ["Privacy notice", "Terms"] },
  { screen: "P5E1AccountCreated", labels: ["Account created. Welcome to Vegas."] },
  { screen: "P5TableAccountCreated", labels: ["Account created. Welcome to Vegas."] },
  { screen: "P5Privacy", labels: ["Privacy notice", "Where it's stored", "Who handles it", "Deleting your account"] },
  { screen: "P5Terms", labels: ["Terms", "Play money only", "Law and changes", "These terms are governed by the laws of India. If they change, the date at the top changes with them."] },
  // Verifiable shuffle (V4–V9 approved 2026-12-15; D4 labels above values).
  { screen: "VSMenu", labels: ["Verify shuffle", "When the session ends"], absent: ["Coming later"] },
  { screen: "VSResults", frames: ["desktop"], labels: ["Verify a hand"], absent: ["Shuffle verification comes later."] }, // phones: on the Verify tab
  { screen: "VSVerified", labels: ["Deck matches its commitment", "This deck order was locked before the first card was dealt.", "1 · Commitment, published before the deal (SHA-256)", "2 · Server seed, revealed when the session ended", "3 · Player seeds", "4 · Deck order, recomputed", "After the session, players who were dealt into a hand can check its shuffle. That shows every card dealt in the hand, including folded ones.", "How it works", "Proof file", "Done"] },
  { screen: "VSServerOnly", labels: ["Deck matches its commitment · server seed only", "None this hand: dealt from the server seed alone"] },
  { screen: "VSMismatch", labels: ["This hand didn't verify"] },
  // Missing seeds and restarts (B1, 2026-12-16): never the plain "Deck matches its commitment".
  { screen: "VSMissing", labels: ["Deck matches · 2 of 9 player seeds missing"], absent: ["Deck matches its commitment"] },
  { screen: "VSMissingOften", labels: ["Deck matches · 1 of 9 player seeds missing"], absent: ["Deck matches its commitment"] },
  { screen: "VSRestarted", labels: ["Deck matches · this hand's shuffle was restarted", "The server restarted before this hand was dealt (for example, for an update), so its shuffle was started again. The deck was still locked before the deal."], absent: ["Deck matches its commitment"] },
  { screen: "VSRestartedMissing", labels: ["Deck matches · shuffle restarted, 2 of 9 player seeds missing"], absent: ["Deck matches its commitment"] },
  { screen: "VSMineUnused", labels: ["Your seed was sent but not used"], absent: ["Deck matches its commitment"] },
  { screen: "VSMineUnusedOften", labels: ["Your seed was sent but not used"], absent: ["Deck matches its commitment"] },
  { screen: "VSMineRestarted", labels: ["Shuffle restarted after your seed was sent"], absent: ["Deck matches its commitment"] },
  // ---------------------------------------------------------------- seats, waiting and pre-actions
  { screen: "S2SeatRequest", labels: ["Sit in seat 4", "Request seat"], desktop: ["Cancel"] },
  // The same words on both layouts (owner, 2026-12-08): each full label fits at 390 px.
  { screen: "S3HostApproval", labels: ["Kabir wants seat 4", "Approve", "Deny", "Don't ask again", "Edit buy-in"] },
  // "Copy" is a text button beside the link on desktop and an icon on phones, named "Copy invite link" (owner, 2026-12-08).
  { screen: "S4WaitingHost", labels: ["Start game", "Settings", "Shuffle seats"], desktop: ["Copy"], names: { phone: ["Copy invite link"] } },
  { screen: "S5WaitingGuest", labels: ["Change buy-in", "Stand up"] },
  { screen: "S6PreActions", labels: ["Check/Fold", "Check", "Call any"] },
  { screen: "S6bPreActionsBet", labels: ["Fold", "Call 20", "Call any"] },
  { screen: "S7Paused", labels: ["Resume"] },
  { screen: "S8Reconnecting", labels: ["Retry"] },
  // ---------------------------------------------------------------- hands and variants
  ...["H1Showdown", "H2SplitPot", "H4RunItTwiceResult", "H8Bounty", "V2PLOShowdown", "V4DoubleBoardOmaha"].map((screen) => ({ screen, labels: ["Sit out next hand"] })),
  { screen: "H3RunItTwiceVote", labels: ["Run it twice", "Run it once"] },
  { screen: "H5RabbitHunt", labels: ["Show cards", "Rabbit shown"] },
  // The single cards read "A♥" on both layouts; their accessible names keep "Show" (owner, 2026-12-08).
  { screen: "H6ShowCards", labels: ["Muck · 0:05", "Show both"], absent: ["Show A", "Show K"], names: { desktop: ["Show Ace of hearts", "Show King of clubs"], phone: ["Show Ace of hearts", "Show King of clubs"] } },
  { screen: "H9Jackpot", labels: ["Bad beat jackpot", "Continue · 0:08"] },
  // The time bank is an exception (foundations §8.2): the full label doesn't fit the phone's button.
  { screen: "V1PLOTurn", labels: ["Fold", "Call 20", "Raise 70", "Min 40", "½ pot 70", "¾ pot 95", "Pot 120"], desktop: ["Time bank +30s"], phone: ["+30s"], names: { desktop: ["Use time bank, +30s"], phone: ["Use time bank, +30s"] } },
  { screen: "V1bPLOAllIn", labels: ["½ pot 70", "¾ pot 95", "All-in 96"] },
  { screen: "V3PineappleDiscard", labels: ["Discard one card", "Discard 7"] },
  // The last action at each seat, and the rest before the next turn (owner, 2026-12-20).
  { screen: "B2Bets", labels: ["Raise", "Call", "180", "60", "Leo is deciding"] },
  { screen: "B2Rest", labels: ["Raise", "Call", "Maya raises to 180"], absent: ["Leo is deciding"] },
  { screen: "V3DiscardTen", labels: ["Discard 10"], absent: ["Discard T"], names: { desktop: ["Discard 10, ten of clubs"], phone: ["Discard 10, ten of clubs"] } },
  // ---------------------------------------------------------------- panels and dialogs
  { screen: "P1Menu", labels: ["Sit out next hand", "End session", "Verify shuffle", "Coming later"], absent: ["Verifiable when the session ends"] },
  { screen: "P2SettingsGame", labels: ["Players", "Game", "Preferences", "Update on next hand", "Reset", "Pace", "Relaxed", "Normal", "Fast", "How long the table rests after each action, card and shown hand. Never taken from the action timer."] },
  { screen: "P3SettingsPlayers", labels: ["Players", "Game", "Preferences", "Update on next hand", "Reset"] },
  { screen: "P4SettingsPrefs", labels: ["Players", "Game", "Preferences"] },
  { screen: "P5Players", labels: ["Players", "Kabir · seat 4"] },
  { screen: "P6EditStack", labels: ["Edit stack", "Correction", "Missed payout", "Prize", "Other", "Save · +35", "Cancel"] },
  { screen: "P7Ledger", labels: ["Players", "Timeline", "Settle up", "Balanced. Net adds up to 0.", "Download CSV"] },
  { screen: "P8LedgerTimeline", labels: ["All", "Chips", "Hands", "Seats", "Download CSV"] },
  { screen: "P9SettleUp", labels: [`Preview from the stacks so far. It changes until the session ends; payments are recorded after that. ${PLAY}`, "Copy summary", "Download CSV"], absent: ["Record payment"] },
  { screen: "P10HandLogOff", labels: ["Hand log", "Turn on in settings", "Finished hands stay listed below."], absent: ["Verifiable when the session ends"] },
  { screen: "P11dChatWatching", labels: ["Take a seat"] },
  { screen: "P12Reactions", labels: ["Nice hand", "GG", "Unlucky", "Ship it"] },
  { screen: "P13AddChips", labels: ["Add chips", "Add 200", "Cancel"] },
  { screen: "P14EndSession", labels: ["End session?", "End session", "Cancel"] },
  // ---------------------------------------------------------------- lifetime ledger (P4)
  {
    screen: "L1LifetimeLedger",
    labels: ["Lifetime ledger", "Sessions", "Lifetime net", "Owed to you", "You owe", "Every session you played signed in. The last 30 days open their full results.", "Sunday PLO"],
    desktop: [`Payments from your sessions. ${PLAY}`, "Partly paid · 1", "Outstanding · 2", "Completed · 4", "Record payment", "Paid", "Show all 4 completed"],
    phone: ["Settle up"],
  },
  { screen: "L2SettleUp", frames: ["phone"], labels: [`Payments from your sessions. ${PLAY}`, "Partly paid · 1", "Outstanding · 2", "Completed · 4", "Record payment", "Paid", "Show all 4 completed", "Friday Night, Nov 29 · 60 paid, 80 left", "Sam (guest)"] },
  { screen: "L3RecordPayment", labels: ["Record a payment", "Chips paid", "Up to 80", `${PLAY} Vegas only keeps track.`, "Cancel", "Record"] },
  { screen: "L3RecordPaymentError", labels: ["Record a payment", "That's more than the 80 left."] },
  {
    screen: "L4Payments",
    labels: ["Raj recorded a payment", "You recorded a payment", "You reversed the payment of 40", "Reverse", "Record payment", `Payments are never edited or deleted. A mistake is fixed by reversing it, and both entries stay here. ${PLAY}`],
    desktop: ["You pay Raj · Friday Night, Nov 29 · 140 chips"],
    phone: ["You pay Raj", "Friday Night, Nov 29 · 140 chips"],
  },
  // Nothing left to record: Close alone, spanning a phone sheet's footer.
  { screen: "L4PaymentsPaid", labels: ["Close"] },
  { screen: "L5ReversePayment", labels: ["Reverse this payment?", "The 60 chips Raj recorded on Nov 29 stop counting toward what you owe Raj. The entry stays in the history, with your reversal under it.", "Cancel", "Reverse payment"] },
];

/** Hand names in short, with the ranks as on the cards (the table approved 2026-12-17; foundations §8.3). Ten is 10 (owner, 2026-12-20). */
const HAND_NAMES: readonly Check[] = [
  { screen: "S6PreActions", labels: ["Pair of K"] },
  { screen: "H1Showdown", labels: ["Flush (A)", "Pair of K", "A kicker", "Flush (A) beats your Pair of K."] },
  { screen: "H2SplitPot", labels: ["Straight (Q)"], desktop: ["You and Raj both have a Straight (Q). 300 splits two ways, 150 each."] },
  { screen: "H4RunItTwiceResult", desktop: ["Maya · Pair of K", "You · Straight (K)", "High Card (K)", "Straight (K)", "Run 1 goes to Maya with a Pair of K. Run 2 goes to you with a Straight (K). 356 each."], phone: ["Pair of K", "Straight (K)"] },
  { screen: "H7BombPot", labels: ["Pair of 8", "Pair of 9"] },
  { screen: "H8Bounty", labels: ["Two Pair (7, 2)"] },
  { screen: "H9Jackpot", labels: ["Theo · Four of a Kind (4)", "Maya · Straight Flush (K)"] },
  { screen: "H10HighHand", labels: ["Four of a Kind (9)"] },
  { screen: "V2PLOShowdown", labels: ["Three of a Kind (K)", "Pair of A"] },
  { screen: "V4DoubleBoardOmaha", desktop: ["Maya · Flush (A)", "You · Straight (Q)", "Board 1 goes to Maya with a Flush (A). Board 2 goes to you with a Straight (Q). 180 each. Each board uses its own best two of your four hole cards."], phone: ["Each board uses its own best two of your four hole cards."] },
  { screen: "P8LedgerTimeline", labels: ["Hand #48 · Maya won 240 with Three of a Kind (K)", "High hand · Theo · Four of a Kind (9)"] },
];

const SIZES = { desktop: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } } as const;

/**
 * True when a visible element's whole text is exactly `text`, whitespace normalized. The text is what is rendered
 * (`innerText`: "Min" and "40" in two spans read "Min 40") or what is written (`textContent`: a section header
 * uppercased by CSS still reads "Partly paid · 1"). Icon buttons with only an aria-label have no visible text and
 * are not matched: the pixels don't show their names either.
 */
function visibleText(page: Page, text: string): Promise<boolean> {
  return page.evaluate((t) => {
    const norm = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
    return Array.from(document.querySelectorAll<HTMLElement>("body *")).some((el) => {
      if (norm(el.innerText) !== t && norm(el.textContent) !== t) return false;
      const r = el.getBoundingClientRect();
      const css = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && css.visibility !== "hidden" && Number(css.opacity) > 0;
    });
  }, text);
}

for (const [group, checks] of [["key labels (exact wording)", CHECKS], ["hand names in short", HAND_NAMES]] as const) test.describe(group, () => {
  for (const check of checks) {
    for (const frame of check.frames ?? (["desktop", "phone"] as const)) {
      const expected = [...(check.labels ?? []), ...(check[frame] ?? [])];
      test(`${check.screen} ${frame}`, async ({ page }) => {
        await page.setViewportSize(SIZES[frame]);
        await page.goto(`/dev/screen/${check.screen}?frame=${frame}`);
        await expect(page.getByTestId("table").or(page.locator(".t-create, .t-notice-page, .t-ended, .t-entry")).first()).toBeVisible();
        // Soft: every missing label is reported, not only the first.
        for (const label of expected) await expect.soft.poll(() => visibleText(page, label), { message: `"${label}" on ${check.screen} ${frame}`, timeout: 5_000 }).toBe(true);
        for (const label of check.absent ?? []) expect(await visibleText(page, label), `"${label}" must not be on ${check.screen} ${frame}`).toBe(false);
        for (const name of check.names?.[frame] ?? []) await expect.soft(page.getByRole("button", { name, exact: true }).first(), `button "${name}" on ${check.screen} ${frame}`).toBeVisible();
      });
    }
  }
});

// Drawn short, spoken in full (owner, 2026-12-17): the short name is hidden from screen readers, which get the words.
test.describe("hand names for screen readers", () => {
  for (const [screen, words] of [
    ["H1Showdown", ["Flush, ace high", "Pair of kings", "Ace kicker", "Flush, ace high beats your pair of kings."]],
    ["V4DoubleBoardOmaha", ["Maya · Flush, ace high"]],
    ["H9Jackpot", ["Theo · Four of a kind, fours"]],
  ] as const) {
    test(`${screen}: the full words are in the accessibility tree, the short ones are not`, async ({ page }) => {
      await page.goto(`/dev/screen/${screen}?frame=desktop`);
      await expect(page.getByTestId("table")).toBeVisible();
      const heard = await page.evaluate(() => {
        const out: string[] = [];
        const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        while (walk.nextNode()) if (!walk.currentNode.parentElement!.closest('[aria-hidden="true"], script, style')) out.push(walk.currentNode.textContent!.trim());
        return out;
      });
      for (const w of words) expect(heard).toContain(w);
      expect(heard.filter((t) => /Pair of (10|[2-9TJQKA])\b|\((10|[2-9TJQKA])(, (10|[2-9TJQKA]))?\)|\b(10|[2-9TJQKA]) kicker/.test(t))).toEqual([]);
    });
  }
  test("your hand during play is announced in full", async ({ page }) => {
    await page.goto("/dev/screen/S6PreActions?frame=desktop");
    await expect(page.getByRole("status", { name: "Your hand: Pair of kings" })).toBeVisible();
  });
});
