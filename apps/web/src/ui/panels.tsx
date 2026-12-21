// Counter panels and feedback: Header, Drawer, Sheet, Dialog, Float / docked panel and rail, Menu and row menu, Toast,
// Banners, Notice cards, Seat request. Specs: docs/design-system/components/{header,drawer,sheet,dialog,float-panel,
// menu,toast,banner,notice-card,seat-request}.md.
import { useEffect, useRef, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { Button, Chip, IconButton, Kbd, Segmented, Spinner, cx, type SegmentOption } from "./controls";
import { useKeyboardInset } from "../lib/keyboard";
import { shortHandText } from "@vegas/engine";
import { HandText, handNode } from "./HandText";
import { Icon, type IconName } from "./Icon";
import { Avatar } from "./table";
import "./panels.css";

// ---------------------------------------------------------------- Modal behaviour

/**
 * The control last pressed with a pointer. Safari (and so every iPhone) doesn't focus a button when it is clicked, so a
 * dialog opened by a click finds nothing focused; focus then returns to this control instead (QA-05).
 */
let lastPressed: HTMLElement | null = null;
if (typeof document !== "undefined") {
  document.addEventListener(
    "pointerdown",
    (e) => {
      lastPressed = (e.target as Element | null)?.closest?.<HTMLElement>("button, [href], input, select, textarea, [tabindex]") ?? null;
    },
    true,
  );
}

/**
 * Esc closes, focus moves inside and is trapped, and returns to the opener on close (drawer.md, dialog.md, sheet.md).
 * `focus`: "field" focuses the first text field (forms: seat request, add chips); "panel" focuses the panel itself
 * (settings, ledger, log), so nothing inside starts with a focus ring.
 */
export function useModal<T extends HTMLElement = HTMLDivElement>(active: boolean, onClose: (() => void) | undefined, focus: "field" | "panel" = "field") {
  const ref = useRef<T>(null);
  // Callers pass a new onClose on every render (each server frame re-renders the table). Reading it through a ref
  // keeps the effect from re-running, which would move focus back to the first field while someone is typing.
  const close = useRef(onClose);
  close.current = onClose;
  // The opener is read while rendering, before any child mounts: a field with autoFocus inside takes focus before
  // effects run, and focus would then "return" to that field, gone after closing, leaving it on <body> (QA-05).
  const opened = useRef<{ active: boolean; opener: HTMLElement | null }>({ active: false, opener: null });
  if (active && !opened.current.active && typeof document !== "undefined") {
    const focused = document.activeElement as HTMLElement | null;
    opened.current.opener = focused && focused !== document.body ? focused : lastPressed;
  }
  opened.current.active = active;
  useEffect(() => {
    if (!active) return;
    const opener = opened.current.opener;
    const root = ref.current;
    const focusables = () => Array.from(root?.querySelectorAll<HTMLElement>('button:not(:disabled), [href], input:not(:disabled), select, textarea, [tabindex]:not([tabindex="-1"])') ?? []);
    // The first text field when there is one (name, amount), else the first control.
    const field = root?.querySelector<HTMLElement>('input:not([type="hidden"]):not(:disabled):not([readonly]), textarea:not(:disabled)');
    (focus === "panel" ? root : (field ?? focusables()[0] ?? root))?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close.current?.();
      } else if (e.key === "Tab") {
        const f = focusables();
        if (f.length === 0) return;
        const first = f[0]!;
        const last = f[f.length - 1]!;
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      opener?.focus?.();
    };
  }, [active, focus]);
  return ref;
}

// ---------------------------------------------------------------- Header

export interface HeaderPill {
  readonly kind: "level" | "watching" | "not-started" | "sitting-out" | "bomb" | "high-hand" | "jackpot" | "requests";
  readonly text: ReactNode;
}

export interface HeaderTool {
  readonly icon: IconName;
  readonly label: string;
  readonly onClick?: ((e: { detail: number }) => void) | undefined;
  readonly selected?: boolean | undefined;
  readonly badge?: number | undefined;
}

