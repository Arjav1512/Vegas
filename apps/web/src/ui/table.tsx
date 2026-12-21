// Counter table pieces: Table (rail, felt, front edge), Avatar, Seat (desktop), Seat plate (phone), Pot, Timers.
// Specs: docs/design-system/components/{table,avatar,seat,seat-plate,pot,timer}.md and foundations §3.3-3.4.
import type { CSSProperties, ReactNode } from "react";
import { cx } from "./controls";
import { AmountPill, type PillVariant } from "./controls";
import { BetChip, CardBacks, DealerButton, PlayingCard } from "./cards";
import { HandText } from "./HandText";
import { Icon } from "./Icon";
import { Emoji, type EmojiName } from "./content";
import "./table.css";

// ---------------------------------------------------------------- Table

/** Rail, felt, inner arc and front edge, absolutely placed in a stage (desktop 1440x900 or phone 390x844). */
export function TableFelt({ phone }: { readonly phone?: boolean | undefined }) {
  return (
    <div className={cx("c-table", phone ? "c-table--phone" : "c-table--desktop")} aria-hidden="true">
      <div className="c-table__rail" />
      <div className="c-table__felt" />
      {!phone && <div className="c-table__arc" />}
      <div className="c-table__edge" />
    </div>
  );
}

// ---------------------------------------------------------------- Avatar

export type AvatarVariant = "plain" | "in" | "acting" | "you" | "folded" | "away" | "pending" | "empty" | "wait";

export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0]![0]! + words[1]![0]!).toUpperCase();
  return name.trim().slice(0, 2).toUpperCase();
}

export interface AvatarProps {
  readonly name?: string | undefined;
  /** 56 seat, 72 you, 26 phone plate, 34-36 list, 26-28 row, 22-24 tiny. */
  readonly size?: number | undefined;
  readonly variant?: AvatarVariant | undefined;
  readonly phone?: boolean | undefined;
  /** The player's seat (1 to 9): their own colour, the same for everyone at the table (owner, 2026-12-20). */
  readonly player?: number | null | undefined;
  readonly children?: ReactNode;
  readonly className?: string | undefined;
  /** The clock badge on away and pending avatars; E4 phone draws the dashed avatar without it. */
  readonly badge?: boolean | undefined;
}

export function Avatar({ name = "", size = 36, variant = "plain", phone, children, className, badge = true, player }: AvatarProps) {
  const border = size >= 56 ? 2 : 1.5;
  const coloured = Boolean(player) && variant !== "empty" && variant !== "pending";
  const font = size >= 72 ? 20 : size >= 56 ? 16 : size <= 26 ? 11 : Math.round(size / 3);
  return (
    <span
      className={cx("c-avatar", `c-avatar--${variant}`, coloured && "c-avatar--player", phone && "c-avatar--phone", className)}
      style={{ "--size": `${size}px`, "--bw": `${border}px`, "--font": `${font}px`, ...(coloured ? { "--player": `var(--color-player${player})`, "--player-ring": `var(--color-player${player}-ring)` } : {}) } as CSSProperties}
      aria-hidden="true"
    >
      {variant === "empty" ? <Icon name="plus" size={phone ? 20 : 22} stroke={2} /> : <span className="c-avatar__initials">{initials(name)}</span>}
      {badge && (variant === "away" || variant === "pending") && (
        <span className={cx("c-avatar__badge", variant === "away" ? "is-warning" : "is-accent")} style={{ "--badge": `${phone ? 16 : 22}px` } as CSSProperties}>
          <Icon name="clock" size={phone ? 11 : 14} stroke={2.2} />
        </span>
      )}
      {children}
    </span>
  );
}

// ---------------------------------------------------------------- Timers

/** M:SS, as every timer shows its value in text. */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

const WARN_AT = 5;

export function TimerPill({ seconds, phone, paused }: { readonly seconds: number; readonly phone?: boolean | undefined; readonly paused?: boolean | undefined }) {
  const warning = seconds <= WARN_AT && !paused;
  return <span className={cx("c-timer-pill", "num", phone && "c-timer-pill--phone", warning && "is-warning")}>{clock(seconds)}</span>;
}

/** Seat ring: 72 around the 56 avatar (r33, stroke 3), progress from 12 o'clock. */
export function TimerRing({ seconds, total, paused }: { readonly seconds: number; readonly total: number; readonly paused?: boolean | undefined }) {
  const c = 2 * Math.PI * 33;
  const frac = total > 0 ? Math.max(0, Math.min(1, seconds / total)) : 0;
  return (
    <svg className={cx("c-ring", seconds <= WARN_AT && !paused && "is-warning")} width="72" height="72" viewBox="0 0 72 72" aria-hidden="true">
      <circle cx="36" cy="36" r="33" className="c-ring__track" />
      <circle cx="36" cy="36" r="33" className="c-ring__progress" strokeDasharray={`${c * frac} ${c}`} transform="rotate(-90 36 36)" />
    </svg>
  );
}

