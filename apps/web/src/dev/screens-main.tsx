// Dev-only screen harness: /dev/screen/<Screen>?frame=desktop|phone renders the real Counter table from a fixed
// fixture at the reference frame size (scale 1, no motion), for comparison with docs/design-system/reference/ and
// for the Playwright visual snapshots. Never bundled by `vite build`.
import { StrictMode } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import "../styles/tokens.css";
import "../styles/base.css";
import { CounterTable } from "../table/counter/CounterTable";
import { SeatRequest } from "../table/counter/SeatRequest";
import { HostApproval } from "../table/counter/HostApproval";
import { HighHand } from "../table/counter/HighHand";
import { SettingsWindow } from "../table/SettingsWindow";
import { LedgerPanel } from "../table/LedgerPanel";
import { HandLog } from "../table/HandLog";
import { ChatPanel } from "../table/ChatPanel";
import { AddChips } from "../table/counter/AddChips";
import { EndSession } from "../table/counter/EndSession";
import { PhoneToast, ToastStack } from "../table/toasts";
import { ActionBanner } from "../ui/panels";
import { REACTION_CHARS, ReactionTray } from "../ui/content";
import { PlayersPanel } from "../table/counter/PlayersPanel";
import { StackEditor } from "../table/counter/EditStack";
import { frameSize, type Frame } from "../game/seating";
import { effectiveFourColour, getPrefs } from "../lib/prefs";
import type { ThemeName } from "../styles/tokens";
import { fitStage } from "../table/counter/useStage";
import { LEDGER_NOW, NOW, SCREENS, layoutCase, layoutView, lifetimeFixture, sessionEndedFixture, sessionEndedGuestFixture } from "./fixtures";
import { LifetimeLedger } from "../ledger/LifetimeLedger";
import { ChangePasswordDialog } from "../account/ChangePasswordDialog";
import { SignInDialog } from "../account/SignInDialog";
import { CodeStep, EmailStep, PasswordStep } from "../account/AuthSteps";
import { TurnstileTest } from "./turnstile-test";
import { Privacy, Terms } from "../pages/Legal";
import { KeepSessionDialog } from "../account/KeepSession";
import type { SettleActions } from "../ledger/PaymentDialogs";
import { Landing } from "../pages/Landing";
import { CreateTable } from "../pages/CreateTable";
import { EntryNotice, LinkInvalid } from "../pages/LinkInvalid";
import { SessionEnded } from "../pages/SessionEnded";
import { type VerdictInput, type VerifyOutcome, VerifyShuffleDialog, verdictOf } from "../table/VerifyShuffle";

