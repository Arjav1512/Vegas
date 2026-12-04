// Counter controls: Button, Icon button, Segmented control, Switch, Chip, Tag, Amount pill, Field, Kbd, Spinner.
// Specs: docs/design-system/components/{button,icon-button,segmented-control,switch,chip,tag,amount-pill,field}.md.
// Presentation only: every component takes props and raises events; no game state here.
import { useId, useRef, type ButtonHTMLAttributes, type CSSProperties, type InputHTMLAttributes, type KeyboardEvent, type ReactNode } from "react";
import { Icon, type IconName } from "./Icon";
import "./controls.css";

/** Gallery-only: force a visual state that normally needs a pointer or keyboard. */
export type ForcedState = "hover" | "pressed" | "focus" | undefined;

function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}
export { cx };

// ---------------------------------------------------------------- Button

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "s" | "m" | "default" | "l" | "xl" | "hero64" | "hero96" | "hero120";

export interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  readonly variant?: ButtonVariant | undefined;
  readonly size?: ButtonSize | undefined;
  readonly icon?: IconName | undefined;
  /** Preset buttons (Min 100 / 200 / 500): secondary with surface3 fill and dashed border. */
  readonly selected?: boolean | undefined;
  readonly loading?: boolean | undefined;
  readonly block?: boolean | undefined;
  readonly force?: ForcedState;
  readonly children?: ReactNode;
}

export function Button({ variant = "secondary", size = "default", icon, selected, loading, block, force, className, children, disabled, ...rest }: ButtonProps) {
  return (
    <button
      type="button"
      {...rest}
      className={cx("c-btn", `c-btn--${variant}`, `c-btn--${size}`, selected && "is-selected", loading && "is-loading", block && "c-btn--block", className)}
      data-force={force}
      disabled={disabled}
      aria-disabled={disabled || undefined}
      aria-pressed={selected === undefined ? rest["aria-pressed"] : selected}
      aria-busy={loading || undefined}
    >
      <span className="c-btn__content">
        {icon && <Icon name={icon} size={18} />}
        {children}
      </span>
      {loading && <Spinner className="c-btn__spinner" />}
    </button>
  );
}

export function Spinner({ size = 16, className }: { readonly size?: number; readonly className?: string | undefined }) {
  return <span className={cx("c-spinner", className)} style={{ width: size, height: size }} aria-hidden="true" />;
}

// ---------------------------------------------------------------- Icon button

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  readonly icon: IconName;
  /** Required accessible name, e.g. "Hand log", "Close". */
  readonly label: string;
  readonly compact?: boolean | undefined;
  /** Selected / open (menu, reactions tray): aria-expanded. */
  readonly selected?: boolean | undefined;
  /** Unread count pill. */
  readonly badge?: number | undefined;
  readonly iconSize?: number | undefined;
  readonly force?: ForcedState;
}

export function IconButton({ icon, label, compact, selected, badge, iconSize, force, className, disabled, ...rest }: IconButtonProps) {
  const name = badge ? `${label}, ${badge} unread` : label;
  return (
    <button
      type="button"
      {...rest}
      className={cx("c-ib", compact && "c-ib--compact", selected && "is-selected", className)}
      data-force={force}
      aria-label={name}
      aria-expanded={selected === undefined ? rest["aria-expanded"] : selected}
      disabled={disabled}
      aria-disabled={disabled || undefined}
    >
      <Icon name={icon} size={iconSize ?? (compact ? 16 : 20)} />
      {badge ? <span className="c-ib__badge num" aria-hidden="true">{badge > 99 ? "99+" : badge}</span> : null}
    </button>
  );
}

// ---------------------------------------------------------------- Segmented control

export interface SegmentOption<V extends string> {
  readonly value: V;
  readonly label: ReactNode;
  /** Raise presets: a second, mono line under the label. */
  readonly sub?: ReactNode;
  /** Accessible name when the label is not plain text. */
  readonly ariaLabel?: string | undefined;
}

export type SegmentedSize = "tabs" | "default" | "compact" | "raise";

