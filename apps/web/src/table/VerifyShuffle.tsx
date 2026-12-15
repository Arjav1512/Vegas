// E8 · Verify shuffle (docs/design-system/screens/E8VerifyShuffle.md; docs/verifiable-shuffle.md). Approved
// 2026-12-15 (V7–V9; D4: each hash row's label above its value, as the E8 reference). After the session: the hand's
// status, the commitment made before the deal, the revealed server seed, player seeds ("server seed only" until
// phase 2), and the recomputed deck with the cards this device saw outlined. A Dialog on desktop, a full Sheet on phones.
import { Button } from "../ui/controls";
import { DeckGrid, FoldedNote, HexLine, VerifyStatus } from "../ui/content";
import { Dialog, Sheet } from "../ui/panels";
import "./verify.css";

export type VerifyOutcome = "verified" | "server-only" | "mismatch";

const STATUS: Record<VerifyOutcome, { ok: boolean; title: string; body: string }> = {
  verified: { ok: true, title: "Shuffle verified", body: "This deck order was locked before the first card was dealt." },
  "server-only": { ok: true, title: "Shuffle verified · server seed only", body: "The deck was locked before the deal. No player seeds were mixed in for this hand." },
  mismatch: { ok: false, title: "This hand didn't verify", body: "The revealed seed doesn't give the deck that was dealt. Download the proof file and tell the host." },
};

/** The owner's wording (2026-12-15), also in game-rules.md §4.5. */
export const REVEAL_NOTE = "After the session, players who were dealt into a hand can check its shuffle. That shows every card dealt in the hand, including folded ones.";
export const HOW_IT_WORKS = "https://github.com/Arjav1512/Vegas/blob/main/docs/verifiable-shuffle.md";

export function VerifyShuffleDialog({
  phone,
  hand,
  of,
  outcome,
  detail,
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
  outcome: VerifyOutcome;
  detail?: string | undefined;
  serverCommit: string;
  serverSeed: string;
  playerSeeds: string | null;
  deck: readonly string[];
  dealt: ReadonlySet<number>;
  burns: ReadonlySet<number>;
  onProof?: (() => void) | undefined;
  onClose: () => void;
}) {
  const st = STATUS[outcome];
  const copy = (v: string) => () => void navigator.clipboard?.writeText(v).catch(() => undefined);
  const body = (
    <div className="t-verify">
      <VerifyStatus ok={st.ok} title={st.title} body={detail ? `${st.body} ${detail}` : st.body} />
      <HexLine stacked label="1 · Commitment, published before the deal (SHA-256)" value={serverCommit} onCopy={copy(serverCommit)} />
      <HexLine stacked label="2 · Server seed, revealed when the session ended" value={serverSeed} onCopy={copy(serverSeed)} />
      <HexLine stacked label="3 · Player seeds" value={playerSeeds ?? "None this hand: dealt from the server seed alone"} onCopy={playerSeeds ? copy(playerSeeds) : undefined} />
      <p className="t-verify__step">4 · Deck order, recomputed</p>
      <FoldedNote>{REVEAL_NOTE}</FoldedNote>
      {deck.length > 0 && <DeckGrid cards={deck} dealt={dealt} burns={burns} phone={phone} />}
    </div>
  );
  const footer = (
    <>
      <Button variant="ghost" size="s" onClick={() => window.open(HOW_IT_WORKS, "_blank", "noopener")}>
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
