// Counter content components: Emoji and reactions, Ledger (stat tiles, table, timeline, settle rows), Hand log entries,
// Chat, Theme and variant cards, Empty states, Prize moments, Verify shuffle.
// Specs: docs/design-system/components/{emoji,reactions,ledger-table,log,chat,theme-card,empty-state,prize,verify}.md.
import type { ReactNode } from "react";
import { suitSymbol, rankText } from "../lib/cards";
import { Button, Chip, IconButton, Tag, cx, signed } from "./controls";
import { PlayingCard } from "./cards";
import { HandText, handNode } from "./HandText";
import { Icon, type IconName } from "./Icon";
import { Avatar } from "./table";
import "./content.css";

// ---------------------------------------------------------------- Emoji (Fluent Emoji Flat, MIT; docs/asset-licenses.md)

export const EMOJI = {
  "thumbs-up": "thumbs up",
  "tears-of-joy": "face with tears of joy",
  "open-mouth": "face with open mouth",
  "loudly-crying": "loudly crying face",
  fire: "fire",
  clapping: "clapping hands",
  "folded-hands": "folded hands",
  clown: "clown face",
  pizza: "pizza",
} as const;

export type EmojiName = keyof typeof EMOJI;
/** The eight reaction emoji, in tray order (RQ-71). Pizza is chat-only. */
export const REACTION_EMOJI: readonly EmojiName[] = ["thumbs-up", "tears-of-joy", "open-mouth", "loudly-crying", "fire", "clapping", "folded-hands", "clown"];
export const QUICK_PHRASES = ["Nice hand", "GG", "Unlucky", "Ship it"] as const;

/** The protocol's reaction characters (REACTIONS) in tray order, matching REACTION_EMOJI. */
export const REACTION_CHARS: Readonly<Record<string, EmojiName>> = {
  "👍": "thumbs-up",
  "😂": "tears-of-joy",
  "😮": "open-mouth",
  "😭": "loudly-crying",
  "🔥": "fire",
  "👏": "clapping",
  "🙏": "folded-hands",
  "🤡": "clown",
};

export function Emoji({ name, size = 30, inline }: { readonly name: EmojiName; readonly size?: number | undefined; readonly inline?: boolean | undefined }) {
  return <img className={cx("c-emoji", inline && "c-emoji--inline")} src={`/emoji/${name}.svg`} width={size} height={size} alt={EMOJI[name]} role="img" draggable={false} />;
}