/** Console bar: 3px accent at the top of the console, width = remaining fraction. */
export function TimerBar({ seconds, total }: { readonly seconds: number; readonly total: number }) {
  const frac = total > 0 ? Math.max(0, Math.min(1, seconds / total)) : 0;
  return <span className={cx("c-timer-bar", seconds <= WARN_AT && "is-warning")} style={{ width: `${frac * 100}%` }} aria-hidden="true" />;
}

/** Vote ring 44 (r19, stroke 3) with the seconds in the middle. */
export function VoteRing({ seconds, total }: { readonly seconds: number; readonly total: number }) {
  const c = 2 * Math.PI * 19;
  const frac = total > 0 ? Math.max(0, Math.min(1, seconds / total)) : 0;
  return (
    <span className={cx("c-vote-ring", seconds <= WARN_AT && "is-warning")} role="timer" aria-label={`${Math.ceil(seconds)} seconds left`}>
      <svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true">
        <circle cx="22" cy="22" r="19" className="c-ring__track" />
        <circle cx="22" cy="22" r="19" className="c-ring__progress" strokeDasharray={`${c * frac} ${c}`} transform="rotate(-90 22 22)" />
      </svg>
      <span className="c-vote-ring__value num">{Math.ceil(seconds)}</span>
    </span>
  );
}

// ---------------------------------------------------------------- Seat (desktop)

export type SeatState = "in" | "acting" | "folded" | "away" | "empty" | "pending" | "wait" | "showdown";

export interface SeatProps {
  readonly state: SeatState;
  readonly name?: string | undefined;
  readonly stack?: number | undefined;
  /** Replaces the stack's text, e.g. a stack counting up as award chips land (#4). */
  readonly stackNode?: ReactNode;
  readonly seatNumber?: number | undefined;
  /** Opponent card backs while in the hand (2, 3 Pineapple, 4 Omaha). */
  readonly backs?: number | undefined;
  /** The table rests on what this player just did: lit like an acting seat, without a clock (pacing). */
  readonly lit?: boolean | undefined;
  readonly secondsLeft?: number | undefined;
  readonly totalSeconds?: number | undefined;
  readonly paused?: boolean | undefined;
  readonly dealer?: boolean | undefined;
  /** Showdown: the cards replace the avatar; win / show / lose. */
  readonly cards?: readonly string[] | undefined;
  readonly result?: "win" | "show" | "lose" | undefined;
  /** Indexes of cards that played in the winning hand (rise 8). */
  readonly used?: readonly number[] | undefined;
  readonly pill?: { readonly text: string; readonly variant: PillVariant } | undefined;
  readonly reaction?: SeatReaction | undefined;
  readonly onClick?: (() => void) | undefined;
  /** Seat request open for this seat: accent ring 64 + 6px tint halo (seat-request.md). */
  readonly selected?: boolean | undefined;
  /** The player's connection dropped (QA-03). */
  readonly offline?: boolean | undefined;
  readonly className?: string | undefined;
  readonly style?: CSSProperties | undefined;
}

function seatLabel(p: SeatProps): string {
  if (p.state === "empty") return `Seat ${p.seatNumber ?? ""}, open. Sit here`;
  const parts = [p.name ?? "", String(p.stack ?? "")];
  if (p.state === "acting") parts.push(`acting, ${Math.ceil(p.secondsLeft ?? 0)} seconds left`);
  else if (p.state === "folded") parts.push("folded");
  else if (p.state === "away") parts.push("away");
  else if (p.state === "pending") parts.push("requested");
  else if (p.state === "showdown") parts.push(p.result === "win" ? "winner" : p.result === "lose" ? "lost" : "shown");
  else if (p.state === "in") parts.push("in hand", ...(p.pill?.variant === "label" ? [p.pill.text.toLowerCase()] : []));
  if (p.offline && p.state !== "pending" && !parts.includes("disconnected")) parts.push("disconnected");
  if (p.dealer) parts.push("dealer");
  return parts.join(", ");
}

