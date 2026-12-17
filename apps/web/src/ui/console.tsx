// Counter console: the shell, your hand panel, the action panel with the curved raise slider, pre-action toggles and
// the time bank. Specs: docs/design-system/components/{console,hand-panel,action-panel,pre-action-toggle,timer}.md.
// Presentation only: amounts, legality and timing come in as props; choices go out as callbacks.
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { AmountPill, Button, Kbd, Segmented, cx, type ForcedState, type PillVariant } from "./controls";
import { PlayingCard, type CardState } from "./cards";
import { Icon } from "./Icon";
import { TimerBar } from "./table";
import "./console.css";

// ---------------------------------------------------------------- Shell

export interface ConsoleProps {
  readonly phone?: boolean | undefined;
  readonly left?: ReactNode;
  readonly mid?: ReactNode;
  readonly right?: ReactNode;
  /** Phone: everything stacks in one column, positioned by its children. */
  readonly children?: ReactNode;
  /** Paused or reconnecting: content opacity .6. */
  readonly dimmed?: boolean | undefined;
  /** Your turn: 3px accent bar at the top. */
  readonly timer?: { readonly seconds: number; readonly total: number } | undefined;
  readonly className?: string | undefined;
  readonly style?: CSSProperties | undefined;
}

export function Console({ phone, left, mid, right, children, dimmed, timer, className, style }: ConsoleProps) {
  return (
    <section className={cx("c-console", phone ? "c-console--phone" : "c-console--desktop", dimmed && "is-dimmed", className)} style={style} aria-label="Your console">
      {timer && <TimerBar seconds={timer.seconds} total={timer.total} />}
      {phone ? (
        <div className="c-console__content">{children}</div>
      ) : (
        <div className="c-console__content">
          <div className="c-console__col c-console__col--left">{left}</div>
          <span className="c-console__divider" style={{ left: "var(--layout-desktop-console-dividers-x-0)" }} />
          <div className="c-console__col c-console__col--mid">{mid}</div>
          <span className="c-console__divider" style={{ left: "var(--layout-desktop-console-dividers-x-1)" }} />
          <div className="c-console__col c-console__col--right">{right}</div>
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- Hand panel

export interface HandPanelProps {
  readonly cards: readonly string[];
  readonly stack: number;
  /** Replaces the stack's text, e.g. your stack counting up as award chips land (#4). */
  readonly stackNode?: ReactNode;
  readonly phone?: boolean | undefined;
  /** Your own made hand only ("Pair of kings"); null before cards or when the host setting is off. */
  readonly label?: string | null | undefined;
  /** After a double-board hand (V4 desktop): which boards you won; those lines are bold, the others quiet. */
  readonly boardsWon?: readonly boolean[] | undefined;
  /** After a hand run twice (H4 desktop): your hand on each run. */
  readonly runs?: readonly { readonly name: string; readonly hand: string }[] | undefined;
  readonly sub?: string | undefined;
  /** Double board: one line per board. */
  readonly boards?: readonly string[] | undefined;
  readonly pill?: { readonly text: string; readonly variant: PillVariant } | undefined;
  readonly folded?: boolean | undefined;
  readonly cardStates?: Readonly<Record<number, CardState>> | undefined;
  /**
   * During play: your made hand as ranking badges (one per board; hand-panel.md "best hand"). Desktop: under your
   * cards, the detail beside the stack; phone: above the stack.
   */
  readonly best?: readonly { readonly tag?: string | undefined; readonly rank: string; readonly detail?: string | undefined }[] | undefined;
  readonly className?: string | undefined;
}

function BestBadge({ tag, rank }: { readonly tag?: string | undefined; readonly rank: string }) {
  return (
    <span className="c-hand__badge">
      {tag && <span className="c-hand__badge-tag">{tag}</span>}
      {rank}
    </span>
  );
}

export function HandPanel({ cards, stack, stackNode, phone, label, sub, boards, boardsWon, runs, pill, folded, cardStates, best, className }: HandPanelProps) {
  // Three or four cards leave no room beside them on desktop: the stack and the hand label go under the cards.
  const four = cards.length > 2;
  const three = cards.length === 3;
  const size = phone ? (cards.length > 3 ? "plo-you-phone" : "you-phone") : cards.length > 3 ? "plo-you-desktop" : three ? "pineapple-you-desktop" : "you-desktop";
  if (best && best.length > 0 && !folded) {
    const spoken = best.map((b) => `${b.tag ? `Board ${b.tag.slice(1)}: ` : ""}${b.rank}${b.detail ? `, ${b.detail.toLowerCase()}` : ""}`).join(". ");
    const badges = best.map((b, i) =>
      four && !phone ? (
        <span className="c-hand__best-row" key={i}>
          <BestBadge tag={b.tag} rank={b.rank} />
          {b.detail && <span className="c-hand__sub">{b.detail}</span>}
        </span>
      ) : (
        <BestBadge key={i} tag={b.tag} rank={b.rank} />
      ),
    );
    const stackEl = (
      <span className="c-hand__stack num" data-testid="hero-stack">
        {stackNode ?? stack}
      </span>
    );
    const pillEl = pill && (
      <span className="c-hand__pill">
        <AmountPill variant={pill.variant} phone={phone}>
          {pill.text}
        </AmountPill>
      </span>
    );
    return (
      <div className={cx("c-hand", "c-hand--best", best.length > 1 && "c-hand--best-multi", phone && "c-hand--phone", four && "c-hand--four", three && "c-hand--three", className)}>
        <div className="c-hand__cards" role="group" aria-label={`Your cards: ${cards.join(", ")}`}>
          {cards.map((c, i) => (
            <PlayingCard key={i} card={c} size={size} state={cardStates?.[i]} lift={phone ? -6 : -10} />
          ))}
        </div>
        {phone ? (
          <div className="c-hand__info" role="status" aria-label={`Your hand: ${spoken}`}>
            <span className="c-hand__badges">{badges}</span>
            {stackEl}
            {pillEl}
          </div>
        ) : (
          <>
            <span className="c-hand__badges" role="status" aria-label={`Your hand: ${spoken}`}>
              {badges}
            </span>
            <div className="c-hand__info">
              {stackEl}
              {pillEl}
              {!four && best[0]?.detail && <span className="c-hand__sub">{best[0].detail}</span>}
              {sub && <span className="c-hand__sub">{sub}</span>}
            </div>
          </>
        )}
      </div>
    );
  }
  return (
    <div className={cx("c-hand", phone && "c-hand--phone", four && "c-hand--four", three && "c-hand--three", className)}>
      <div className="c-hand__cards" role="group" aria-label={`Your cards: ${cards.join(", ")}`}>
        {cards.map((c, i) => (
          <PlayingCard key={i} card={c} size={size} state={folded ? "folded" : cardStates?.[i]} lift={phone ? -6 : -10} />
        ))}
      </div>
      <div className="c-hand__info">
        <span className="c-hand__stack num" data-testid="hero-stack">
          {stackNode ?? stack}
        </span>
        {/* Desktop keeps the 22 px amount-pill row even when empty, so the label never moves (hand-panel.md). */}
        {(pill || !phone) && (
          <span className="c-hand__pill">
            {pill && (
              <AmountPill variant={pill.variant} phone={phone}>
                {pill.text}
              </AmountPill>
            )}
          </span>
        )}
        {folded ? (
          <>
            <span className="c-hand__label">Folded</span>
            {sub && <span className="c-hand__sub">{sub}</span>}
          </>
        ) : runs ? (
          // H4 desktop: your hand on each run, the run name above it.
          runs.map((r) => (
            <span className="c-hand__run" key={r.name}>
              <span className="c-hand__run-name">{r.name}</span>
              <span className="c-hand__label">{r.hand}</span>
            </span>
          ))
        ) : boards && !phone && boardsWon ? (
          boards.map((b, i) => (
            <span className={cx("c-hand__board-line", boardsWon[i] && "is-won")} key={i}>
              Board {i + 1} · {b}
            </span>
          ))
        ) : boards && !phone ? (
          // H7 desktop: "Board 1" over "Pair of eights", per board (as runs in H4).
          boards.map((b, i) => (
            <span className="c-hand__run" key={i}>
              <span className="c-hand__run-name">{`Board ${i + 1}`}</span>
              <span className="c-hand__label">{b}</span>
            </span>
          ))
        ) : boards ? (
          boards.map((b, i) => (
            <span className="c-hand__board" key={i}>
              <span className="c-hand__board-name">{phone ? `B${i + 1}` : `Board ${i + 1}`}</span> · <span className="c-hand__board-value">{b}</span>
            </span>
          ))
        ) : (
          <>
            {label && <span className="c-hand__label">{label}</span>}
            {sub && <span className="c-hand__sub">{sub}</span>}
          </>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Curved slider

/** Quadratic curve from the spec: desktop M12 66 Q180 6 348 66 in 360x76; phone M14 66 Q175 4 336 66 in 350x96. */
const CURVES = {
  desktop: { w: 360, h: 76, p0: [12, 66], p1: [180, 6], p2: [348, 66] },
  phone: { w: 350, h: 96, p0: [14, 66], p1: [175, 4], p2: [336, 66] },
} as const;

function quad(t: number, a: number, b: number, c: number): number {
  return (1 - t) * (1 - t) * a + 2 * (1 - t) * t * b + t * t * c;
}

export interface CurvedSliderProps {
  readonly min: number;
  readonly max: number;
  readonly value: number;
  readonly step?: number | undefined;
  readonly onChange?: ((v: number) => void) | undefined;
  readonly phone?: boolean | undefined;
  readonly valueText?: string | undefined;
}

/**
 * The phone slider fills its box: on a narrow phone (QA-12) the console reflows, so the curve is redrawn for the width
 * the box really has (350 at full size), with its ends the same distance from the edges.
 */
function usePhoneWidth(phone: boolean | undefined, design: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(design);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!phone || !el) return;
    const read = () => setWidth(el.parentElement?.clientWidth || design);
    read();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(read);
    if (el.parentElement) ro.observe(el.parentElement);
    return () => ro.disconnect();
  }, [phone, design]);
  return { ref, width: phone ? width : design };
}

export function CurvedSlider({ min, max, value, step = 1, onChange, phone, valueText }: CurvedSliderProps) {
  const base = CURVES[phone ? "phone" : "desktop"];
  const { ref, width } = usePhoneWidth(phone, base.w);
  const dx = width - base.w;
  const g = { w: width, h: base.h, p0: base.p0, p1: [base.p1[0] + dx / 2, base.p1[1]], p2: [base.p2[0] + dx, base.p2[1]] } as const;
  const t = max > min ? (value - min) / (max - min) : 1;
  const path = `M${g.p0[0]} ${g.p0[1]} Q${g.p1[0]} ${g.p1[1]} ${g.p2[0]} ${g.p2[1]}`;
  // The fill is the same curve split at t (de Casteljau), drawn from the start to the thumb.
  const q0x = g.p0[0] + (g.p1[0] - g.p0[0]) * t;
  const q0y = g.p0[1] + (g.p1[1] - g.p0[1]) * t;
  const tx = quad(t, g.p0[0], g.p1[0], g.p2[0]);
  const ty = quad(t, g.p0[1], g.p1[1], g.p2[1]);
  const fill = `M${g.p0[0]} ${g.p0[1]} Q${q0x} ${q0y} ${tx} ${ty}`;
  return (
    <div ref={ref} className={cx("c-slider", phone && "c-slider--phone")} style={{ width: g.w, height: g.h }}>
      <svg width={g.w} height={g.h} viewBox={`0 0 ${g.w} ${g.h}`} aria-hidden="true">
        <path d={path} className="c-slider__under" />
        <path d={path} className="c-slider__track" />
        <path d={path} className="c-slider__shine" />
        {t > 0 && <path d={fill} className="c-slider__fill" />}
        <circle cx={tx} cy={ty} r="13" className="c-slider__thumb" />
      </svg>
      <input
        className="c-slider__input"
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label="Raise amount"
        aria-valuetext={valueText}
        onChange={(e) => onChange?.(Number(e.target.value))}
      />
    </div>
  );
}

// ---------------------------------------------------------------- Action panel

export interface RaisePreset {
  readonly label: string;
  readonly amount: number;
}

export interface ActionPanelProps {
  readonly phone?: boolean | undefined;
  /** 'RAISE TO' or 'RAISE TO · POT LIMIT · MAX 120'. */
  readonly raiseLabel: string;
  readonly amount: number;
  readonly bigBlind: number;
  /** The amount is your whole stack (V1b): "all in" replaces the big-blind count. */
  readonly allIn?: boolean | undefined;
  readonly min: number;
  readonly max: number;
  readonly presets: readonly RaisePreset[];
  readonly onAmount?: ((v: number) => void) | undefined;
  /** 'Check' when nothing to call, otherwise the call amount. */
  readonly toCall: number;
  /** Raise button text: 'Raise 70' or 'All-in 96'. */
  readonly raiseText: string;
  readonly canRaise?: boolean | undefined;
  readonly onFold?: (() => void) | undefined;
  readonly onCall?: (() => void) | undefined;
  readonly onRaise?: (() => void) | undefined;
  readonly timeBank?: { readonly seconds: number; readonly onUse?: (() => void) | undefined } | undefined;
}

/** Raise sizing: the console's mid column on desktop; on phone the slider box, −/+ and presets. */
export function RaiseSizing(p: ActionPanelProps) {
  const bb = p.bigBlind > 0 ? Math.round((p.amount / p.bigBlind) * 10) / 10 : 0;
  const valueText = `Raise to ${p.amount}, ${bb} big blinds`;
  const step = (d: number) => p.onAmount?.(Math.min(p.max, Math.max(p.min, p.amount + d * p.bigBlind)));
  const presetValue = p.presets.find((x) => x.amount === p.amount)?.label ?? null;
  const steps = (
    <>
      <Button variant="secondary" aria-label="Less" onClick={() => step(-1)} className="c-raise__step c-raise__minus">
        <Icon name="minus" size={18} />
      </Button>
      <Button variant="secondary" aria-label="More" onClick={() => step(1)} className="c-raise__step c-raise__plus">
        <Icon name="plus" size={18} />
      </Button>
    </>
  );
  return (
    <div className={cx("c-raise", p.phone && "c-raise--phone")}>
      {p.phone ? (
        <div className="c-raise__box">
          <CurvedSlider min={p.min} max={p.max} value={p.amount} onChange={p.onAmount} phone valueText={valueText} />
          {steps}
          <span className="c-raise__amount num">{p.amount}</span>
        </div>
      ) : (
        <>
          <div className="c-raise__head">
            <span className="c-raise__label">{p.raiseLabel}</span>
            <div className="c-raise__amount-row">
              <span className="c-raise__amount num">{p.amount}</span>
              <span className="c-raise__bb">{p.allIn ? "all in" : `${bb} BB`}</span>
              <span className="c-raise__steps">{steps}</span>
            </div>
          </div>
          <CurvedSlider min={p.min} max={p.max} value={p.amount} onChange={p.onAmount} valueText={valueText} />
        </>
      )}
      <Segmented
        size="raise"
        label="Raise presets"
        value={presetValue}
        options={p.presets.map((x) => ({ value: x.label, label: x.label, sub: x.amount, ariaLabel: `${x.label} ${x.amount}` }))}
        onChange={(v) => {
          const preset = p.presets.find((x) => x.label === v);
          if (preset) p.onAmount?.(preset.amount);
        }}
        className="c-raise__presets"
      />
    </div>
  );
}

/** Fold / Call (or Check) / Raise in the action footprint, plus the time bank on desktop. */
export function TurnActions(p: Pick<ActionPanelProps, "phone" | "toCall" | "raiseText" | "canRaise" | "onFold" | "onCall" | "onRaise" | "timeBank"> & { readonly foldLabel?: string | undefined; readonly disabled?: boolean | undefined }) {
  const actions = (
    <div className={cx("c-actions", p.phone && "c-actions--phone")}>
      <ActionButton tone="danger" label={p.foldLabel ?? "Fold"} hint="F" phone={p.phone} onClick={p.onFold} disabled={p.disabled} />
      <ActionButton tone="accent" label={p.toCall > 0 ? `Call ${p.toCall}` : "Check"} hint={p.toCall > 0 ? "C" : "K"} phone={p.phone} onClick={p.onCall} disabled={p.disabled} />
      {p.canRaise === false && p.raiseText === "" ? <span aria-hidden="true" /> : <ActionButton tone="strong" label={p.raiseText} hint="R" phone={p.phone} onClick={p.onRaise} disabled={p.canRaise === false || p.disabled} />}
    </div>
  );
  if (p.phone) return actions;
  return (
    <div className="c-turn__right">
      {actions}
      {p.timeBank && <TimeBankButton seconds={p.timeBank.seconds} onClick={p.timeBank.onUse} />}
    </div>
  );
}

/** Phone your-turn: sizing, the action row and the time bank button, positioned inside the phone console. */
export function ActionPanel(p: ActionPanelProps) {
  return (
    <>
      <RaiseSizing {...p} />
      <TurnActions {...p} />
      {p.phone && p.timeBank && <TimeBankButton seconds={p.timeBank.seconds} onClick={p.timeBank.onUse} phone />}
    </>
  );
}

export type ActionTone = "danger" | "accent" | "strong" | "neutral";

/**
 * The outlined action button (action-button.md): Fold / Check / Call / Bet / Raise and the pre-actions are one family.
 * A coloured border and label on the console ground, one bold line, the shortcut key in a notch cut into the top
 * border (desktop). Pre-actions pass `pressed`; a chosen one shows a check in the notch (beside the key on desktop,
 * alone on phone), so being chosen never relies on colour alone.
 */
export function ActionButton({ tone, label, hint, phone, onClick, disabled, pressed, force, ariaLabel, className }: { readonly tone: ActionTone; readonly label: ReactNode; readonly hint: string; readonly phone?: boolean | undefined; readonly onClick?: (() => void) | undefined; readonly disabled?: boolean | undefined; readonly pressed?: boolean | undefined; readonly force?: ForcedState | undefined; readonly ariaLabel?: string | undefined; readonly className?: string | undefined }) {
  const on = pressed === true;
  return (
    <button
      type="button"
      className={cx("c-act", `c-act--${tone}`, phone && "c-act--phone", on && "is-on", className)}
      onClick={onClick}
      disabled={disabled}
      aria-pressed={pressed}
      aria-keyshortcuts={hint}
      aria-label={ariaLabel}
      data-force={force}
    >
      <span className="c-act__label">{label}</span>
      {/* Phone has no key letters, so a chosen pre-action's notch holds the check alone. */}
      {(!phone || on) && (
        <kbd className="c-act__key" aria-hidden="true">
          {on && <Icon name="check" size={12} stroke={2.6} className="c-act__check" />}
          {!phone && hint}
        </kbd>
      )}
    </button>
  );
}

/** Run it twice vote buttons (H3): the filled slot button. */
export function ActionSlot({ variant, label, hint, phone, onClick, disabled }: { variant: "primary" | "secondary"; label: string; hint: string; phone?: boolean | undefined; onClick?: (() => void) | undefined; disabled?: boolean | undefined }) {
  return (
    <button type="button" className={cx("c-slot-btn", `c-btn--${variant}`, "c-btn", phone && "c-slot-btn--phone")} onClick={onClick} disabled={disabled} aria-keyshortcuts={hint}>
      <span className="c-slot-btn__label">{label}</span>
      {!phone && <Kbd decorative>{hint}</Kbd>}
    </button>
  );
}

export function TimeBankButton({ seconds, onClick, phone }: { readonly seconds: number; readonly onClick?: (() => void) | undefined; readonly phone?: boolean | undefined }) {
  return (
    <button type="button" className={cx("c-timebank", phone && "c-timebank--phone")} onClick={onClick} aria-label={`Use time bank, +${seconds}s`}>
      {phone ? (
        <span className="num">+{seconds}s</span>
      ) : (
        <>
          Time bank <span className="c-timebank__value num">+{seconds}s</span>
        </>
      )}
    </button>
  );
}

// ---------------------------------------------------------------- Pre-action toggles

export interface PreActionOption {
  readonly id: string;
  readonly label: string;
  readonly key: string;
  /** Rule line text shown when selected, e.g. "Checks if it can. Folds if anyone bets." */
  readonly rule: string;
}

export interface PreActionsProps {
  readonly options: readonly PreActionOption[];
  readonly selected: string | null;
  readonly onSelect?: ((id: string | null) => void) | undefined;
  readonly phone?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  /** Gallery only: force a state on one option. */
  readonly force?: { readonly id: string; readonly state: ForcedState } | undefined;
}

export function PreActions({ options, selected, onSelect, phone, disabled, force }: PreActionsProps) {
  const sel = options.find((o) => o.id === selected);
  const ruleId = `pre-rule-${phone ? "p" : "d"}`;
  const rule = sel && (
    <p className="c-pre__rule" id={ruleId}>
      <strong>{sel.label}:</strong> {sel.rule}
    </p>
  );
  return (
    <div className={cx("c-pre", phone && "c-pre--phone")}>
      {phone && rule}
      <div className="c-pre__group" role="group" aria-label="Pre-actions" aria-describedby={sel ? ruleId : undefined}>
        {options.map((o) => {
          const on = o.id === selected;
          return (
            <ActionButton
              key={o.id}
              tone={o.id === "fold" && on ? "danger" : "neutral"}
              label={o.label}
              hint={o.key}
              phone={phone}
              pressed={on}
              disabled={disabled}
              force={force?.id === o.id ? force.state : undefined}
              onClick={() => onSelect?.(on ? null : o.id)}
            />
          );
        })}
      </div>
      {!phone && rule}
    </div>
  );
}

// ---------------------------------------------------------------- Console blocks for the other console variants

/** Between hands / waiting room / sitting out / viewing: the 72 avatar block at the top of the left column. */
export function YouBlock({ avatar, who, stack, seat, note, tone, inline }: { readonly avatar: ReactNode; readonly who?: string | undefined; readonly stack?: number | undefined; readonly seat?: string | undefined; readonly note?: string | undefined; readonly tone?: "warning" | "accent" | undefined; readonly inline?: boolean | undefined }) {
  // inline (E4 phone): the note follows the name ("You · sitting out") and the stack is the 20 px number.
  return (
    <div className={cx("c-you", stack === undefined && "c-you--label", inline && "c-you--inline")}>
      {avatar}
      <div className="c-you__text">
        {who && (
          <span className="c-you__who">
            {who}
            {inline && note && <span className={cx("c-you__note", tone && `is-${tone}`)}> · {note.toLowerCase()}</span>}
          </span>
        )}
        {stack !== undefined && <span className="c-you__stack num">{stack}</span>}
        {seat && <span className="c-you__seat">{seat}</span>}
        {!inline && note && <span className={cx("c-you__note", tone && `is-${tone}`)}>{note}</span>}
      </div>
    </div>
  );
}

/** Right-column footnote under the console's main action. */
export function ConsoleFootnote({ children }: { readonly children: ReactNode }) {
  return <p className="c-footnote">{children}</p>;
}

/** Mid-column status: kicker, title, the countdown bar with its time beside it, and a line under it (S6). */
export function ConsoleStatus({ kicker, title, time, progress, line, compact, body, meta }: { readonly kicker?: string | undefined; readonly title: ReactNode; readonly time?: string | undefined; readonly progress?: number | undefined; readonly line?: ReactNode; readonly compact?: boolean | undefined; readonly body?: ReactNode; readonly meta?: ReactNode }) {
  // Phone (compact): the time sits on the title row and the bar runs full width under it (S6 phone).
  const bar =
    progress !== undefined ? (
      <span className="c-status__bar">
        <span style={{ width: `${Math.max(0, Math.min(1, progress)) * 100}%` }} />
      </span>
    ) : null;
  return (
    <div className={cx("c-status", compact && "c-status--compact")}>
      {kicker && <span className="c-status__kicker">{kicker}</span>}
      {compact ? (
        <>
          <div className="c-status__row">
            {title !== "" && <span className="c-status__title">{title}</span>}
            {time && <span className="c-status__time num">{time}</span>}
          </div>
          {bar && <div className="c-status__timer">{bar}</div>}
        </>
      ) : (
        <>
          {title !== "" && <span className="c-status__title">{title}</span>}
          {(bar || time) && (
            <div className="c-status__timer">
              {bar}
              {time && <span className="c-status__time num">{time}</span>}
            </div>
          )}
        </>
      )}
      {line && <span className="c-status__line">{line}</span>}
      {body && <p className="c-status__body">{body}</p>}
      {meta && <span className="c-status__meta num">{meta}</span>}
    </div>
  );
}