export function ReactionTray({ onReact, onPhrase, cooling, phrases = true }: { readonly onReact?: ((e: EmojiName) => void) | undefined; readonly onPhrase?: ((p: string) => void) | undefined; readonly cooling?: boolean | undefined; readonly phrases?: boolean | undefined }) {
  return (
    <div className="c-tray" role="group" aria-label="Reactions">
      <div className="c-tray__emoji">
        {REACTION_EMOJI.map((e) => (
          <button key={e} type="button" className="c-tray__btn" aria-label={EMOJI[e]} disabled={cooling} onClick={() => onReact?.(e)}>
            <Emoji name={e} size={30} />
          </button>
        ))}
      </div>
      {phrases && (
        <>
          <hr className="c-tray__divider" />
          <div className="c-tray__phrases">
            {QUICK_PHRASES.map((p) => (
              <Chip key={p} kind="action" disabled={cooling} onClick={() => onPhrase?.(p)}>
                {p}
              </Chip>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Ledger

export function StatTiles({ tiles }: { readonly tiles: readonly { readonly label: string; readonly value: ReactNode }[] }) {
  return (
    <div className="c-tiles">
      {tiles.map((t) => (
        <div className="c-tile" key={t.label}>
          <span className="c-tile__label">{t.label}</span>
          <span className="c-tile__value num">{t.value}</span>
        </div>
      ))}
    </div>
  );
}

export function BalancedLine({ children }: { readonly children: ReactNode }) {
  return (
    <p className="c-balanced">
      <Icon name="check" size={15} stroke={2.2} />
      {children}
    </p>
  );
}

export function NetValue({ value }: { readonly value: number }) {
  return <span className={cx("c-net", "num", value > 0 ? "is-plus" : value < 0 ? "is-minus" : "is-zero")}>{signed(value)}</span>;
}

export interface LedgerRowView {
  readonly name: string;
  /** Shown instead of the name ("You"); the avatar keeps the name's initials. */
  readonly label?: string | undefined;
  readonly key?: string | undefined;
  readonly buyIn: number;
  readonly stack: number;
  readonly net: number;
}

/** The ledger by player (P7); `standings` (E7) ranks the rows and shows only Final and Net. */
export function LedgerTable({ rows, caption, standings }: { readonly rows: readonly LedgerRowView[]; readonly caption?: string | undefined; readonly standings?: boolean | undefined }) {
  return (
    <table className={cx("c-ledger", standings && "c-ledger--standings")}>
      {caption && <caption className="sr-only">{caption}</caption>}
      <thead>
        <tr>
          {standings && <th scope="col">#</th>}
          <th scope="col">Player</th>
          {!standings && <th scope="col">Buy-in</th>}
          <th scope="col">{standings ? "Final" : "Stack"}</th>
          <th scope="col">Net</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={r.key ?? r.name}>
            {standings && <td className="c-ledger__rank num">{i + 1}</td>}
            <th scope="row">
              <span className="c-ledger__who">
                <Avatar name={r.name} size={28} />
                {r.label ?? r.name}
              </span>
            </th>
            {!standings && <td className="num">{r.buyIn}</td>}
            <td className="num">{r.stack}</td>
            <td>
              <NetValue value={r.net} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function TimelineRow({ time, icon, text, amount }: { readonly time: string; readonly icon: IconName; readonly text: ReactNode; readonly amount?: string | undefined }) {
  return (
    <li className="c-timeline">
      <span className="c-timeline__time num">{time}</span>
      <Icon name={icon} size={18} />
      <span className="c-timeline__text">{handNode(text)}</span>
      {amount && <span className="c-timeline__amount num">{amount}</span>}
    </li>
  );
}

export type SettleRowStatus = "outstanding" | "partly" | "paid";

/**
 * A settle-up row (P9, E7, L2; P4): "Ollie pays Raj", the amount and, on a second line, where and how much is
 * paid. Rows you may act on get "Record payment"; other rows show only their status: nothing, "Partly paid" or
 * "Paid" (owner, 2026-12-07). Tapping the names opens the payments (L4). A live preview has no status at all.
 */
export function SettleRow({ from, to, amount, sub, status = "outstanding", onRecord, onOpen }: { readonly from: string; readonly to: string; readonly amount: number; readonly sub?: string | undefined; readonly status?: SettleRowStatus | undefined; readonly onRecord?: (() => void) | undefined; readonly onOpen?: (() => void) | undefined }) {
  const who = (
    <>
      <span className="c-settle__line">
        <strong>{from}</strong> <span className="c-settle__pays">{from === "You" ? "pay" : "pays"}</span> <strong>{to}</strong>
      </span>
      {/* SPEC-GAP (approved P4): the second line uses Row's sub style. The space keeps the lines apart in the text
          (both are blocks, so it isn't drawn): "Raj Friday", not "RajFriday" (label in name, WCAG 2.5.3). */}
      {sub && " "}
      {sub && <span className="c-settle__sub">{sub}</span>}
    </>
  );
  return (
    <li className={cx("c-settle", status === "paid" && "is-paid", sub && "has-sub")}>
      {onOpen ? (
        // The name holds all the visible text, the second line included (label in name, WCAG 2.5.3).
        <button type="button" className="c-settle__who c-settle__open" onClick={onOpen} aria-label={`Payments: ${from} ${from === "You" ? "pay" : "pays"} ${to}${sub ? ` ${sub}` : ""}, ${amount} chips`}>
          {who}
        </button>
      ) : (
        <span className="c-settle__who">{who}</span>
      )}
      <span className="c-settle__amount num">{amount}</span>
      {status === "paid" ? (
        <Tag variant="accent">Paid</Tag>
      ) : onRecord ? (
        <Chip kind="action" onClick={onRecord} aria-label={`Record payment: ${from} to ${to}`}>
          Record payment
        </Chip>
      ) : status === "partly" ? (
        <Tag>Partly paid</Tag>
      ) : null}
    </li>
  );
}

// ---------------------------------------------------------------- Hand log

/** Inline card in log text: mono 600, suit coloured on dark (red suits suitRedOnDark). */
export function LogCard({ card }: { readonly card: string }) {
  const red = card[1] === "h" || card[1] === "d";
  return (
    <span className={cx("c-logcard", "num", red && "is-red")} aria-label={card}>
      {rankText(card)}
      {suitSymbol(card)}
    </span>
  );
}

export interface LogStreet {
  readonly name: string;
  readonly cards?: readonly string[] | undefined;
  readonly pot?: number | undefined;
  readonly lines: readonly ReactNode[];
}

export function LiveHandCard({ hand, meta, streets, live }: { readonly hand: number; readonly meta: string; readonly streets: readonly LogStreet[]; readonly live?: boolean | undefined }) {
  return (
    <article className="c-loghand c-loghand--live" aria-label={`Hand ${hand}${live ? ", live" : ""}`}>
      <header className="c-loghand__head">
        <span className="c-loghand__title">Hand #{hand}</span>
        <span className="c-loghand__meta">{meta}</span>
      </header>
      {streets.map((s, i) => (
        <section key={i} className="c-loghand__street">
          <span className="c-loghand__street-name">
            {s.name}
            {s.cards && (
              <span className="c-loghand__cards">
                {s.cards.map((c) => (
                  <LogCard key={c} card={c} />
                ))}
              </span>
            )}
            {s.pot !== undefined && <span className="c-loghand__pot"> · pot <span className="num">{s.pot}</span></span>}
          </span>
          <ul className="c-loghand__lines">
            {s.lines.map((l, j) => (
              <li key={j}>{l}</li>
            ))}
          </ul>
        </section>
      ))}
      {live && (
        <span className="c-live">
          <span className="c-live__dot" />
          LIVE
        </span>
      )}
    </article>
  );
}

export function FinishedHandCard({ hand, time, result, board }: { readonly hand: number; readonly time?: string | undefined; readonly result: ReactNode; readonly board?: readonly string[] | undefined }) {
  return (
    <article className="c-loghand c-loghand--done" aria-label={`Hand ${hand}`}>
      <header className="c-loghand__head">
        <span className="c-loghand__title">Hand #{hand}</span>
        {time && <span className="c-loghand__meta num">{time}</span>}
      </header>
      <p className="c-loghand__result">{result}</p>
      {board && (
        <p className="c-loghand__board">
          Board{" "}
          {board.map((c) => (
            <LogCard key={c} card={c} />
          ))}
        </p>
      )}
    </article>
  );
}

// ---------------------------------------------------------------- Chat

export function ChatBubble({ name, text, time, mine, player }: { readonly name: string; readonly player?: number | null | undefined; readonly text: ReactNode; readonly time: string; readonly mine?: boolean | undefined }) {
  return (
    <li className={cx("c-msg", mine && "is-mine")}>
      {!mine && <Avatar name={name} size={28} player={player} />}
      <div className="c-msg__bubble">
        {!mine && <span className="c-msg__name">{name}</span>}
        <span className="c-msg__text">{text}</span>
        <span className="c-msg__time num">{time}</span>
      </div>
    </li>
  );
}

export function SystemLine({ children }: { readonly children: ReactNode }) {
  return <li className="c-msg-system">{handNode(children)}</li>;
}

export function Composer({ value, onChange, onSend, onEmoji, disabled, placeholder = "Message", emoji = true }: { readonly value: string; readonly onChange?: ((v: string) => void) | undefined; readonly onSend?: (() => void) | undefined; readonly onEmoji?: (() => void) | undefined; readonly disabled?: boolean | undefined; readonly placeholder?: string | undefined; readonly emoji?: boolean | undefined }) {
  return (
    <form
      className="c-composer"
      onSubmit={(e) => {
        e.preventDefault();
        onSend?.();
      }}
    >
      <div className={cx("c-composer__field", disabled && "is-disabled")}>
        <input className="c-composer__input" aria-label="Message" placeholder={placeholder} value={value} disabled={disabled} maxLength={200} onChange={(e) => onChange?.(e.target.value)} />
        {emoji && <IconButton icon="smile" label="Emoji" compact onClick={onEmoji} disabled={disabled} />}
      </div>
      <button type="submit" className="c-btn c-btn--primary c-composer__send" aria-label="Send" disabled={disabled || value.trim() === ""}>
        <Icon name="send" size={20} />
      </button>
    </form>
  );
}

export function ChatReadOnly({ onTakeSeat }: { readonly onTakeSeat?: (() => void) | undefined }) {
  return (
    <div className="c-chat-ro">
      <Icon name="lock" size={16} />
      <span className="c-chat-ro__text">Take a seat to chat</span>
      <Button size="s" variant="secondary" onClick={onTakeSeat}>
        Take a seat
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------- Theme and variant cards

export function ThemeCard({ theme, name, selected, onSelect, phone }: { readonly theme: string; readonly name: string; readonly selected: boolean; readonly onSelect?: (() => void) | undefined; readonly phone?: boolean | undefined }) {
  return (
    <button type="button" role="radio" aria-checked={selected} className={cx("c-theme-card", selected && "is-on", phone && "c-theme-card--phone")} data-theme={theme} onClick={onSelect}>
      <span className="c-theme-card__swatch">
        <span className="c-theme-card__dot" />
      </span>
      <span className="c-theme-card__name">{name}</span>
    </button>
  );
}

export function VariantCard({ name, description, selected, onSelect }: { readonly name: string; readonly description: string; readonly selected: boolean; readonly onSelect?: (() => void) | undefined }) {
  return (
    <button type="button" role="radio" aria-checked={selected} className={cx("c-variant-card", selected && "is-on")} onClick={onSelect}>
      <span className="c-variant-card__radio">{selected && <Icon name="check" size={13} stroke={2.6} />}</span>
      <span className="c-variant-card__text">
        <span className="c-variant-card__name">{name}</span>
        <span className="c-variant-card__desc">{description}</span>
      </span>
    </button>
  );
}

// ---------------------------------------------------------------- Empty and error states

export function EmptyState({ icon, title, body, page, children, dashed }: { readonly icon: IconName; readonly title: string; readonly body?: ReactNode; readonly page?: boolean | undefined; readonly children?: ReactNode; readonly dashed?: boolean | undefined }) {
  return (
    <div className={cx("c-empty", page ? "c-empty--page" : "c-empty--panel", dashed && "c-empty--dashed")}>
      <span className={page ? "c-empty__tile" : "c-empty__disc"}>
        <Icon name={icon} size={page ? 24 : 20} />
      </span>
      {page ? <h1 className="c-empty__title">{title}</h1> : <h3 className="c-empty__title">{title}</h3>}
      {body && <p className="c-empty__body">{body}</p>}
      {children && <div className="c-empty__actions">{children}</div>}
    </div>
  );
}

// ---------------------------------------------------------------- Prize moments

export interface JackpotRow {
  readonly name: string;
  readonly role: string;
  readonly amount: number;
  readonly cards?: readonly string[] | undefined;
}

/** Jackpot dialog content (wrap in Dialog variant="prize"). */
export function JackpotContent({ amount, rows, countdown, onContinue, phone }: { readonly amount: number; readonly rows: readonly JackpotRow[]; readonly countdown: string; readonly onContinue?: (() => void) | undefined; readonly phone?: boolean | undefined }) {
  return (
    <div className={cx("c-jackpot", phone && "c-jackpot--phone")}>
      <div className="c-jackpot__head">
        <span className="c-jackpot__trophy">
          <Icon name="trophy" size={26} />
        </span>
        <span className="c-jackpot__title">
          <span className="c-jackpot__overline">Bad beat jackpot</span>
          <span className="c-jackpot__amount num">{amount.toLocaleString("en-US")}</span>
        </span>
      </div>
      <ul className="c-jackpot__rows">
        {rows.map((r) => (
          <li key={r.name} className="c-jackpot__row">
            <span className="c-jackpot__cards">
              {r.cards ? (
                r.cards.map((c) => <PlayingCard key={c} card={c} mini={phone ? "jackpot-phone" : "jackpot-desktop"} />)
              ) : (
                <span className="c-jackpot__share-icon">
                  <Icon name="user" size={15} />
                </span>
              )}
            </span>
            <span className="c-jackpot__who">
              <span className="c-jackpot__name">
                <HandText text={r.name} />
              </span>
              <span className="c-jackpot__role">{r.role}</span>
            </span>
            <span className="c-jackpot__share num">{r.amount}</span>
          </li>
        ))}
      </ul>
      <Button variant="secondary" size="l" block onClick={onContinue} className="c-jackpot__continue">
        Continue · <span className="num">{countdown}</span>
      </Button>
    </div>
  );
}

export function BountyPill({ payers, each, total, phone }: { readonly payers: number; readonly each: number; readonly total: number; readonly phone?: boolean | undefined }) {
  return (
    <span className={cx("c-bounty", phone && "c-bounty--phone")} role="status">
      <span className="c-bounty__chip num">7-2</span>
      <span className="c-bounty__title">Bounty</span>
      <span className="c-bounty__line">
        {payers} {phone ? "" : "players "}pay <span className="num">{each}</span>
      </span>
      <span className="c-bounty__total num">+{total}</span>
    </span>
  );
}

// ---------------------------------------------------------------- Verify shuffle (ships later: shown only after the session)

/** The tones and icons are in verify.md (owner, 2026-12-16, B1). */
export function VerifyStatus({ tone, icon, title, body }: { readonly tone: "ok" | "warn" | "alert" | "bad"; readonly icon: IconName; readonly title: string; readonly body: string }) {
  return (
    <div className={cx("c-verify-status", (tone === "bad" || tone === "alert") && "is-bad", tone === "warn" && "is-warn")} role="status">
      <span className="c-verify-status__disc">
        <Icon name={icon} size={20} />
      </span>
      <span className="c-verify-status__text">
        <span className="c-verify-status__title">{title}</span>
        <span className="c-verify-status__body">{body}</span>
      </span>
    </div>
  );
}

/** `stacked`: the label above the value, as E8's reference draws it (owner, 2026-12-15, D4). */
export function HexLine({ label, value, onCopy, stacked }: { readonly label: string; readonly value: string; readonly onCopy?: (() => void) | undefined; readonly stacked?: boolean | undefined }) {
  return (
    <div className={cx("c-hex", stacked && "c-hex--stacked")}>
      <span className="c-hex__label">{label}</span>
      <span className="c-hex__value num">{value}</span>
      <IconButton icon="copy" label={`Copy ${label.toLowerCase()}`} compact onClick={onCopy} />
    </div>
  );
}

export function FoldedNote({ children }: { readonly children: ReactNode }) {
  return (
    <p className="c-folded-note">
      <Icon name="eye" size={15} />
      <span>{children}</span>
    </p>
  );
}

export function DeckGrid({ cards, dealt, burns, phone }: { readonly cards: readonly string[]; readonly dealt: ReadonlySet<number>; readonly burns: ReadonlySet<number>; readonly phone?: boolean | undefined }) {
  return (
    <div className={cx("c-deck", phone && "c-deck--phone")} role="img" aria-label={`Recomputed deck, ${cards.length} cards, ${dealt.size} dealt`}>
      {cards.map((c, i) => (
        <PlayingCard key={i} card={c} mini={phone ? "verify-phone" : "verify-desktop"} state={dealt.has(i) ? "dealt" : burns.has(i) ? "burn" : "unused"} />
      ))}
    </div>
  );
}