const name = decodeURIComponent(location.pathname.replace(/^\/dev\/screen\/?/, ""));
/** ?keyboard=336: a dialog sheet drawn above an on-screen keyboard of that height (L3 on phones). */
const keyboard = Number(new URLSearchParams(location.search).get("keyboard")) || 0;
/** E7 fixtures: 23 minutes after the session ended, inside the 30-day results window. */
const ENDED_NOW = Date.parse("2026-12-04T23:10:00.000Z");
const NO_ACTIONS: SettleActions = { record: () => Promise.resolve(null), reverse: () => Promise.resolve(null) };
// ?fit: fit the stage to the real window as the table does (touch-target checks on short phones, QA-12); otherwise
// the reference frame at scale 1.
const realFit = new URLSearchParams(location.search).has("fit") ? fitStage(innerWidth, innerHeight, false) : null;
const frame: Frame = realFit ? realFit.frame : new URLSearchParams(location.search).get("frame") === "phone" ? "phone" : "desktop";
const phone = frame === "phone";
const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element");
// ?theme=ink and ?motion=normal: the viewer's preferences (the screens default to Jade with motion off).
const q = new URLSearchParams(location.search);
for (const [key, name] of [["theme", "theme"], ["motion", "motion"]] as const) if (q.get(key)) document.documentElement.dataset[name] = q.get(key)!;
if (q.get("theme")) document.documentElement.dataset.deck = effectiveFourColour({ ...getPrefs(), matchDeck: true, theme: q.get("theme") as ThemeName }) ? "four-colour" : "two-colour";
// Layout: any variant, table size and moment, from the query (e2e/card-layout.spec.ts).
type Fixture = NonNullable<(typeof SCREENS)[string]>;
const fx: Fixture | undefined = name === "Layout" ? { view: layoutView(layoutCase(q)) } : SCREENS[name];
// Entry pages (E1, E2) render whole, at the frame size.
const PAGES: Record<string, () => React.ReactElement> = {
  E1Landing: () => <Landing />,
  E2CreateTable: () => <CreateTable initialName="Arjav" />,
  E5LinkInvalid: () => <LinkInvalid attempted="vegas.gg/t/fridy-night" />,
  // SEC-02: a fourth tab of the same seat (review pack; a SPEC-GAP, not a design reference).
  E8TooManyTabs: () => (
    <EntryNotice icon="door" title="This table is open in too many tabs" join={false}>
      Close one of the other tabs, then reload this page.
    </EntryNotice>
  ),
  // Verifiable shuffle (review frames, 2026-12-14): the results page with Verify a hand, and E8 in its three outcomes.
  VSResults: () => <SessionEnded {...sessionEndedFixture()} send={() => Promise.resolve()} now={ENDED_NOW} verifiable />,
  VSVerified: () => verify("verified"),
  VSServerOnly: () => verify("server-only"),
  VSMismatch: () => verify("mismatch"),
  // B1 (approved 2026-12-16): missing seeds, a restarted shuffle, and this browser's own seed not used.
  VSMissing: () => verify("verified", { playerSeeds: 7, missing: 2 }),
  VSMissingOften: () => verify("verified", { playerSeeds: 8, missing: 1, session: { hands: 31, warned: 6, mineUnused: 0 } }),
  VSRestarted: () => verify("verified", { playerSeeds: 9, openings: 2 }),
  VSRestartedMissing: () => verify("verified", { playerSeeds: 7, missing: 2, openings: 2 }),
  VSMineUnused: () => verify("verified", { playerSeeds: 8, missing: 1, mineUnused: "left-out", session: { hands: 31, warned: 1, mineUnused: 1 } }),
  VSMineUnusedOften: () => verify("verified", { playerSeeds: 7, missing: 2, mineUnused: "left-out", session: { hands: 31, warned: 6, mineUnused: 4 } }),
  VSMineRestarted: () => verify("verified", { playerSeeds: 9, openings: 2, mineUnused: "restarted" }),
  E7SessionEnded: () => <SessionEnded {...sessionEndedFixture()} send={() => Promise.resolve()} now={ENDED_NOW} />,
  // P4: the results page as a guest sees it, and the lifetime ledger (L1-L5) with its dialogs open.
  E7SessionEndedGuest: () => <SessionEnded {...sessionEndedGuestFixture()} send={() => Promise.resolve()} now={ENDED_NOW} initialTab="settle" />,
  L1LifetimeLedger: () => <LifetimeLedger ledger={lifetimeFixture()} actions={NO_ACTIONS} email="maya@example.com" />,
  L2SettleUp: () => <LifetimeLedger ledger={lifetimeFixture()} actions={NO_ACTIONS} email="maya@example.com" initialTab="settle" />,
  L3RecordPayment: () => <LifetimeLedger ledger={lifetimeFixture()} actions={NO_ACTIONS} email="maya@example.com" initialTab="settle" fixture={{ open: { kind: "record", id: "stl_fxraj00001", back: false }, ...(keyboard ? { keyboard } : {}) }} />,
  L3RecordPaymentError: () => <LifetimeLedger ledger={lifetimeFixture()} actions={NO_ACTIONS} email="maya@example.com" initialTab="settle" fixture={{ open: { kind: "record", id: "stl_fxraj00001", back: false }, amount: "120" }} />,
  // L4 with nothing left to record (Priya paid in full): Close alone.
  L4PaymentsPaid: () => <LifetimeLedger ledger={lifetimeFixture()} actions={NO_ACTIONS} email="maya@example.com" initialTab="settle" fixture={{ open: { kind: "history", id: "stl_fxpriya001" } }} />,
  L4Payments: () => <LifetimeLedger ledger={lifetimeFixture()} actions={NO_ACTIONS} email="maya@example.com" initialTab="settle" fixture={{ open: { kind: "history", id: "stl_fxraj00001" } }} />,
  L5ReversePayment: () => <LifetimeLedger ledger={lifetimeFixture()} actions={NO_ACTIONS} email="maya@example.com" initialTab="settle" fixture={{ open: { kind: "reverse", id: "stl_fxraj00001", paymentId: "pay_fxraj0001" } }} />,
  // P3 accounts (A1-A4; A5 is a table fixture in SCREENS): for the text checks.
  A1SignInError: () => (
    <>
      <Landing />
      <SignInDialog phone={frame === "phone"} onClose={noop} onSignedIn={noop} initial={{ email: "maya@example.com", password: "wrong-password", error: "credentials" }} />
    </>
  ),
  A2CreateSignedIn: () => <CreateTable initialName="Maya" fixture={{ needsAccount: true, email: "maya@example.com" }} />,
  A3CreateSignedOut: () => <CreateTable initialName="Maya" fixture={{ needsAccount: true, email: null }} />,
  A4KeepSession: () => (
    <>
      <SessionEnded {...sessionEndedGuestFixture()} send={() => Promise.resolve()} now={ENDED_NOW} />
      <KeepSessionDialog tableName="Friday Night" email="maya@example.com" phone={frame === "phone"} busy={false} onKeep={noop} onCancel={noop} />
    </>
  ),
  A2AccountMenu: () => <LifetimeLedger ledger={lifetimeFixture()} actions={NO_ACTIONS} email="maya@example.com" menuOpen />,
  // A6 · Change password (2026-12-09): filled in and ready, the two refusals people meet most, and done.
  A6ChangePassword: () => changePassword({ current: "old-password", next: "new-password-2026", confirm: "new-password-2026" }),
  A6ChangePasswordMismatch: () => changePassword({ current: "old-password", next: "new-password-2026", confirm: "new-password-2025" }),
  A6ChangePasswordError: () => changePassword({ current: "wrong-password", next: "new-password-2026", confirm: "new-password-2026", error: "current" }),
  A6PasswordChanged: () => changePassword({ done: true }),
  // P5 · open sign-up (review pack, 2026-12-12). Over the landing page, where most sign-ups start.
  P5A1SignIn: () => over(<SignInDialog phone={frame === "phone"} onClose={noop} onSignedIn={noop} onForgot={noop} onCreate={noop} />),
  P5A7CreateAccount: () => over(<EmailStep purpose="signup" phone={phone} email="maya@example.com" onClose={noop} />),
  P5A7Challenge: () => over(<EmailStep purpose="signup" phone={phone} email="maya@example.com" onClose={noop} captcha={<TurnstileTest />} />),
  P5A7Error: () => over(<EmailStep purpose="signup" phone={phone} email="maya@example" error="invalid" onClose={noop} />),
  P5A8Code: () => over(<CodeStep purpose="signup" phone={phone} email="maya@example.com" code="" resendIn={42} onClose={noop} />),
  P5A8Wrong: () => over(<CodeStep purpose="signup" phone={phone} email="maya@example.com" code="482193" error="wrong" resendIn={18} onClose={noop} />),
  P5A8Expired: () => over(<CodeStep purpose="signup" phone={phone} email="maya@example.com" code="482193" error="expired" onClose={noop} />),
  P5A8Resent: () => over(<CodeStep purpose="signup" phone={phone} email="maya@example.com" code="" resent resendIn={60} onClose={noop} />),
  P5A8TooMany: () => over(<CodeStep purpose="signup" phone={phone} email="maya@example.com" code="113355" error="rate" resendIn={0} onClose={noop} />),
  P5A9CreatePassword: () => over(<PasswordStep purpose="signup" phone={phone} email="maya@example.com" next="new-password-2026" confirm="new-password-2026" onClose={noop} />),
  P5A9Mismatch: () => over(<PasswordStep purpose="signup" phone={phone} email="maya@example.com" next="new-password-2026" confirm="new-password-2025" onClose={noop} />),
  P5A9SetNew: () => over(<PasswordStep purpose="reset" phone={phone} email="maya@example.com" next="new-password-2026" confirm="new-password-2026" onClose={noop} />),
  P5A9Changed: () => over(<PasswordStep purpose="reset" phone={phone} email="maya@example.com" next="" confirm="" done onClose={noop} />),
  P5A10Reset: () => over(<EmailStep purpose="reset" phone={phone} email="maya@example.com" onClose={noop} />),
  P5A10Code: () => over(<CodeStep purpose="reset" phone={phone} email="maya@example.com" code="" resendIn={51} onClose={noop} />),
  P5A11FinishSetup: () => <LifetimeLedger ledger={lifetimeFixture()} actions={NO_ACTIONS} email="maya@example.com" menuOpen needsPassword />,
  P5E2HostLimit: () => <CreateTable initialName="Maya" fixture={{ needsAccount: true, email: "maya@example.com", error: "You have 2 open tables. End one to create another." }} />,
  P5E2DailyLimit: () => <CreateTable initialName="Maya" fixture={{ needsAccount: true, email: "maya@example.com", error: "You've created 10 tables in the last 24 hours. Try again later." }} />,
  P5E2Full: () => <CreateTable initialName="Maya" fixture={{ needsAccount: true, email: "maya@example.com", error: "Vegas is full right now. Try again later." }} />,
  // Second pack: the landing footer's links, and the toast after a new account (decisions 4 and 9).
  P5E1Footer: () => <Landing />,
  P5E1AccountCreated: () => <Landing toast="Account created. Welcome to Vegas." />,
  P5Privacy: () => <Privacy contact="vegas.contact@example.com" />,
  P5Terms: () => <Terms contact="vegas.contact@example.com" />,
};
function over(dialog: React.ReactElement) {
  return (
    <>
      <Landing />
      {dialog}
    </>
  );
}
function changePassword(initial: NonNullable<Parameters<typeof ChangePasswordDialog>[0]["initial"]>) {
  return (
    <>
      <LifetimeLedger ledger={lifetimeFixture()} actions={NO_ACTIONS} email="maya@example.com" />
      <ChangePasswordDialog email="maya@example.com" phone={frame === "phone"} onClose={noop} initial={initial} />
    </>
  );
}
const page = PAGES[name];
const { w, h } = frameSize(frame);
// The waiting room shows the invite link the host saved when creating the table.
if (fx) localStorage.setItem(`vegas.invite.${fx.view.tableId}`, "/t/friday-night");
// P2: the host's presets in this browser (the reference shows three).
localStorage.setItem("vegas.presets.v1", JSON.stringify(fx?.presets ?? []));
const noop = () => undefined;
/** The deck from fairness version 1's test vector (apps/server/test/fairness.test.ts), six players, NLHE, to the river. */
const VS_DECK = "Tc 7d 3c Jc 2h Ts 5c 3h 4c Qc 2s Jd 9c 8s 6h 9h 7s Qd Jh 3s 2d As Th 3d 7c Kh 4s 4d 8h 5d Td 9s 9d Qh Ad Ah 8c Ks 6c Js 2c Qs 6s Ac 4h Kc 7h 6d 8d Kd 5h 5s".split(" ");
function verify(outcome: VerifyOutcome, extra: Omit<VerdictInput, "outcome"> = {}) {
  const seeds = extra.playerSeeds ?? 6;
  const dealt = new Set([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 14, 15, 17, 19]);
  const burns = new Set([12, 16, 18]);
  return (
    <>
      <SessionEnded {...sessionEndedFixture()} send={() => Promise.resolve()} now={ENDED_NOW} verifiable />
      <VerifyShuffleDialog
        phone={frame === "phone"}
        hand={7}
        of={31}
        verdict={verdictOf({ outcome, ...extra })}
        serverCommit="d7bd2c437e3136b7d322b9626b0a3ed261332614191da37b394fa05903c5f04b"
        serverSeed="000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f"
        playerSeeds={outcome === "verified" ? `4eeac0e7… + ${seeds - 1} more · ${extra.mineUnused === "left-out" ? "yours not used" : "yours ends …faf3"}` : null}
        deck={VS_DECK}
        dealt={dealt}
        burns={burns}
        onClose={noop}
      />
    </>
  );
}
const send = (() => Promise.resolve({ type: "ACK" })) as never;