export interface HeaderProps {
  readonly phone?: boolean | undefined;
  readonly tableName: string;
  /** "NLH 1/2". */
  readonly game: string;
  readonly pills?: readonly HeaderPill[] | undefined;
  /** Desktop order: Ledger, Hand log, Reactions, Chat, Menu. Phone: menu (left) and reactions, chat (right). */
  readonly tools: readonly HeaderTool[];
  readonly menu?: HeaderTool | undefined;
  /** Phone sub line under the title ("NLH 1/2 · 2/4 in 8:12"), or the request badge that replaces it. */
  readonly sub?: string | undefined;
  readonly badge?: { readonly text: string; readonly onClick?: (() => void) | undefined } | undefined;
  /** Phone: a toast takes the header slot. */
  readonly toast?: ReactNode;
  /** The action banner (P10b): on a phone it takes the title's place, on desktop the header's free middle. */
  readonly announce?: ReactNode;
}

const PILL_ICON: Partial<Record<HeaderPill["kind"], IconName>> = { watching: "user", "sitting-out": "clock", bomb: "bomb", "high-hand": "trophy", jackpot: "trophy" };

export function HeaderPillView({ pill }: { readonly pill: HeaderPill }) {
  const icon = PILL_ICON[pill.kind];
  return (
    <span className={cx("c-hpill", `c-hpill--${pill.kind}`)}>
      {icon && <Icon name={icon} size={14} />}
      {handNode(pill.text)}
    </span>
  );
}

/**
 * The phone's game line, always one line: the type shrinks from 13 to 12 to fit, and when that isn't enough the part
 * after the first " · " (the next level) is left out rather than wrapped. Its first part is never left out.
 */
function GameLine({ text }: { readonly text: string }) {
  const i = text.indexOf(" · ");
  return (
    <span className="c-header__sub num" style={{ "--chars": shortHandText(text).length } as CSSProperties}>
      <span className="c-header__game-name">{i < 0 ? text : text.slice(0, i)}</span>
      {i >= 0 && <span className="c-header__extra"><HandText text={text.slice(i + 1)} /></span>}
    </span>
  );
}

export function Header({ phone, tableName, game, pills = [], tools, menu, sub, badge, toast, announce }: HeaderProps) {
  if (phone) {
    // A toast or the host's request badge keeps the slot: the announcement is still read out (role=status), not shown.
    const heard = announce && (toast || badge) ? <span className="sr-only">{announce}</span> : null;
    if (toast) return <header className="c-header c-header--phone c-header--toast">{toast}{heard}</header>;
    return (
      <header className="c-header c-header--phone">
        {menu && <IconButton icon={menu.icon} label={menu.label} onClick={menu.onClick} selected={menu.selected} badge={menu.badge} />}
        {badge ? (
          <button type="button" className="c-header__center c-header__center--button" onClick={badge.onClick}>
            <span className="c-header__title">{tableName}</span>
            <span className="c-header__badge">
              <Icon name="user" size={12} stroke={2} />
              {badge.text}
              <Icon name="chevdown" size={13} stroke={2} />
            </span>
          </button>
        ) : announce ? (
          // Pilot feedback (2026-12-21): the action banner takes the title's place, never the table's.
          <div className="c-header__center c-header__center--announce">{announce}</div>
        ) : (
          <div className="c-header__center">
            <span className="c-header__title">{tableName}</span>
            {sub && <GameLine text={sub} />}
          </div>
        )}
        {heard}
        {tools.map((t) => (
          <IconButton key={t.label} icon={t.icon} label={t.label} onClick={t.onClick} selected={t.selected} badge={t.badge} />
        ))}
      </header>
    );
  }
  return (
    <header className="c-header c-header--desktop">
      <span className="c-header__brand">
        <img src="/icons/topbar-mark-dark.svg" width="24" height="24" alt="" />
        Vegas
      </span>
      <span className="c-header__divider" aria-hidden="true" />
      <span className="c-header__table">{tableName}</span>
      <span className="c-header__game num">{game}</span>
      {pills
        .filter((p) => p.kind === "level")
        .map((p, i) => (
          <HeaderPillView key={`l${i}`} pill={p} />
        ))}
      {/* The action banner, in the header's free middle: it never covers the table (pilot feedback, 2026-12-21). */}
      <span className="c-header__flex c-header__announce">{announce}</span>
      {pills
        .filter((p) => p.kind !== "level")
        .map((p, i) => (
          <HeaderPillView key={i} pill={p} />
        ))}
      <span className="c-header__tools">
        {tools.map((t) => (
          <IconButton key={t.label} icon={t.icon} label={t.label} onClick={t.onClick} selected={t.selected} badge={t.badge} />
        ))}
        {menu && <IconButton icon={menu.icon} label={menu.label} onClick={menu.onClick} selected={menu.selected} badge={menu.badge} />}
      </span>
    </header>
  );
}