export interface SegmentedProps<V extends string> {
  readonly options: readonly SegmentOption<V>[];
  readonly value: V | null;
  readonly onChange?: ((v: V) => void) | undefined;
  readonly size?: SegmentedSize | undefined;
  /** Columns size to content instead of sharing the width. */
  readonly inline?: boolean | undefined;
  /** Numeric options use Geist Mono. */
  readonly mono?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  readonly label: string;
  /** Tabs use role=tablist semantics. */
  readonly tabs?: boolean | undefined;
  readonly force?: ForcedState;
  readonly className?: string | undefined;
}

export function Segmented<V extends string>({ options, value, onChange, size = "default", inline, mono, disabled, label, tabs, force, className }: SegmentedProps<V>) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  const move = (e: KeyboardEvent, i: number) => {
    const d = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const next = (i + d + options.length) % options.length;
    onChange?.(options[next]!.value);
    refs.current[next]?.focus();
  };
  return (
    <div
      className={cx("c-seg", `c-seg--${size}`, inline && "c-seg--inline", mono && "c-seg--mono", disabled && "is-disabled", className)}
      role={tabs ? "tablist" : "radiogroup"}
      aria-label={label}
      aria-disabled={disabled || undefined}
      data-force={force}
      style={{ "--n": options.length, "--i": index } as CSSProperties}
    >
      {!inline && value !== null && <span className="c-seg__thumb" aria-hidden="true" />}
      {options.map((o, i) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role={tabs ? "tab" : "radio"}
            aria-checked={tabs ? undefined : on}
            aria-selected={tabs ? on : undefined}
            aria-label={o.ariaLabel}
            tabIndex={on || (value === null && i === 0) ? 0 : -1}
            disabled={disabled}
            className={cx("c-seg__item", on && "is-on")}
            onClick={() => onChange?.(o.value)}
            onKeyDown={(e) => move(e, i)}
          >
            <span className="c-seg__label">{o.label}</span>
            {o.sub !== undefined && <span className="c-seg__sub num">{o.sub}</span>}
          </button>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------- Switch

export interface SwitchProps {
  readonly checked: boolean;
  readonly onChange?: ((v: boolean) => void) | undefined;
  readonly disabled?: boolean | undefined;
  /** Accessible name when no visible label is linked with labelledBy. */
  readonly label?: string | undefined;
  readonly labelledBy?: string | undefined;
  readonly force?: ForcedState;
}

export function Switch({ checked, onChange, disabled, label, labelledBy, force }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      aria-labelledby={labelledBy}
      disabled={disabled}
      className={cx("c-switch", checked && "is-on")}
      data-force={force}
      onClick={() => onChange?.(!checked)}
    >
      <span className="c-switch__thumb" />
    </button>
  );
}

// ---------------------------------------------------------------- Chip

export interface ChipProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  readonly on?: boolean | undefined;
  /** House-rule chip on Create table: 36 high with a leading check when on. */
  readonly rule?: boolean | undefined;
  /** radio (presets, filters, reasons) or toggle (house rules, quick phrases send on click). */
  readonly kind?: "radio" | "toggle" | "action" | undefined;
  readonly force?: ForcedState;
  readonly children: ReactNode;
}

export function Chip({ on = false, rule, kind = "toggle", force, className, children, ...rest }: ChipProps) {
  const state = kind === "radio" ? { role: "radio", "aria-checked": on } : kind === "toggle" ? { "aria-pressed": on } : {};
  return (
    <button type="button" {...state} {...rest} className={cx("c-chip", "c-hit", rule && "c-chip--rule", on && "is-on", className)} data-force={force}>
      {rule && on && <Icon name="check" size={15} stroke={2.2} />}
      {children}
    </button>
  );
}

// ---------------------------------------------------------------- Tag and amount pill

export type TagVariant = "neutral" | "accent" | "warning";

export function Tag({ variant = "neutral", children }: { readonly variant?: TagVariant; readonly children: ReactNode }) {
  return <span className={cx("c-tag", `c-tag--${variant}`)}>{children}</span>;
}

export type PillVariant = "win" | "prize" | "neutral" | "label";

/** Formats a chip delta with a real sign: +240, −5 (U+2212). */
export function signed(n: number): string {
  return n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : "0";
}

export function AmountPill({ variant = "neutral", phone, children }: { readonly variant?: PillVariant; readonly phone?: boolean | undefined; readonly children: ReactNode }) {
  return <span className={cx("c-pill", `c-pill--${variant}`, phone && "c-pill--phone", variant !== "label" && "num")}>{children}</span>;
}

// ---------------------------------------------------------------- Field

export type FieldSize = "default" | "compact" | "large" | "hero";

export interface FieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "size"> {
  readonly label?: string | undefined;
  /** Right-aligned hint on the label row ("Min 100 · no maximum"). */
  readonly labelMeta?: ReactNode;
  /** Hide the label visually but keep it as the accessible name. */
  readonly hideLabel?: boolean | undefined;
  readonly size?: FieldSize | undefined;
  readonly icon?: IconName | undefined;
  /** Inline unit after the number: SB, BB, seats, each. */
  readonly suffix?: string | undefined;
  readonly hint?: ReactNode;
  readonly error?: string | null | undefined;
  readonly numeric?: boolean | undefined;
  /** Monospace value without numeric input (links, hashes). */
  readonly mono?: boolean | undefined;
  /** A secondary button of the same height after the field (Join, Copy). */
  readonly trailing?: ReactNode;
  readonly force?: ForcedState;
  readonly width?: number | undefined;
}

export function Field({ label, labelMeta, hideLabel, size = "default", icon, suffix, hint, error, numeric, mono, trailing, force, width, className, id, ...rest }: FieldProps) {
  const auto = useId();
  const inputId = id ?? auto;
  const msgId = `${inputId}-msg`;
  const msg = error ?? hint;
  return (
    <div className={cx("c-field", `c-field--${size}`, error && "is-error", rest.disabled && "is-disabled", className)} style={width ? { width } : undefined}>
      {label &&
        (labelMeta ? (
          <div className="c-field__label-row">
            <label htmlFor={inputId} className="c-field__label">
              {label}
            </label>
            <span className="c-field__label-meta">{labelMeta}</span>
          </div>
        ) : (
          <label htmlFor={inputId} className={cx("c-field__label", hideLabel && "sr-only")}>
            {label}
          </label>
        ))}
      <div className="c-field__row">
        <div className="c-field__box" data-force={force}>
          {icon && <Icon name={icon} size={18} className="c-field__icon" />}
          <input
            id={inputId}
            {...rest}
            className={cx("c-field__input", (numeric || size === "large" || size === "hero") && "num", mono && "c-field__input--mono")}
            inputMode={numeric ? "numeric" : rest.inputMode}
            aria-invalid={error ? true : undefined}
            aria-describedby={msg ? msgId : undefined}
          />
          {suffix && <span className="c-field__suffix">{suffix}</span>}
        </div>
        {trailing}
      </div>
      {msg && (
        <p id={msgId} className={error ? "c-field__error" : "c-field__hint"}>
          {msg}
        </p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Kbd

/** Key label. `decorative` hides it from screen readers when the control already names the key (aria-keyshortcuts). */
export function Kbd({ children, decorative }: { readonly children: ReactNode; readonly decorative?: boolean | undefined }) {
  return (
    <kbd className="c-kbd" aria-hidden={decorative || undefined}>
      {children}
    </kbd>
  );
}

// ---------------------------------------------------------------- Section header and settings row (foundations §3.1)

export function SectionHeader({ children, id }: { readonly children: ReactNode; readonly id?: string | undefined }) {
  return (
    <h3 className="c-section" id={id}>
      {children}
    </h3>
  );
}

export interface RowProps {
  readonly label: ReactNode;
  readonly sub?: ReactNode;
  /** Changed in the draft: accent dot before the label (settings). */
  readonly changed?: boolean | undefined;
  readonly control?: ReactNode;
  readonly labelId?: string | undefined;
  readonly locked?: ReactNode;
}

export function Row({ label, sub, changed, control, labelId, locked }: RowProps) {
  return (
    <div className="c-row">
      <div className="c-row__text">
        <span className="c-row__label" id={labelId}>
          {changed && <span className="c-row__dot" aria-label="Changed" role="img" />}
          {label}
        </span>
        {sub && <span className="c-row__sub">{sub}</span>}
      </div>
      {locked ? (
        <span className="c-row__locked">
          <Icon name="lock" size={15} />
          <span className="num">{locked}</span>
        </span>
      ) : (
        control
      )}
    </div>
  );
}
