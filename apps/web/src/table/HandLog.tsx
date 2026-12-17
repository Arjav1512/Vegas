// Hand log (docs/design-system/screens/P10HandLogOff.md, P10HandLogOn.md): with the live log off, a note (and, for
// the host, "Turn on in settings"); with it on, the current hand by street with a LIVE marker. Finished hands are
// always listed (shuffle verification isn't built, so nothing promises it; owner, 2026-12-09). Desktop: a float panel at the right
// (docked at >= 1656 px, NEW); phone: a sheet. "Download hands" is deferred, so it shows disabled.
import type { LedgerView, LogLine, TableView } from "@vegas/protocol";
import { useEffect } from "react";
import type { Frame } from "../game/seating";
import { finishedHands, logHands, logRows } from "../game/handlog";
import { gameLabel } from "../game/tableModel";
import { Button, SectionHeader } from "../ui/controls";
import { HandText } from "../ui/HandText";
import { EmptyState, LogCard } from "../ui/content";
import { FloatPanel, LiveLogNote, PanelRail, Sheet } from "../ui/panels";
import { useFloatCollapse } from "./useFloatCollapse";

const hhmm = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });

/** "K♥ 9♠ 4♦" → inline cards (suits coloured as the design's log cards). */
function Board({ cards }: { cards: string }) {
  return (
    <span className="t-log__cards">
      {cards.split(" ").filter(Boolean).map((c, i) => (
        <LogCard key={i} card={toCode(c)} />
      ))}
    </span>
  );
}

const SUIT_CODE: Record<string, string> = { "♠": "s", "♥": "h", "♦": "d", "♣": "c" };
function toCode(c: string): string {
  const suit = SUIT_CODE[c.slice(-1)] ?? "s";
  const rank = c.slice(0, -1) === "10" ? "T" : c.slice(0, -1);
  return `${rank}${suit}`;
}

export function HandLog({ view, lines, ledger, frame, docked, onClose, onSettings }: { view: TableView; lines: readonly LogLine[]; ledger: LedgerView | null; frame: Frame; docked: boolean; onClose: () => void; onSettings: () => void }) {
  // The float panel is not modal (the table stays usable), but Escape still closes it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  const { collapsed, expand } = useFloatCollapse(view, frame, docked);
  const live = view.config.liveLog;
  const hands = logHands(lines);
  const running = view.hand !== null && view.hand.status !== "CLOSED" && !view.hand.result ? view.handNumber : null;
  const current = running !== null ? hands.find((h) => h.handNumber === running) : undefined;
  const finished = finishedHands(ledger, hands, view.you.alias, running);
  const actor = view.turn ? (view.turn.seat === view.you.seat ? "You" : view.seats.find((s) => s.seat === view.turn!.seat)?.player?.nickname) : null;
  const body = (
    <div className="t-log">
      {live ? (
        <LiveLogNote>The live log is on: everyone at this table can read it.</LiveLogNote>
      ) : (
        <EmptyState icon="log" dashed title="The host has turned off the live log" body="Finished hands stay listed below.">
          {view.you.canManage && (
            <Button icon="settings" onClick={onSettings}>
              Turn on in settings
            </Button>
          )}
        </EmptyState>
      )}
      {live && current && (
        <section className="t-log__hand t-log__hand--live" aria-label={`Hand ${current.handNumber}`}>
          <header className="t-log__head">
            <span className="t-log__title">Hand #{current.handNumber}</span>
            <span className="t-log__meta">{current.header.replace(/^[^·]*·/, `${gameLabel(view)} ·`)}</span>
          </header>
          {/* Verifiable shuffle (review frames): the deck commitment, made before the deal, for the hand in play. */}
          {view.fairness && view.fairness.hand === current.handNumber && (
            <span className="t-log__meta">
              Deck locked before the deal · <span className="num">{view.fairness.deckCommit.slice(0, 8)}…{view.fairness.deckCommit.slice(-4)}</span>
            </span>
          )}
          {current.streets.map((s, i) => (
            <div key={i} className="t-log__street">
              <span className="t-log__street-name">
                {s.name}
                {s.cards && <Board cards={s.cards} />}
              </span>
              {logRows(s.lines, view.you.nickname).map((r, j) => (
                <span key={j} className={r.quiet ? "t-log__line t-log__line--quiet" : "t-log__line"}>
                  <HandText text={r.text} />
                </span>
              ))}
            </div>
          ))}
          {actor && (
            <span className="t-log__line t-log__line--live">
              {actor} to act
              <span className="t-log__live">
                <span className="t-log__dot" aria-hidden="true" />
                LIVE
              </span>
            </span>
          )}
        </section>
      )}
      <SectionHeader>Finished hands</SectionHeader>
      {finished.length === 0 && <EmptyState icon="log" title="No finished hands yet" body="Each hand is listed here when it ends." />}
      {finished.map((h, i) =>
        i === 0 ? (
          <section key={h.handNumber} className="t-log__hand" aria-label={`Hand ${h.handNumber}`}>
            <header className="t-log__head">
              <span className="t-log__title">Hand #{h.handNumber}</span>
              <span className="t-log__meta num">{hhmm(h.at)}</span>
            </header>
            <span className="t-log__summary">
              <HandText text={h.summary} />
            </span>
            {/* SPEC-GAP: the board is shown when the live log had it; with the log off only the result is known. */}
            {h.board && (
              <span className="t-log__foot">
                <span className="t-log__board">
                  Board <Board cards={h.board} />
                </span>
              </span>
            )}
          </section>
        ) : (
          <section key={h.handNumber} className="t-log__hand t-log__hand--row" aria-label={`Hand ${h.handNumber}`}>
            <span className="t-log__title">Hand #{h.handNumber}</span>
            <span className="t-log__meta">
              <HandText text={h.summary} />
            </span>
          </section>
        ),
      )}
    </div>
  );
  // Download hands: DEFERRED (NEW-FUNCTIONALITY.md), shown disabled.
  const footer = (
    <Button icon="download" size="l" block disabled title="Coming later">
      Download hands
    </Button>
  );
  if (collapsed) return <PanelRail icon="log" label="Hand log" onExpand={expand} style={{ position: "fixed", right: 12, top: 72 }} />;
  if (frame === "phone") {
    return (
      <Sheet title="Hand log" sub={live ? "Updates live" : view.name} onClose={onClose} top={200} className="t-log-sheet">
        {body}
      </Sheet>
    );
  }
  return (
    <FloatPanel title="Hand log" sub={live ? "Updates live" : view.name} mode={docked ? "docked" : "float"} onClose={onClose} footer={footer} className="t-log-panel">
      {body}
    </FloatPanel>
  );
}
