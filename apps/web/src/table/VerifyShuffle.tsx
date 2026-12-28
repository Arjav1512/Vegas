// E8 · Verify shuffle (docs/design-system/screens/E8VerifyShuffle.md; docs/verifiable-shuffle.md). Approved
// 2026-12-15 (V7–V9; D4: each hash row's label above its value, as the E8 reference). After the session: the hand's
// status, the commitment made before the deal, the revealed server seed, player seeds ("server seed only" until
// phase 2), and the recomputed deck with the cards this device saw outlined. A Dialog on desktop, a full Sheet on phones.
import { useState } from "react";
import { Button } from "../ui/controls";
import { DeckGrid, FoldedNote, HexLine, VerifyStatus } from "../ui/content";
import { Dialog, Sheet } from "../ui/panels";
import type { IconName } from "../ui/Icon";
import "./verify.css";

export type VerifyOutcome = "verified" | "server-only" | "mismatch";

/** What the dialog's verdict depends on: one hand's checks (lib/fairness HandResult), and the session around it. */
export interface VerdictInput {
  readonly outcome: VerifyOutcome;
  readonly detail?: string | undefined;
  /** Player seeds mixed in, and committed ones that weren't. */
  readonly playerSeeds?: number;
  readonly missing?: number;
  /** Times the server opened this hand's shuffle (more than 1: restarted). */
  readonly openings?: number;
  /** This browser's seed was sent and isn't in the deck. */
  readonly mineUnused?: "left-out" | "restarted" | null;
  /** This session, for this device: hands checked, hands with a missing seed or a restart, and with its seed unused. */
  readonly session?: { readonly hands: number; readonly warned: number; readonly mineUnused: number } | undefined;
}
export interface Verdict {
  /** `alert`: verified, but a strong warning. `bad`: it didn't verify. */
  readonly tone: "ok" | "warn" | "alert" | "bad";
  readonly icon: IconName;
  readonly title: string;
  readonly body: string;
}

/**
 * The hand's verdict. A hand with a missing seed or a restarted shuffle never reads "Deck matches its commitment", and this
 * browser's own seed sent but not used is the stronger warning (owner, 2026-12-16; frames approved, B1).
 */
export function verdictOf({ outcome, detail, playerSeeds = 0, missing = 0, openings = 1, mineUnused = null, session }: VerdictInput): Verdict {
  if (outcome === "mismatch") {
    const body = "The revealed seed doesn't give the deck that was dealt. Download the proof file and tell the host.";
    return { tone: "bad", icon: "x", title: "This hand didn't verify", body: detail ? `${body} ${detail}` : body };
  }
  const ofAll = `${missing} of ${playerSeeds + missing} player seeds`;
  const times = (n: number, what: string) => (session && n > 1 ? ` ${what} in ${n} of your ${session.hands} hands.` : "");
  if (mineUnused) {
    const again = `${times(session?.mineUnused ?? 0, "It happened")} If it keeps happening, don't rely on this table's shuffle.`;
    return mineUnused === "restarted"
      ? { tone: "alert", icon: "shuffle", title: "Shuffle restarted after your seed was sent", body: `The server had your seed, then started this hand's shuffle again. That should be very rare.${again}` }
      : { tone: "alert", icon: "minus", title: "Your seed was sent but not used", body: `The deck was locked before the deal, but your seed isn't in it${missing > 1 ? `: ${ofAll} are missing` : ""}. A slow connection can do this once.${again}` };
  }
  const often = times(session?.warned ?? 0, "A seed was missing or the shuffle restarted");
  if (openings > 1) {
    return {
      tone: "warn",
      icon: "shuffle",
      title: missing > 0 ? `Deck matches · shuffle restarted, ${ofAll} missing` : "Deck matches · this hand's shuffle was restarted",
      // Plain words (owner, 2026-12-16): friends see this after every server update during a game. The hand in play at the
      // restart is cancelled; this is the next one.
      body: `The server restarted${openings > 2 ? ` ${openings - 1} times` : ""} before this hand was dealt (for example, for an update), so its shuffle was started again. The deck was still locked before the deal.${often}`,
    };
  }
  if (missing > 0) return { tone: "warn", icon: "minus", title: `Deck matches · ${ofAll} missing`, body: `The deck was locked before the deal, but not every player's seed was mixed in. A lost connection does this.${often}` };
  if (outcome === "server-only") return { tone: "ok", icon: "shield", title: "Deck matches its commitment · server seed only", body: "The deck was locked before the deal. No player seeds were mixed in for this hand." };
  return { tone: "ok", icon: "shield", title: "Deck matches its commitment", body: "This deck order was locked before the first card was dealt." };
}

