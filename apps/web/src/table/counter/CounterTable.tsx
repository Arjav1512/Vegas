// The Counter table: header, rail and felt, seats, bets, pot and board, and your console, drawn on the fixed design
// stage (desktop 1440x900, phone 390x844) and scaled to the window (foundations §3). Presentation only: everything
// comes from the TableView and the models in game/, and every action goes out through the callbacks.
import type { TableView } from "@vegas/protocol";
import { useRef, type CSSProperties, type ReactNode } from "react";
import { anchorSeat, betSpot, hangsBet, ownBetSpot, pillOnTop, seatSlots, SHOWN, shownSeat, slotCenter, type Frame } from "../../game/seating";
import { bets, boardModel, bountyModel, gameLabel, potModel, seatModel } from "../../game/tableModel";
import { LAYOUT } from "../../styles/tokens";
import { BetChip, Board } from "../../ui/cards";
import { cx } from "../../ui/controls";
import { Pot, Seat, SeatPlate, TableFelt, type SeatReaction } from "../../ui/table";
import { BountyPill } from "../../ui/content";
import { Jackpot } from "./Jackpot";
import { PausedCard, ReconnectingBanner } from "../../ui/panels";
import { TableConsole, type TableConsoleProps } from "./TableConsole";
import { TableHeader, type TableHeaderProps } from "./TableHeader";
import { CONSOLE_SQUEEZE_MAX, handZoom, phoneSplit, type StageFit, type StageLayer } from "./useStage";
import { useTableMotion } from "./useTableMotion";
import { CountingNumber } from "./CountingNumber";
import { useMotionPlan } from "../motionPlan";
import "./counter.css";

export interface CounterTableProps {
  readonly view: TableView;
  readonly fit: StageFit;
  readonly now: number;
  readonly header: Omit<TableHeaderProps, "view" | "frame" | "now">;
  readonly console: Omit<TableConsoleProps, "view" | "frame" | "now">;
  /** Seat buttons for watchers: pick an open seat. Null when seats cannot be picked. */
  readonly onPickSeat: ((seat: number) => void) | null;
  /** Chips in flight, in % of the stage: drawn on the felt, under every card, seat and bet. */
  readonly chips?: ReactNode;
  /** Animation and reaction layers, positioned in % of the stage. */
  readonly effects?: ReactNode;
  /** Popovers anchored in stage coordinates (reactions tray, seat request). */
  readonly overlay?: ReactNode;
  /** Reactions showing now, by seat (P12): beside the reacting seat. */
  readonly reactions?: ReadonlyMap<number, SeatReaction> | undefined;
  /** Notice cards in stage coordinates (host approval). */
  readonly notices?: ReactNode;
  /** S8: the connection dropped; the banner offers Retry and the console dims. */
  readonly reconnecting?: boolean | undefined;
  readonly onRetry?: (() => void) | undefined;
  readonly onResume?: (() => void) | undefined;
  /** The seat a request is open for (S2): ringed on desktop, selected plate on phone. */
  readonly selectedSeat?: number | null | undefined;
}

/** "5 of 9 seated · NLH 1/2 · min 100" (host) or "5 of 9 seated · the host starts the game" (S4, S5; RQ-80: no range). */
function feltNote(view: TableView): string {
  const seated = view.seats.filter((s) => s.player).length;
  const count = `${seated} of ${view.config.maxSeats} seated`;
  return view.you.canManage ? `${count} · ${gameLabel(view)} · min ${view.config.minBuyIn}` : `${count} · the host starts the game`;
}

/** Phone felt note title: "Waiting to start" for the host, "Waiting for Maya" for a guest (S4, S5 phone). */
function feltTitle(view: TableView): string {
  if (view.you.canManage) return "Waiting to start";
  const host = view.seats.find((s) => s.player?.isHost)?.player?.nickname;
  return host ? `Waiting for ${host}` : "Waiting for the host";
}

