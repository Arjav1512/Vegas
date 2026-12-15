// Visual snapshots of the Counter screens that match their reference (docs/design-system/reference/), rendered from
// the dev screen fixtures (/dev/screen/<Screen>) at the reference frame size with motion off.
//
// Baselines are generated on Linux in CI (fonts anti-alias differently on macOS), so these run only on Linux. To
// regenerate them, run the CI workflow by hand on the branch (`gh workflow run CI --ref <branch>`): the "visual baselines" job runs with
// --update-snapshots and uploads the images as an artifact to commit into e2e/__screenshots__/.
import { expect, test } from "@playwright/test";

/** Screens whose comparison with the reference has been reviewed (Counter build, step 3). */
export const MATCHED: ReadonlyArray<readonly [screen: string, frame: "desktop" | "phone"]> = [
  ["S1Viewing", "desktop"],
  ["S1Viewing", "phone"],
  ["S2SeatRequest", "desktop"],
  ["S2SeatRequest", "phone"],
  ["S3HostApproval", "desktop"],
  ["S3HostApproval", "phone"],
  ["S3bHostApprovalCollapsed", "phone"],
  ["S4WaitingHost", "desktop"],
  ["S4WaitingHost", "phone"],
  ["S5WaitingGuest", "desktop"],
  ["S5WaitingGuest", "phone"],
  ["S7Paused", "desktop"],
  ["S7Paused", "phone"],
  ["S8Reconnecting", "desktop"],
  ["S8Reconnecting", "phone"],
  ["S6PreActions", "desktop"],
  ["S6PreActions", "phone"],
  ["S6bPreActionsBet", "desktop"],
  ["S6bPreActionsBet", "phone"],
  ["H1Showdown", "desktop"],
  ["H1Showdown", "phone"],
  ["H2SplitPot", "desktop"],
  ["H2SplitPot", "phone"],
  ["H3RunItTwiceVote", "desktop"],
  ["H3RunItTwiceVote", "phone"],
  ["H4RunItTwiceResult", "desktop"],
  ["H4RunItTwiceResult", "phone"],
  ["H5RabbitHunt", "desktop"],
  ["H5RabbitHunt", "phone"],
  ["H6ShowCards", "desktop"],
  ["H6ShowCards", "phone"],
  ["H7BombPot", "desktop"],
  ["H7BombPot", "phone"],
  ["H8Bounty", "desktop"],
  ["H8Bounty", "phone"],
  ["H9Jackpot", "desktop"],
  ["H9Jackpot", "phone"],
  ["H10HighHand", "desktop"],
  ["H10HighHand", "phone"],
  ["V1PLOTurn", "desktop"],
  ["V1PLOTurn", "phone"],
  ["V1bPLOAllIn", "desktop"],
  ["V1bPLOAllIn", "phone"],
  ["V2PLOShowdown", "desktop"],
  ["V2PLOShowdown", "phone"],
  ["V3PineappleDiscard", "desktop"],
  ["V3PineappleDiscard", "phone"],
  ["V4DoubleBoardOmaha", "desktop"],
  ["V4DoubleBoardOmaha", "phone"],
  ["P1Menu", "desktop"],
  ["P1Menu", "phone"],
  ["P2SettingsGame", "desktop"],
  ["P2SettingsGame", "phone"],
  ["P3SettingsPlayers", "desktop"],
  ["P3SettingsPlayers", "phone"],
  ["P4SettingsPrefs", "desktop"],
  ["P4SettingsPrefs", "phone"],
  ["P5Players", "desktop"],
  ["P5Players", "phone"],
  ["P6EditStack", "desktop"],
  ["P6EditStack", "phone"],
  ["P7Ledger", "desktop"],
  ["P7Ledger", "phone"],
  ["P8LedgerTimeline", "desktop"],
  ["P8LedgerTimeline", "phone"],
  ["P9SettleUp", "desktop"],
  ["P9SettleUp", "phone"],
  ["P10HandLogOff", "desktop"],
  ["P10HandLogOff", "phone"],
  // P10HandLogOn desktop is drawn at 1920 x 1080 (docked panel): checked by eye, not snapshotted at 1440.
  ["P10HandLogOn", "phone"],
  ["P10bActionBanner", "phone"],
  ["P11Chat", "desktop"],
  ["P11Chat", "phone"],
  ["P11bChatCollapsed", "desktop"],
  // P11cChatDocked is drawn at 1920 x 1080: checked by eye.
  ["P11dChatWatching", "desktop"],
  ["P11dChatWatching", "phone"],
  ["P12Reactions", "desktop"],
  ["P12Reactions", "phone"],
  ["P13AddChips", "desktop"],
  ["P13AddChips", "phone"],
  ["P14EndSession", "desktop"],
  ["P14EndSession", "phone"],
  ["E1Landing", "desktop"],
  ["E1Landing", "phone"],
  ["E2CreateTable", "desktop"],
  ["E2CreateTable", "phone"],
  ["E3Toasts", "desktop"],
  ["E3Toasts", "phone"],
  ["E4SittingOut", "desktop"],
  ["E4SittingOut", "phone"],
  ["E5LinkInvalid", "desktop"],
  ["E5LinkInvalid", "phone"],
  ["E6TableFull", "desktop"],
  ["E6TableFull", "phone"],
  ["E7SessionEnded", "desktop"],
  ["E7SessionEnded", "phone"],
  // P4: the lifetime ledger and its dialogs (L1-L5; frames approved 2026-12-07). L2 on desktop is L1's right card.
  ["L1LifetimeLedger", "desktop"],
  ["L1LifetimeLedger", "phone"],
  ["L2SettleUp", "phone"],
  ["L3RecordPayment", "desktop"],
  ["L3RecordPayment", "phone"],
  ["L3RecordPaymentError", "desktop"],
  ["L3RecordPaymentError", "phone"],
  ["L4Payments", "desktop"],
  ["L4Payments", "phone"],
  ["L4PaymentsPaid", "desktop"],
  ["L4PaymentsPaid", "phone"],
  ["L5ReversePayment", "desktop"],
  ["L5ReversePayment", "phone"],
  // The account menu with Change password, and A6 (frames approved 2026-12-09).
  ["A2AccountMenu", "desktop"],
  ["A2AccountMenu", "phone"],
  ["A6ChangePassword", "desktop"],
  ["A6ChangePassword", "phone"],
  ["A6ChangePasswordMismatch", "desktop"],
  ["A6ChangePasswordMismatch", "phone"],
  ["A6ChangePasswordError", "desktop"],
  ["A6ChangePasswordError", "phone"],
  ["A6PasswordChanged", "desktop"],
  ["A6PasswordChanged", "phone"],
  // Verifiable shuffle (V4–V9 approved 2026-12-15).
  ["VSMenu", "desktop"],
  ["VSMenu", "phone"],
  ["VSHandLog", "desktop"],
  ["VSHandLog", "phone"],
  ["VSResults", "desktop"],
  ["VSResults", "phone"],
  ["VSVerified", "desktop"],
  ["VSVerified", "phone"],
  ["VSServerOnly", "desktop"],
  ["VSServerOnly", "phone"],
  ["VSMismatch", "desktop"],
  ["VSMismatch", "phone"],
];

const SIZES = { desktop: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } } as const;

test.describe("visual snapshots", () => {
  test.skip(process.platform !== "linux", "baselines are generated on Linux CI");
  for (const [screen, frame] of MATCHED) {
    test(`${screen} ${frame}`, async ({ page }) => {
      await page.setViewportSize(SIZES[frame]);
      await page.goto(`/dev/screen/${screen}?frame=${frame}`);
      // Entry pages (E2) have no table.
      await expect(page.getByTestId("table").or(page.locator(".t-create, .t-notice-page, .t-ended")).first()).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      // Small tolerance for anti-aliasing only.
      await expect(page).toHaveScreenshot(`${screen}-${frame}.png`, { maxDiffPixelRatio: 0.005, threshold: 0.2, animations: "disabled" });
    });
  }
});
