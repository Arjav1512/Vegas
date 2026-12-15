// E8 · Verify shuffle (docs/design-system/screens/E8VerifyShuffle.md; docs/verifiable-shuffle.md). Review frames
// (2026-12-14): presentation only, not wired. After the session: the hand's status, the commitment made before the
// deal, the revealed server seed, player seeds (none in fairness version 1's first release: "server seed only"), and
// the recomputed deck with the dealt cards outlined. A Dialog on desktop, a full Sheet on phones.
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

export function VerifyShuffleDialog({ phone, hand, of, outcome, serverCommit, serverSeed, playerSeeds, deck, dealt, burns, onClose }: { phone: boolean; hand: number; of: number; outcome: VerifyOutcome; serverCommit: string; serverSeed: string; playerSeeds: string | null; deck: readonly string[]; dealt: ReadonlySet<number>; burns: ReadonlySet<number>; onClose: () => void }) {
  const st = STATUS[outcome];
  const body = (
    <div className="t-verify">
      <VerifyStatus ok={st.ok} title={st.title} body={st.body} />
      <HexLine label="1 · Commitment, published before the deal (SHA-256)" value={serverCommit} />
      <HexLine label="2 · Server seed, revealed when the session ended" value={serverSeed} />
      <HexLine label="3 · Player seeds" value={playerSeeds ?? "None this hand: dealt from the server seed alone"} />
      <p className="t-verify__step">4 · Deck order, recomputed</p>
      <FoldedNote>The deck order includes folded and mucked cards. That's why it's revealed only after the session, and only to its players.</FoldedNote>
      <DeckGrid cards={deck} dealt={dealt} burns={burns} phone={phone} />
    </div>
  );
  const footer = (
    <>
      <Button variant="ghost" size="s">
        How it works
      </Button>
      <Button icon="download">Proof file</Button>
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