const reactRoot = createRoot(root);
const draw = (fx: Fixture | undefined, key: string) => reactRoot.render(
  <StrictMode key={key}>
    {page ? (
      page()
    ) : fx ? (
      <>
      <CounterTable
        view={fx.view}
        now={NOW}
        fit={realFit ?? { frame, scale: 1, left: 0, top: 0, width: w, height: h, wide: false }}
        onPickSeat={noop}
        selectedSeat={fx.seatRequest ?? null}
        reconnecting={fx.reconnecting ?? false}
        onRetry={noop}
        onResume={noop}
        reactions={fx.reactions ? new Map(fx.reactions.seats.map(([seat, ch]) => [seat, { emoji: REACTION_CHARS[ch]!, label: ch }])) : undefined}
        overlay={fx.reactions?.tray ? <div className={`t-react t-react--${frame}`}><ReactionTray onReact={noop} onPhrase={noop} /></div> : fx.seatRequest ? <SeatRequest view={fx.view} seat={fx.seatRequest} frame={frame} onClose={noop} send={send} /> : undefined}
        header={{ send, unread: 0, open: null, onPanel: noop, onAddChips: noop, onReactions: noop, reactionsOpen: fx.reactions?.tray ?? false, onEndSession: noop, requestsCollapsed: fx.approvalCollapsed ?? false, onRequests: noop, initialMenuOpen: fx.menu, toast: fx.toasts && frame === "phone" ? <PhoneToast toasts={fx.toasts} onDismiss={noop} /> : undefined, since: NOW - (2 * 60 + 14) * 60_000 }}
        notices={fx.toasts && frame === "desktop" ? <ToastStack toasts={fx.toasts} onDismiss={noop} /> : fx.view.requests.length + fx.view.chipRequests.length > 0 ? <HostApproval view={fx.view} frame={frame} send={send} collapsed={fx.approvalCollapsed ?? false} onCollapse={noop} /> : <HighHand view={fx.view} frame={frame} />}
        effects={
          fx.banner ? (
            <div className={`t-banner t-banner--${frame}`}>
              <ActionBanner player={fx.view.seats.find((s) => s.player?.nickname === fx.banner!.name)?.seat} name={fx.banner.name} text={fx.banner.text} phone={frame === "phone"} />
            </div>
          ) : undefined
        }
        console={{ send, pending: false, onAct: noop, onSit: noop, onAddChips: noop, onChat: noop, onSettings: noop, initialPreAction: fx.preAction, initialRaise: fx.raise }}
      />
      {fx.roster && <PlayersPanel view={fx.view} send={send} frame={frame} onClose={noop} initialMenu={fx.roster.menu} />}
      {fx.editStack && <StackEditor view={fx.view} player={fx.view.players.find((p) => p.alias === fx.editStack!.alias)!} send={send} frame={frame} onClose={noop} initial={fx.editStack} />}
      {fx.addChips !== undefined && <AddChips view={fx.view} frame={frame} send={send} onClose={noop} initial={fx.addChips} />}
      {fx.endSession && <EndSession ledger={fx.endSession} now={LEDGER_NOW} frame={frame} onCancel={noop} onEnd={noop} />}
      {fx.chat && <ChatPanel view={fx.view} messages={fx.chat.messages} send={send} frame={frame} docked={false} unread={fx.chat.unread ?? 0} onClose={noop} onTakeSeat={noop} />}
      {fx.handLog && <HandLog view={fx.view} lines={fx.handLog.lines} ledger={fx.handLog.ledger} frame={frame} docked={false} onClose={noop} onSettings={noop} />}
      {fx.ledger && <LedgerPanel ledger={fx.ledger.data} view={fx.view} send={send} frame={frame} onClose={noop} initialTab={fx.ledger.tab} now={LEDGER_NOW} />}
      {fx.settings && <SettingsWindow view={fx.view} send={send} tab={fx.settings} onTab={noop} onClose={noop} frame={frame} initialEdits={fx.edits} />}
      </>
    ) : (
      <ul style={{ fontFamily: "var(--font-sans)", color: "var(--color-text1)" }}>
        {[...Object.keys(PAGES), ...Object.keys(SCREENS)].map((k) => (
          <li key={k}>
            <a href={`/dev/screen/${k}?frame=desktop`}>{k} desktop</a> · <a href={`/dev/screen/${k}?frame=phone`}>phone</a>
          </li>
        ))}
      </ul>
    )}
  </StrictMode>,
);
draw(fx, "first");
// Layout: the layout checks look at over a thousand tables; each is drawn afresh in the same page (a new key mounts
// everything again), because loading the page for each one took a CI runner more than ten minutes.
if (name === "Layout") (window as unknown as { drawLayout: (query: string) => void }).drawLayout = (query) => flushSync(() => draw({ view: layoutView(layoutCase(new URLSearchParams(query))) }, query));