// ---------------------------------------------------------------- Drawer (desktop) and Sheet (phone)

export interface PanelShellProps {
  readonly title: string;
  readonly sub?: ReactNode;
  readonly onClose?: (() => void) | undefined;
  readonly tabs?: { readonly options: readonly SegmentOption<string>[]; readonly value: string; readonly onChange?: ((v: string) => void) | undefined } | undefined;
  readonly footer?: ReactNode;
  readonly children?: ReactNode;
  /** Gallery: render inside the parent box instead of over the viewport, without trapping focus. */
  readonly contained?: boolean | undefined;
  readonly className?: string | undefined;
}

export function Drawer({ title, sub, onClose, tabs, footer, children, contained, className }: PanelShellProps) {
  const ref = useModal(!contained, onClose, "panel");
  return (
    <div className={cx("c-overlay", contained && "is-contained")}>
      <div className="c-scrim c-scrim--light" onClick={onClose} aria-hidden="true" />
      <div ref={ref} className={cx("c-drawer", className)} role="dialog" aria-modal={!contained || undefined} aria-label={title} tabIndex={-1}>
        <PanelHead title={title} sub={sub} onClose={onClose} />
        {tabs && (
          <div className="c-drawer__tabs">
            <Segmented size="tabs" tabs label={title} options={tabs.options} value={tabs.value} onChange={tabs.onChange} />
          </div>
        )}
        <div className="c-drawer__body">{children}</div>
        {footer && <div className="c-drawer__footer">{footer}</div>}
      </div>
    </div>
  );
}

function PanelHead({ title, sub, onClose }: { title: string; sub?: ReactNode; onClose?: (() => void) | undefined }) {
  return (
    <div className="c-panel-head">
      <div className="c-panel-head__text">
        <h2 className="c-panel-head__title">{title}</h2>
        {sub && <span className="c-panel-head__sub">{sub}</span>}
      </div>
      {onClose && <IconButton icon="x" label="Close" onClick={onClose} />}
    </div>
  );
}

export interface SheetProps extends PanelShellProps {
  /** full: settings, ledger, log, chat; dialog: edit stack, add chips, end session, seat request; tray: reactions. */
  readonly variant?: "full" | "dialog" | "tray" | undefined;
  /** Top edge in the 844 phone frame (full 44; chat/log 120-200; dialog 300-420; tray 590). */
  readonly top?: number | undefined;
  /** A confirmation (End session): announced as an alert dialog and focused itself, like the desktop alert Dialog. */
  readonly alert?: boolean | undefined;
  /** The keyboard's height, for fixtures; measured from the visual viewport otherwise (lib/keyboard.ts). */
  readonly keyboardInset?: number | undefined;
}