export function Seat(props: SeatProps) {
  const { state, name = "", stack, stackNode, seatNumber, backs, secondsLeft = 0, totalSeconds = 30, paused, dealer, cards, result, used, pill, reaction, onClick, selected, className, style } = props;
  const label = seatLabel(props);
  // SPEC-GAP: no "disconnected" seat state; a dropped player who isn't acting shows the away avatar unchanged (QA-03).
  const offline = props.offline && (state === "in" || state === "wait");
  const avatarVariant: AvatarVariant = offline ? "away" : state === "acting" ? (paused ? "in" : "acting") : state === "in" ? (props.lit ? "acting" : "in") : state === "away" ? "away" : state === "pending" ? "pending" : state === "empty" ? "empty" : state === "wait" ? "wait" : "plain";
  const body = (
    <>
      <span className="c-seat__avatar">
        {state === "showdown" && cards ? (
          <span className="c-seat__cards">
            {cards.map((c, i) => (
              <PlayingCard
                key={i}
                card={c}
                mini={cards.length > 3 ? "seat-show-4-desktop" : "seat-show-desktop"}
                state={result === "win" && used?.includes(i) ? "lifted" : result === "lose" ? "unused" : undefined}
                lift={-8}
              />
            ))}
          </span>
        ) : (
          <>
            {/* Paused: timers are frozen and not shown (timer.md). */}
            {state === "acting" && !paused && <TimerRing seconds={secondsLeft} total={totalSeconds} paused={paused} />}
            <Avatar name={name} size={56} variant={avatarVariant} player={seatNumber} />
            {backs && (state === "in" || state === "acting") ? <CardBacks count={backs} /> : null}
          </>
        )}
      </span>
      {state === "empty" ? (
        <>
          <span className="c-seat__plate">
            <span className="c-seat__name">Seat {seatNumber}</span> <span className="c-seat__note">Open</span>
          </span>
        </>
      ) : (
        <>
          {/* A small dark plate, like the phone's, so the rail never runs under the text. */}
          <span className="c-seat__plate">
            <span className="c-seat__name">{name}</span>
            {state === "pending" ? <span className="c-seat__note">Requested</span> : <span className="c-seat__stack num">{stackNode ?? stack}</span>}
          </span>
        </>
      )}
      {state === "acting" && !paused && (
        <span className="c-seat__under">
          <TimerPill seconds={secondsLeft} />
        </span>
      )}
      {pill && state !== "acting" && (
        <span className="c-seat__under">
          <AmountPill variant={pill.variant}>{pill.text}</AmountPill>
        </span>
      )}
      {dealer && <DealerButton className="c-seat__dealer" />}
      {reaction && (
        <span className="c-seat__reaction">
          <ReactionBubble reaction={reaction} />
        </span>
      )}
    </>
  );
  const cls = cx("c-seat", `c-seat--${state}`, avatarVariant === "acting" && "is-lit", result && `is-${result}`, selected && "is-selected", className);
  if (state === "empty") {
    return (
      <button type="button" className={cls} style={style} aria-label={label} onClick={onClick}>
        {body}
      </button>
    );
  }
  return (
    <div className={cls} style={style} role="group" aria-label={label}>
      {body}
    </div>
  );
}

/** A seat's reaction: a Fluent emoji, or a quick phrase as a short pill (P12; SPEC-GAP: the phrase bubble is not drawn). */
export type SeatReaction = { readonly emoji: EmojiName; readonly label: string } | { readonly text: string };

export function ReactionBubble({ reaction, phone }: { readonly reaction: SeatReaction; readonly phone?: boolean | undefined }) {
  if ("text" in reaction)
    return (
      <span className={cx("c-bubble", "c-bubble--text", phone && "c-bubble--phone")} role="status" aria-label={`Reaction: ${reaction.text}`}>
        {reaction.text}
      </span>
    );
  return (
    <span className={cx("c-bubble", phone && "c-bubble--phone")} role="img" aria-label={`Reaction ${reaction.label}`}>
      <Emoji name={reaction.emoji} size={phone ? 22 : 28} />
    </span>
  );
}

// ---------------------------------------------------------------- Seat plate (phone)

export interface SeatPlateProps extends Omit<SeatProps, "state"> {
  readonly state: SeatState;
  /** Corner seats: the timer and the label sit on the plate's top edge, because the seat's bet hangs from its bottom. */
  readonly pillOnTop?: boolean | undefined;
  /** A corner seat, whose bet hangs from its bottom edge: its timer and label stand above it, off the avatar. */
  readonly hangs?: boolean | undefined;
  /** A corner seat showing its cards: its bet, drawn beside its stack (there is no felt of its own for it). */
  readonly bet?: number | undefined;
}