function clockText(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function at(x: number, y: number, extra?: CSSProperties): CSSProperties {
  return { position: "absolute", left: x, top: y, ...extra };
}

export function CounterTable({ view, fit, now, header, console: consoleProps, onPickSeat, chips, effects, overlay, reactions, notices, selectedSeat, reconnecting, onRetry, onResume }: CounterTableProps) {
  const frame: Frame = fit.frame;
  const phone = frame === "phone";
  const anchor = anchorSeat(view);
  const slots = seatSlots(view.config.maxSeats, anchor);
  const pot = potModel(view);
  const rows = boardModel(view);
  const double = rows.length > 1;
  const L = phone ? LAYOUT.phone : LAYOUT.desktop;
  const boardPos = double ? (phone ? { x: L.doubleBoard.left - 34, y: L.doubleBoard.rows[0] } : { x: LAYOUT.desktop.doubleBoard.labelLeft, y: L.doubleBoard.rows[0] }) : { x: L.board.left, y: L.board.top };
  const result = pot && pot.tone !== "pot";
  const bounty = bountyModel(view);
  const paused = view.paused && view.status !== "RUNNING" && !view.ended;
  const stageRef = useRef<HTMLDivElement>(null);
  useTableMotion(stageRef, view.you.seat);
  const mp = useMotionPlan();
  // QA-12: on the phone the header and console are their own layer (never below their designed size) and the table
  // fits between them; the hero point and the banner follow.
  const split = phone ? (fit.split ?? phoneSplit(fit.width / fit.scale, fit.height / fit.scale, { scale: fit.scale, left: fit.left, top: fit.top })) : null;
  const table = (
    <>
        <TableFelt phone={phone} />
        {pot && (
          <div data-testid="pot" className="t-pot" style={result || (phone && double) ? at(L.pot.centerX, phone ? (double ? 242 : bounty ? 221 : 229) : 252, { transform: "translateX(-50%)" }) : at(L.pot.centerX, L.pot.centerY, { transform: "translate(-50%, -50%)" })}>
            {/* H4, H7 phone: with two rows or in a bomb pot the pot label is in the accent colour. */}
            <Pot phone={phone} label={pot.label} amount={mp?.plan.collect && pot.tone === "pot" ? <CountingNumber value={pot.amount} count={{ from: mp.plan.collect.from, delayMs: mp.plan.collect.at, durationMs: mp.plan.collect.duration, key: mp.key }} /> : pot.amount} tone={phone && pot.tone === "pot" && (double || view.hand?.bombPot) ? "win" : pot.tone} hand={pot.hand} />
          </div>
        )}
        {!view.started && !view.ended &&
          (phone ? (
            <div className="t-felt-note t-felt-note--phone" style={{ left: L.pot.centerX, top: 380 }}>
              <span className="t-felt-note__title">{feltTitle(view)}</span>
              <span>
                {view.seats.filter((s) => s.player).length} of {view.config.maxSeats} seated
              </span>
            </div>
          ) : (
            <p className="t-felt-note" style={{ left: L.pot.centerX, top: 388 }}>
              {feltNote(view)}
            </p>
          ))}
        {(view.hand || view.started) && (
          <div data-testid="board" className="t-board" style={at(boardPos.x, boardPos.y)}>
            <Board phone={phone} rows={rows.map((r) => ({ cards: r.cards, states: r.states, label: r.label, tag: r.tag, winner: r.winner }))} rabbit={Boolean(view.hand?.rabbit)} />
          </div>
        )}
        {bets(view).map((b) => {
          const slot = slots.get(b.seat);
          const m = slot ? seatModel(view, b.seat, now) : null;
          // Your own seat is the console: your bet lies on the felt in front of it.
          const c = slot && m ? { ...betSpot(frame, slot, m.cards?.length, m.backs > 0), hangs: hangsBet(frame, slot) } : b.seat === anchor ? ownBetSpot(frame, rows.length) : null;
          if (!c || c.anchor === "plate") return null; // "plate": drawn in the seat's own plate, below
          return (
            <div key={b.seat} data-testid={`bet-${b.seat}`} data-bet-seat={b.seat} className={cx("t-bet", c.hangs && "t-bet--hangs", !slot && "t-bet--own")} style={at(c.x, c.y, { transform: `translate(${c.anchor === "left" ? "0" : c.anchor === "right" ? "-100%" : "-50%"}, -50%)` })}>
              <BetChip amount={b.amount} phone={phone} />
            </div>
          );
        })}
        {[...slots].map(([seat, slot]) => {
          const m = seatModel(view, seat, now);
          const shown = m.state === "showdown" && m.cards ? shownSeat(frame, slot, m.cards.length) : null;
          const c = shown ?? slotCenter(frame, slot);
          const plate = shown ? SHOWN.phone : LAYOUT.phone.plate;
          const pick = m.state === "empty" && onPickSeat ? () => onPickSeat(seat) : undefined;
          const common = {
            state: m.state,
            name: m.name,
            stack: m.stack,
            seatNumber: seat,
            backs: m.backs,
            lit: m.lit,
            secondsLeft: m.secondsLeft,
            totalSeconds: m.totalSeconds,
            paused,
            dealer: m.dealer,
            cards: m.cards,
            result: m.result,
            used: m.used,
            // H8: the phone shows the bounty total only, so folded seats drop their "−5".
            pill: phone && m.state === "folded" ? undefined : m.pill,
            // #4 the stack counts up as this seat's award chips land.
            stackNode: (() => {
              const won = mp?.plan.awards.filter((a) => a.seat === seat) ?? [];
              if (!mp || won.length === 0) return undefined;
              const amount = won.reduce((a, w) => a + w.amount, 0);
              return <CountingNumber value={String(m.stack)} count={{ from: m.stack - amount, delayMs: won[0]!.at, durationMs: won[0]!.duration, key: mp.key }} />;
            })(),
            reaction: reactions?.get(seat),
            onClick: pick,
            selected: selectedSeat === seat,
            offline: m.offline,
          } as const;
          return phone ? (
            <div key={seat} data-testid={`seat-${seat}`} className="t-seat" style={at(c.x - plate.width / 2, c.y - plate.height / 2)}>
              <SeatPlate {...common} pillOnTop={pillOnTop(frame, slot)} bet={hangsBet(frame, slot) && shown ? bets(view).find((b) => b.seat === seat)?.amount : undefined} />
            </div>
          ) : (
            <div key={seat} data-testid={`seat-${seat}`} className="t-seat" style={at(c.x + LAYOUT.desktop.seatBox.offsetX, c.y + LAYOUT.desktop.seatBox.offsetY, shown?.shift ? ({ "--shift": `${shown.shift}px` } as CSSProperties) : undefined)}>
              <Seat {...common} />
            </div>
          );
        })}
        {/* H8: the 7-2 bounty under the board (phone: between the pot and the board). */}
        {bounty && (
          <div className="t-bounty" style={at(L.pot.centerX, phone ? 302 : 500, { transform: "translateX(-50%)" })}>
            <BountyPill phone={phone} payers={bounty.payers.length} each={bounty.each} total={bounty.total} />
          </div>
        )}
        {chips && <div className="t-chips">{chips}</div>}
        {effects && <div className="t-fx">{effects}</div>}
    </>
  );
  const consoleAt = split
    ? at((split.chrome.width - split.chrome.consoleWidth) / 2, split.chrome.height - split.chrome.bottom - (L.console.height - split.chrome.squeeze))
    : at(L.console.left, L.console.top);
  const chrome = (
    <>
        <div className="t-console" data-testid={view.you.seat !== null ? "hero" : "console"} style={consoleAt}>
          <TableConsole {...consoleProps} view={view} frame={frame} now={now} dimmed={paused || reconnecting} />
        </div>
        <div className="t-header-slot">
          <TableHeader {...header} view={view} frame={frame} now={now} toast={phone && reconnecting ? <ReconnectingBanner phone onRetry={onRetry} /> : header.toast} />
        </div>
        {reconnecting && !phone && (
          <div className="t-reconnect">
            <ReconnectingBanner onRetry={onRetry} />
          </div>
        )}
        {paused && (
          <div className="t-paused" data-testid="paused">
            <div className="c-scrim" aria-hidden="true" />
            <div className="t-paused__card" style={phone ? { left: 32, top: 220 } : { left: 530, top: 230 }}>
              <PausedCard phone={phone} ago={view.pausedAt ? clockText(now - view.pausedAt) : undefined} byYou={view.you.isHost} canResume={view.you.canManage} onResume={onResume} restart={view.pauseReason === "RESTART" || view.pauseReason === "RESTART_HAND_CANCELLED" ? view.pauseReason : undefined} />
            </div>
          </div>
        )}
        {notices}
        <Jackpot view={view} frame={frame} now={now} />
        {overlay}
    </>
  );
  const [w, h]: readonly [number, number] = phone ? LAYOUT.frame.phone : LAYOUT.frame.desktop;
  const layer = (l: StageLayer, height: number = h): CSSProperties => ({ left: l.left, top: l.top, width: w, height, transform: `scale(${l.scale})` });
  return (
    <div ref={stageRef} className={`t-app t-app--${frame}`} data-testid="table" data-hand={view.handNumber} data-live={mp ? "" : undefined}>
      {split ? (
        <>
          <div className="t-stage" style={{ ...layer(split.table), "--banner-top": `${split.bannerTop}px` } as CSSProperties}>
            {table}
          </div>
          <div
            className="t-stage t-chrome"
            data-testid="phone-chrome"
            style={
              {
                ...layer(split.chrome, split.chrome.height),
                width: split.chrome.width,
                "--chrome-h": `${split.chrome.height}px`,
                "--console-bottom": `${split.chrome.bottom}px`,
                "--console-w": `${split.chrome.consoleWidth}px`,
                "--sq": `${split.chrome.squeeze}px`,
                "--sq-k": split.chrome.squeeze / CONSOLE_SQUEEZE_MAX,
                "--hand-zoom": handZoom(split.chrome.squeeze),
              } as CSSProperties
            }
          >
            {chrome}
          </div>
        </>
      ) : (
        <div className="t-stage" style={layer(fit)}>
          {table}
          {chrome}
        </div>
      )}
    </div>
  );
}
