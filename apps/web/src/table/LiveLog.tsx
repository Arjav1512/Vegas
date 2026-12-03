import type { LogLine } from "@vegas/protocol";
import { groupByHand } from "../game/feed";
import { Sheet } from "./Sheet";

/** Banner while the host has the live log on (amended INV-9): everyone knows the table's public actions are listed. */
export function LiveLogBanner({ onOpen }: { onOpen: () => void }) {
  return (
    <div className="livelog-banner" role="status">
      <span>The live log is on: everyone can read this table's public actions.</span>
      <button className="btn btn-small" onClick={onOpen}>
        Open log
      </button>
    </div>
  );
}

/** The live log: readable lines of public actions, newest hand first. Not downloadable during the session. */
export function LiveLogPanel({ lines, onClose }: { lines: readonly LogLine[]; onClose: () => void }) {
  const groups = groupByHand(lines);
  return (
    <Sheet title="Live log" onClose={onClose} footer={<span className="hint">Public actions only. Turned on by the host; not saved for download during the session.</span>}>
      {groups.length === 0 ? (
        <p className="hint">Nothing yet. Lines appear as the hand is played.</p>
      ) : (
        groups.map((g) => (
          <section key={g.handNumber} className="log-hand" aria-label={`Hand ${g.handNumber}`}>
            <h3>Hand {g.handNumber}</h3>
            <ol>
              {g.lines.map((l) => (
                <li key={l.id}>{l.text}</li>
              ))}
            </ol>
          </section>
        ))
      )}
    </Sheet>
  );
}