export function SeatPlate(props: SeatPlateProps) {
  const { state, name = "", stack, stackNode, seatNumber, backs, secondsLeft = 0, paused, dealer, cards, result, used, pill, reaction, selected, onClick, className, style, pillOnTop, hangs, bet } = props;
  const label = seatLabel(props);
  // S3: the requested plate is dashed in the accent; its avatar stays plain.
  // SPEC-GAP: no "disconnected" plate state; a dropped player who isn't acting shows the away avatar unchanged (QA-03).
  const offline = props.offline && (state === "in" || state === "wait");
  const avatarVariant: AvatarVariant = offline ? "away" : state === "acting" || state === "in" ? "in" : state === "away" ? "away" : "plain";
  const shown = state === "showdown" && cards !== undefined;
  const cls = cx("c-plate", `c-plate--${state}`, state === "in" && props.lit && "c-plate--acting", result && `is-${result}`, selected && "is-selected", pillOnTop && "has-pill-on-top", hangs && "hangs-bet", className);
  const inner = (
    <>
      {state === "showdown" && cards && (
        <span className={cx("c-plate__cards", cards.length > 3 && "is-four")}>
          {cards.map((c, i) => (
            // Outlined, not lifted: a lifted card would rise over the one above it (four cards) or the header.
            <PlayingCard key={i} card={c} mini={cards.length > 3 ? "seat-show-4-phone" : cards.length > 2 ? "seat-show-3-phone" : "seat-show-phone"} state={result === "win" && used?.includes(i) ? "used" : result === "lose" ? "unused" : undefined} />
          ))}
        </span>
      )}
      {state === "empty" ? (
        <>
          <Icon name="plus" size={20} stroke={2} className="c-plate__plus" />
          <span className="c-plate__name">Seat {seatNumber}</span>
        </>
      ) : (
        <>
          {shown ? null : (
            <span className="c-plate__avatar">
              <Avatar name={name} size={26} variant={avatarVariant} player={seatNumber} phone />
              {backs && (state === "in" || state === "acting") ? <CardBacks count={backs} phone /> : null}
            </span>
          )}
          {/* Showing cards: the dealer button sits beside the name and the amount beside the stack, off the cards. */}
          {shown ? (
            <>
              <span className="c-plate__who">
                {dealer && <DealerButton phone />}
                <span className="c-plate__name">{name}</span>
              </span>
              <span className="c-plate__chips">
                <span className="c-plate__stack num">{stackNode ?? stack}</span>
                {bet !== undefined ? (
                  <span data-bet-seat={seatNumber}>
                    <BetChip amount={bet} phone />
                  </span>
                ) : pill && (
                  <span className="c-plate__under">
                    <AmountPill variant={pill.variant} phone>
                      {pill.text}
                    </AmountPill>
                  </span>
                )}
              </span>
            </>
          ) : dealer ? (
            <span className="c-plate__who c-plate__who--line">
              <DealerButton phone />
              <span className="c-plate__name">{name}</span>
            </span>
          ) : (
            <span className="c-plate__name">{name}</span>
          )}
          {shown ? null : state === "pending" ? <span className="c-plate__note">Requested</span> : <span className="c-plate__stack num">{stackNode ?? stack}</span>}
        </>
      )}
      {state === "acting" && !paused && (
        <span className="c-plate__under">
          <TimerPill seconds={secondsLeft} phone />
        </span>
      )}
      {pill && state !== "acting" && !shown && (
        <span className="c-plate__under">
          <AmountPill variant={pill.variant} phone>
            {pill.text}
          </AmountPill>
        </span>
      )}
      {reaction && (
        <span className="c-plate__reaction">
          <ReactionBubble reaction={reaction} phone />
        </span>
      )}
    </>
  );
  if (state === "empty") {
    return (
      <button type="button" className={cls} style={style} aria-label={label} onClick={onClick}>
        {inner}
      </button>
    );
  }
  return (
    <div className={cls} style={style} role="group" aria-label={label}>
      {inner}
    </div>
  );
}

// ---------------------------------------------------------------- Pot and result

export interface PotProps {
  /** 'POT', 'ALL IN', 'BOMB POT', 'POT · 356 PER RUN' or a result line like 'MAYA WINS'. */
  readonly label: string;
  readonly amount: ReactNode;
  /** Result variants: overline in accent (win) or prize; with the hand name under the amount. */
  readonly tone?: "pot" | "win" | "prize" | undefined;
  readonly hand?: string | undefined;
  readonly phone?: boolean | undefined;
  readonly className?: string | undefined;
  readonly style?: CSSProperties | undefined;
}

export function Pot({ label, amount, tone = "pot", hand, phone, className, style }: PotProps) {
  const result = tone !== "pot" || hand !== undefined;
  return (
    <div className={cx("c-pot", `c-pot--${tone}`, phone && "c-pot--phone", result && "is-result", className)} style={style} role={result ? "status" : undefined}>
      <span className="c-pot__label">{label}</span>
      <span className="c-pot__amount num">{amount}</span>
      {hand && (
        <span className="c-pot__hand">
          <HandText text={hand} />
        </span>
      )}
    </div>
  );
}