/** The owner's wording (2026-12-15), also in game-rules.md §4.5. */
export const REVEAL_NOTE = "After the session, players who were dealt into a hand can check its shuffle. That shows every card dealt in the hand, including folded ones.";
/** Shown behind "How it works" (owner, 2026-12-27): honest for a friendly game, not a casino-grade claim. */
export const WHAT_IT_PROVES = "What this checks: the cards dealt match a deck that was locked before the deal. What it can't show: whether the person running the server influenced the shuffle or saw the cards.";
/** The full write-up, linked under the explainer (owner, 2026-12-28). */
export const FULL_DETAILS_URL = "https://github.com/Arjav1512/Vegas/blob/main/docs/verifiable-shuffle.md";

export function VerifyShuffleDialog({
  phone,
  hand,
  of,
  verdict,
  serverCommit,
  serverSeed,
  playerSeeds,
  deck,
  dealt,
  burns,
  onProof,
  onClose,
}: {
  phone: boolean;
  hand: number;
  of: number;
  verdict: Verdict;
  serverCommit: string;
  serverSeed: string;
  playerSeeds: string | null;
  deck: readonly string[];
  dealt: ReadonlySet<number>;
  burns: ReadonlySet<number>;
  onProof?: (() => void) | undefined;
  onClose: () => void;
}) {
  const copy = (v: string) => () => void navigator.clipboard?.writeText(v).catch(() => undefined);
  const [how, setHow] = useState(false);
  const body = (
    <div className="t-verify">
      <VerifyStatus {...verdict} />
      <HexLine stacked label="1 · Commitment, published before the deal (SHA-256)" value={serverCommit} onCopy={copy(serverCommit)} />
      <HexLine stacked label="2 · Server seed, revealed when the session ended" value={serverSeed} onCopy={copy(serverSeed)} />
      <HexLine stacked label="3 · Player seeds" value={playerSeeds ?? "None this hand: dealt from the server seed alone"} onCopy={playerSeeds ? copy(playerSeeds) : undefined} />
      <p className="t-verify__step">4 · Deck order, recomputed</p>
      <FoldedNote>{REVEAL_NOTE}</FoldedNote>
      {how && (
        <>
          <p className="t-verify__how">{WHAT_IT_PROVES}</p>
          <p className="t-verify__how">
            <a className="t-verify__link" href={FULL_DETAILS_URL} target="_blank" rel="noreferrer">
              Full details
            </a>
          </p>
        </>
      )}
      {deck.length > 0 && <DeckGrid cards={deck} dealt={dealt} burns={burns} phone={phone} />}
    </div>
  );
  const footer = (
    <>
      {/* SPEC-GAP: "How it works" now reveals the plain-language explainer in the dialog (owner, 2026-12-27) instead of opening the doc. */}
      <Button variant="ghost" size="s" aria-expanded={how} onClick={() => setHow((v) => !v)}>
        How it works
      </Button>
      <Button icon="download" onClick={onProof} disabled={!onProof}>
        Proof file
      </Button>
      <Button variant="primary" onClick={onClose}>
        Done
      </Button>
    </>
  );
  const title = `Verify shuffle · Hand #${hand} of ${of}`;
  return phone ? (
    <Sheet title={title} onClose={onClose} footer={footer}>
      {body}
    </Sheet>
  ) : (
    <Dialog title={title} width={700} onClose={onClose} footer={footer}>
      {body}
    </Dialog>
  );
}