export function Sheet({ title, sub, onClose, tabs, footer, children, contained, variant = "full", top, className, alert, keyboardInset }: SheetProps) {
  const ref = useModal(!contained, onClose, variant === "full" || alert ? "panel" : "field");
  const measured = useKeyboardInset();
  // Dialog sheets sit above the on-screen keyboard, so their footer actions stay visible while a field is focused.
  const kb = variant === "dialog" ? (keyboardInset ?? measured) : 0;
  return (
    <div className={cx("c-overlay", contained && "is-contained")}>
      <div className="c-scrim c-scrim--medium" onClick={onClose} aria-hidden="true" />
      <div
        ref={ref}
        className={cx("c-sheet", `c-sheet--${variant}`, kb > 0 && "is-keyboard", className)}
        style={kb > 0 ? { bottom: kb } : { top: top ?? (variant === "full" ? 44 : variant === "tray" ? 590 : 360) }}
        role={alert ? "alertdialog" : "dialog"}
        aria-modal={!contained || undefined}
        aria-label={title}
        tabIndex={-1}
      >
        <span className="c-sheet__handle" aria-hidden="true" />
        {variant !== "tray" && <PanelHead title={title} sub={sub} onClose={onClose} />}
        {tabs && (
          <div className="c-sheet__tabs">
            <Segmented size="tabs" tabs label={title} options={tabs.options} value={tabs.value} onChange={tabs.onChange} />
          </div>
        )}
        <div className="c-sheet__body">{children}</div>
        {footer && <div className="c-sheet__footer">{footer}</div>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Dialog (desktop)

export interface DialogProps {
  readonly title: string;
  readonly onClose?: (() => void) | undefined;
  readonly children?: ReactNode;
  readonly footer?: ReactNode;
  /** alertdialog: End session; prize: jackpot. */
  readonly variant?: "default" | "alert" | "prize" | undefined;
  readonly width?: number | undefined;
  readonly contained?: boolean | undefined;
  readonly hideTitle?: boolean | undefined;
}

export function Dialog({ title, onClose, children, footer, variant = "default", width = 440, contained, hideTitle }: DialogProps) {
  // Alerts (End session, jackpot) focus themselves, so neither the destructive action nor Close starts focused.
  const ref = useModal(!contained, onClose, variant === "default" ? "field" : "panel");
  return (
    <div className={cx("c-overlay", "c-overlay--center", contained && "is-contained")}>
      <div className="c-scrim" onClick={variant === "alert" ? undefined : onClose} aria-hidden="true" />
      <div
        ref={ref}
        className={cx("c-dialog", `c-dialog--${variant}`)}
        style={{ width }}
        role={variant === "default" ? "dialog" : "alertdialog"}
        aria-modal={!contained || undefined}
        aria-label={title}
        tabIndex={-1}
      >
        {!hideTitle && (
          <div className="c-dialog__head">
            <h2 className="c-panel-head__title">{title}</h2>
            {onClose && <IconButton icon="x" label="Close" onClick={onClose} />}
          </div>
        )}
        <div className="c-dialog__body">{children}</div>
        {footer && <div className="c-dialog__footer">{footer}</div>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Float panel, docked panel, rail

export interface FloatPanelProps {
  readonly title: string;
  readonly sub?: ReactNode;
  readonly mode: "float" | "docked";
  readonly onClose?: (() => void) | undefined;
  readonly footer?: ReactNode;
  readonly children?: ReactNode;
  readonly className?: string | undefined;
  readonly style?: CSSProperties | undefined;
}

export function FloatPanel({ title, sub, mode, onClose, footer, children, className, style }: FloatPanelProps) {
  return (
    <aside className={cx("c-float", `c-float--${mode}`, className)} style={style} role="complementary" aria-label={title}>
      <PanelHead title={title} sub={sub} onClose={onClose} />
      {/* Focusable, so keyboard users can scroll a long chat or log (axe scrollable-region-focusable). */}
      <div className="c-float__body" tabIndex={0} aria-label={`${title}, scroll`}>
        {children}
      </div>
      {footer && <div className="c-float__footer">{footer}</div>}
    </aside>
  );
}

/** Collapsed float panel: 56x168 with the panel's icon button, unread badge and a vertical label. */
export function PanelRail({ icon, label, unread, onExpand, style }: { readonly icon: IconName; readonly label: string; readonly unread?: number | undefined; readonly onExpand?: (() => void) | undefined; readonly style?: CSSProperties | undefined }) {
  return (
    <aside className="c-rail" style={style} role="complementary" aria-label={`${label}, collapsed`}>
      <IconButton icon={icon} label={`Open ${label.toLowerCase()}`} badge={unread} onClick={onExpand} />
      <span className="c-rail__label">{label}</span>
    </aside>
  );
}

// ---------------------------------------------------------------- Menu and row menu

export interface MenuItem {
  readonly id: string;
  readonly label: string;
  readonly icon?: IconName | undefined;
  readonly sub?: string | undefined;
  readonly danger?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  /** Trailing tag, switch or other control. */
  readonly trailing?: ReactNode;
  readonly onSelect?: (() => void) | undefined;
  /** A divider before this item. */
  readonly divider?: boolean | undefined;
}

export interface MenuProps {
  readonly label: string;
  readonly items: readonly MenuItem[];
  /** Menu header: name and 'You · host · 2h 14m'. */
  readonly head?: { readonly name: string; readonly sub: string } | undefined;
  /** Row menu: raised above a drawer (popover colours). */
  readonly row?: boolean | undefined;
  readonly className?: string | undefined;
  readonly style?: CSSProperties | undefined;
}

export function Menu({ label, items, head, row, className, style }: MenuProps) {
  const ref = useRef<HTMLDivElement>(null);
  const onKey = (e: ReactKeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const list = Array.from(ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"]), [role="menuitemcheckbox"]') ?? []);
    const i = list.indexOf(document.activeElement as HTMLElement);
    list[(i + (e.key === "ArrowDown" ? 1 : -1) + list.length) % list.length]?.focus();
  };
  return (
    <div ref={ref} className={cx("c-menu", row && "c-menu--row", className)} style={style} role="menu" aria-label={label} onKeyDown={onKey}>
      {head && (
        <div className="c-menu__head">
          <span className="c-menu__name">{head.name}</span>
          <span className="c-menu__sub">{head.sub}</span>
        </div>
      )}
      {items.map((it) => (
        <div key={it.id} className="c-menu__wrap">
          {it.divider && <hr className="c-menu__divider" />}
          <div
            className={cx("c-menu__item", it.danger && "is-danger", it.disabled && "is-disabled")}
            role="menuitem"
            tabIndex={it.disabled ? -1 : 0}
            aria-disabled={it.disabled || undefined}
            onClick={it.disabled ? undefined : it.onSelect}
            onKeyDown={(e) => {
              if (!it.disabled && (e.key === "Enter" || e.key === " ")) {
                e.preventDefault();
                it.onSelect?.();
              }
            }}
          >
            {it.icon && <Icon name={it.icon} size={18} />}
            <span className="c-menu__text">
              <span className="c-menu__label">{it.label}</span>
              {it.sub && <span className="c-menu__item-sub">{it.sub}</span>}
            </span>
            {it.trailing && <span className="c-menu__trailing">{it.trailing}</span>}
          </div>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- Toast

export type ToastKind = "success" | "info" | "warning" | "error";

export interface ToastProps {
  readonly kind: ToastKind;
  readonly children: ReactNode;
  readonly action?: { readonly label: string; readonly onClick?: (() => void) | undefined } | undefined;
  readonly onDismiss?: (() => void) | undefined;
  readonly phone?: boolean | undefined;
}

const TOAST_ICON: Record<ToastKind, IconName> = { success: "check", info: "clock", warning: "clock", error: "x" };

export function Toast({ kind, children, action, onDismiss, phone }: ToastProps) {
  return (
    <div className={cx("c-toast", `c-toast--${kind}`, phone && "c-toast--phone")} role={kind === "error" ? "alert" : "status"}>
      <span className="c-toast__disc">
        <Icon name={TOAST_ICON[kind]} size={15} stroke={2.4} />
      </span>
      <span className="c-toast__text">{children}</span>
      {action && (
        <Button variant="ghost" size="s" onClick={action.onClick} className="c-toast__action">
          {action.label}
        </Button>
      )}
      {(onDismiss || kind === "error") && <IconButton icon="x" label="Dismiss" compact onClick={onDismiss} />}
    </div>
  );
}

// ---------------------------------------------------------------- Banners

export function ReconnectingBanner({ phone, onRetry }: { readonly phone?: boolean | undefined; readonly onRetry?: (() => void) | undefined }) {
  return (
    <div className={cx("c-reconnect", phone && "c-reconnect--phone")} role="status">
      <Spinner size={20} className="c-reconnect__spin" />
      <span className="c-reconnect__text">Reconnecting…</span>
      <Button size="default" variant="secondary" className="c-reconnect__retry" onClick={onRetry}>
        Retry
      </Button>
    </div>
  );
}

export function ActionBanner({ name, text, phone, player }: { readonly name: string; readonly player?: number | undefined; readonly text: string; readonly phone?: boolean | undefined }) {
  return (
    <div className={cx("c-action-banner", phone && "c-action-banner--phone")} role="status">
      <Avatar name={name} size={phone ? 22 : 24} player={player} />
      <span className="c-action-banner__text">
        <span className="c-action-banner__name">{name}</span> {text}
      </span>
      {!phone && <span className="c-action-banner__time num">now</span>}
    </div>
  );
}

export function LiveLogNote({ children }: { readonly children: ReactNode }) {
  return (
    <div className="c-live-note" role="status">
      <Icon name="eye" size={17} />
      <span>{children}</span>
    </div>
  );
}

// ---------------------------------------------------------------- Notice cards

export interface ApprovalCardProps {
  readonly name: string;
  readonly seat?: number | undefined;
  readonly buyIn: number;
  /** "guest" until accounts exist. */
  readonly who?: string | undefined;
  readonly more?: number | undefined;
  readonly phone?: boolean | undefined;
  readonly busy?: boolean | undefined;
  readonly canApprove?: boolean | undefined;
  readonly onApprove?: (() => void) | undefined;
  readonly onDeny?: (() => void) | undefined;
  readonly onEdit?: (() => void) | undefined;
  readonly onCollapse?: (() => void) | undefined;
  /** Seat request (S3) or added chips (RQ-69, SPEC-GAP: reuses this card). */
  readonly kind?: "seat" | "chips" | undefined;
  /** Inline edit field shown under the title while editing (SPEC-GAP: the edit state is not drawn). */
  readonly editor?: ReactNode;
  /** "Don't ask again": the answer also turns on auto-approve (owner request; SPEC-GAP: not in the design). */
  readonly dontAsk?: boolean | undefined;
  readonly onDontAsk?: ((on: boolean) => void) | undefined;
  readonly style?: CSSProperties | undefined;
}

/**
 * Host approval (notice-card.md, S3): desktop card 274 wide in the top-right slot with Deny / Approve and a footer
 * (Edit buy-in, "N more"); phone card docked over the console bottom with a collapse chevron and Edit / Deny / Approve.
 */
export function ApprovalCard({ name, seat, buyIn, who = "guest", more, phone, busy, canApprove = true, onApprove, onDeny, onEdit, onCollapse, kind = "seat", editor, dontAsk, onDontAsk, style }: ApprovalCardProps) {
  const title = kind === "seat" ? `${name} wants seat ${seat}` : `${name} wants to add chips`;
  return (
    <div className={cx("c-notice", "c-notice--approval", phone && "c-notice--phone")} style={style} role="alertdialog" aria-label={kind === "seat" ? `Seat request from ${name}` : `Chips request from ${name}`}>
      <div className="c-notice__top">
        <Avatar name={name} size={phone ? 36 : 40} variant="you" />
        <div className="c-notice__text">
          <span className="c-notice__title">{title}</span>
          <span className="c-notice__sub">
            {kind === "seat" ? "Buy-in" : "Add"} <span className="num">{buyIn}</span> · {who}
          </span>
        </div>
        {phone && onCollapse && <IconButton icon="chevdown" label="Hide request" onClick={onCollapse} />}
      </div>
      {editor}
      <div className={cx("c-notice__actions", phone && !onEdit && "c-notice__actions--two")}>
        {phone && onEdit && (
          <Button variant="ghost" onClick={onEdit}>
            Edit {kind === "seat" ? "buy-in" : "amount"}
          </Button>
        )}
        <Button variant="secondary" onClick={onDeny} disabled={busy}>
          Deny
        </Button>
        <Button variant="primary" onClick={onApprove} disabled={busy || !canApprove}>
          Approve
        </Button>
      </div>
      {/* SPEC-GAP: "Don't ask again" is not in the design (owner request); built from the house-rule chip. */}
      {onDontAsk && (
        <Chip rule on={dontAsk} onClick={() => onDontAsk(!dontAsk)} className="c-notice__dontask" title="Approve every seat request automatically from now on">
          Don't ask again
        </Chip>
      )}
      {!phone && (onEdit || more) ? (
        <div className="c-notice__foot">
          {onEdit ? (
            <button type="button" className="c-link c-link--quiet" onClick={onEdit}>
              Edit {kind === "seat" ? "buy-in" : "amount"}
            </button>
          ) : (
            <span />
          )}
          {more ? <span className="c-notice__more">{more} more</span> : null}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Paused card (notice-card.md, S7): over a scrim, timers frozen. `ago` is how long the game has been paused ("2:14"),
 * when known. Resume shows for the host and co-hosts only.
 */
export function PausedCard({ ago, byYou, canResume, onResume, phone, restart }: { readonly ago?: string | undefined; readonly byYou: boolean; readonly canResume: boolean; readonly onResume?: (() => void) | undefined; readonly phone?: boolean | undefined; readonly restart?: "RESTART" | "RESTART_HAND_CANCELLED" | undefined }) {
  return (
    <div className={cx("c-notice", "c-notice--paused", phone && "c-notice--phone")} role="status">
      <span className="c-notice__disc">
        <Icon name="pause" size={20} stroke={2.2} />
      </span>
      <span className="c-notice__big">Game paused</span>
      <span className="c-notice__body">
        {/* SPEC-GAP: S7 words only the host's pause; a server restart says so instead of "You paused it" (QA-07). */}
        {restart ? (
          <>
            The game server restarted{ago ? (
              <>
                {" "}
                <span className="num">{ago}</span> ago
              </>
            ) : null}
            .{restart === "RESTART_HAND_CANCELLED" ? " The hand in progress was cancelled and every stack is back." : ""}
          </>
        ) : ago ? (
          <>
            {byYou ? "You" : "The host"} paused it <span className="num">{ago}</span> ago.
          </>
        ) : (
          <>{byYou ? "You paused the game." : "The host paused the game."}</>
        )}{" "}
        Chat stays open.
      </span>
      {canResume && (
        <Button variant="primary" size="l" block onClick={onResume} icon="play">
          Resume
        </Button>
      )}
      <span className="c-notice__fine">{canResume ? "Only you and co-hosts can resume" : "Only the host and co-hosts can resume"}</span>
    </div>
  );
}

/** H10: "NEW HIGH HAND / Theo · Four nines" with a close button, then the rule. Recognition only. */
export function HighHandCard({ holder, hand, phone, onClose, style }: { readonly holder: string; readonly hand: string; readonly phone?: boolean | undefined; readonly onClose?: (() => void) | undefined; readonly style?: CSSProperties | undefined }) {
  return (
    <div className={cx("c-notice", "c-notice--prize", phone && "c-notice--phone")} role="status" style={style}>
      <div className="c-notice__top">
        <span className="c-notice__trophy">
          <Icon name="trophy" size={20} />
        </span>
        <div className="c-notice__text">
          <span className="c-notice__overline">New high hand</span>
          <span className="c-notice__title">
            {holder} · <HandText text={hand} />
          </span>
        </div>
        {onClose && <IconButton icon="x" label="Close" compact iconSize={18} onClick={onClose} className="c-notice__close" />}
      </div>
      <p className="c-notice__foot c-notice__foot--text">{phone ? "Stays until beaten or the session ends." : "Best hand of the session. Stays up until it's beaten or the session ends."}</p>
    </div>
  );
}

// ---------------------------------------------------------------- Seat request

export interface SeatRequestProps {
  readonly seat: number;
  /** "Maya, the host, approves seats." or the line for an auto-approved seat. */
  readonly note: ReactNode;
  readonly onClose?: (() => void) | undefined;
  readonly onRequest?: (() => void) | undefined;
  readonly busy?: boolean | undefined;
  readonly canRequest?: boolean | undefined;
  readonly phone?: boolean | undefined;
  /** Desktop: the arrow on the popover's left (or right) edge points at the seat; its top in px. */
  readonly arrow?: { readonly side: "left" | "right"; readonly top: number } | undefined;
  /** The fields, built from Field in the screen. */
  readonly children?: ReactNode;
  readonly style?: CSSProperties | undefined;
  /** Gallery: no focus trap or Esc handling. */
  readonly contained?: boolean | undefined;
}

/**
 * Seat request (seat-request.md, S2): desktop popover 340 wide anchored to the seat, arrow on its edge, Cancel + Request
 * seat; phone dialog sheet with a full-width Request seat. A form, so Enter requests.
 */
export function SeatRequestFrame({ seat, note, onClose, onRequest, busy, canRequest = true, phone, arrow, children, style, contained }: SeatRequestProps) {
  const ref = useModal<HTMLFormElement>(!contained, onClose);
  return (
    <form
      ref={ref}
      className={cx("c-seatreq", phone && "c-seatreq--phone")}
      style={style}
      role="dialog"
      aria-label={`Sit in seat ${seat}`}
      tabIndex={-1}
      onSubmit={(e) => {
        e.preventDefault();
        if (canRequest && !busy) onRequest?.();
      }}
    >
      {phone && <span className="c-sheet__handle" aria-hidden="true" />}
      {arrow && !phone && <span className={cx("c-seatreq__arrow", arrow.side === "right" && "is-right")} style={{ top: arrow.top }} aria-hidden="true" />}
      <div className="c-seatreq__head">
        <h2 className="c-panel-head__title">Sit in seat {seat}</h2>
        {onClose && <IconButton icon="x" label="Close" onClick={onClose} />}
      </div>
      {children}
      <p className="c-seatreq__note">{note}</p>
      <div className="c-seatreq__actions">
        {!phone && (
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
        )}
        <Button type="submit" variant="primary" size={phone ? "l" : "default"} block={phone} disabled={!canRequest} loading={busy}>
          Request seat
        </Button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------- Keyboard shortcut sheet

// SPEC-GAP: the '?' shortcut sheet is not designed (foundations §7.3). Built from the Dialog and key labels (kbd),
// desktop only, listing exactly the keys in foundations §7.3. Owner decision 2026-12-04.
export const SHORTCUTS: ReadonlyArray<{ readonly context: string; readonly keys: ReadonlyArray<readonly [string, string]> }> = [
  { context: "Your turn", keys: [["F", "Fold"], ["K", "Check"], ["C", "Call"], ["R", "Bet or raise (focus moves to the amount)"], ["Enter", "Confirm the bet or raise"], ["Esc", "Cancel the bet or raise"]] },
  { context: "Raise amount", keys: [["← →  − +", "One big blind less or more"], ["PageDown PageUp", "Previous or next preset"], ["Home", "Minimum"], ["End", "Maximum (pot in PLO, all-in in NLH)"]] },
  { context: "Pre-actions, no bet", keys: [["F", "Check/Fold"], ["K", "Check"], ["A", "Call any"]] },
  { context: "Pre-actions, facing a bet", keys: [["F", "Fold"], ["C", "Call the amount"], ["A", "Call any"]] },
  { context: "Run it twice vote", keys: [["2", "Twice"], ["1", "Once"]] },
  { context: "Pineapple discard", keys: [["1 2 3", "Select a card"], ["D", "Discard"]] },
  { context: "Sitting out", keys: [["Enter", "Sit back in"]] },
  { context: "Anywhere", keys: [["Esc", "Close the top panel or dialog"], ["?", "This sheet"]] },
];

export function ShortcutSheet({ onClose, contained }: { readonly onClose?: (() => void) | undefined; readonly contained?: boolean | undefined }) {
  return (
    <Dialog title="Keyboard shortcuts" onClose={onClose} contained={contained} width={560}>
      <div className="c-shortcuts">
        {SHORTCUTS.map((g) => (
          <section key={g.context} className="c-shortcuts__group">
            <h3 className="c-section">{g.context}</h3>
            <dl className="c-shortcuts__list">
              {g.keys.map(([k, what]) => (
                <div key={k + what} className="c-shortcuts__row">
                  <dt>
                    {k.split(/\s{2}|\s(?=\S)/).map((part) => (
                      <Kbd key={part}>{part}</Kbd>
                    ))}
                  </dt>
                  <dd>{what}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </Dialog>
  );
}
