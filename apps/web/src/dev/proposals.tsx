// Batch 2 proposals for the owner's approval (dev gallery only): the outlined action and pre-action buttons (part 5)
// and the best-hand display (part 3). Built from existing tokens and components; nothing here reaches the screens
// until approved. After approval the button becomes a ui/ component and its spec goes into docs/design-system/.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { THEMES, type ThemeName } from "../styles/tokens";
import { PlayingCard, Board, type CardSize } from "../ui/cards";
import "./proposals.css";

const THEME_LABEL: Record<ThemeName, string> = { jade: "Jade", oxblood: "Oxblood", ink: "Ink", carbon: "Carbon" };
type Tone = "danger" | "accent" | "strong" | "neutral";
type Force = "hover" | "pressed" | "focus";

function OB({ tone, label, k, selected, force, disabled, phone, onClick }: { tone: Tone; label: string; k?: string | undefined; selected?: boolean | undefined; force?: Force | undefined; disabled?: boolean | undefined; phone?: boolean | undefined; onClick?: (() => void) | undefined }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={["p-ob", `p-ob--${tone}`, phone && "p-ob--phone", selected && "is-selected"].filter(Boolean).join(" ")}
      data-force={force}
      disabled={disabled}
      aria-pressed={tone === "neutral" || selected !== undefined ? Boolean(selected) : undefined}
      aria-keyshortcuts={k}
      data-contrast={label}
    >
      {label}
      {k && !phone && <span className="p-ob__key" aria-hidden="true">{k}</span>}
    </button>
  );
}

function Pre({ phone, facing, initial }: { phone?: boolean | undefined; facing?: boolean | undefined; initial: string }) {
  const opts = facing
    ? [
        { id: "fold", label: "Fold", k: "F", danger: true, rule: "Folds on your turn." },
        { id: "call", label: "Call 20", k: "C", rule: "Clears if the amount to call changes." },
        { id: "callAny", label: "Call any", k: "A", rule: "Calls any bet, including all-in." },
      ]
    : [
        { id: "checkFold", label: "Check / Fold", k: "F", rule: "Checks if it can. Folds if anyone bets." },
        { id: "check", label: "Check", k: "K", rule: "Checks. Clears if anyone bets." },
        { id: "callAny", label: "Call any", k: "A", rule: "Calls any bet, including all-in." },
      ];
  const [sel, setSel] = useState<string | null>(initial);
  const chosen = opts.find((o) => o.id === sel);
  return (
    <>
      <div className={phone ? "p-row p-row--phone" : "p-row"} role="group" aria-label="Pre-actions">
        {opts.map((o) => (
          <OB key={o.id} tone={o.danger && sel === o.id ? "danger" : "neutral"} label={o.label} k={o.k} selected={sel === o.id} phone={phone} onClick={() => setSel(sel === o.id ? null : o.id)} />
        ))}
      </div>
      {!phone && chosen && (
        <p className="p-rule">
          <strong>{chosen.label}:</strong> {chosen.rule}
        </p>
      )}
    </>
  );
}

function StateRow({ tone, label, k }: { tone: Tone; label: string; k: string }) {
  const states: { name: string; force?: Force; disabled?: boolean; selected?: boolean }[] =
    tone === "neutral"
      ? [{ name: "default" }, { name: "hover", force: "hover" }, { name: "pressed", force: "pressed" }, { name: "focus", force: "focus" }, { name: "selected", selected: true }]
      : [{ name: "default" }, { name: "hover", force: "hover" }, { name: "pressed", force: "pressed" }, { name: "focus", force: "focus" }, { name: "disabled", disabled: true }];
  return (
    <div className="p-row p-row--states">
      {states.map((s) => (
        <div key={s.name} className="p-state">
          <OB tone={tone} label={label} k={k} force={s.force} disabled={s.disabled} selected={s.selected} />
          {s.name}
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- contrast (measured live, WCAG 2.1)

type RGBA = [number, number, number, number];
function parse(c: string): RGBA {
  const m = c.match(/rgba?\(([^)]+)\)/);
  if (!m) return [0, 0, 0, 0];
  const p = m[1]!.split(/[ ,/]+/).filter(Boolean).map(Number);
  return [p[0]!, p[1]!, p[2]!, p[3] ?? 1];
}
const over = (top: RGBA, bottom: RGBA): RGBA => [0, 1, 2].map((i) => top[i]! * top[3] + bottom[i]! * (1 - top[3])).concat(1) as RGBA;
function lum([r, g, b]: RGBA): number {
  const f = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
const ratio = (a: RGBA, b: RGBA) => {
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m) as [number, number];
  return (x + 0.05) / (y + 0.05);
};

function Contrast({ root }: { root: React.RefObject<HTMLDivElement | null> }) {
  const [rows, setRows] = useState<{ what: string; text: number; border: number }[]>([]);
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const ground = parse(getComputedStyle(el).backgroundColor);
    const seen = new Set<string>();
    const out: { what: string; text: number; border: number }[] = [];
    el.querySelectorAll<HTMLButtonElement>(".p-ob[data-contrast]:not([data-force]):not(:disabled)").forEach((b) => {
      const what = `${b.dataset.contrast}${b.classList.contains("is-selected") ? " (selected)" : ""}`;
      if (seen.has(what)) return;
      seen.add(what);
      const cs = getComputedStyle(b);
      const bg = over(parse(cs.backgroundColor), ground);
      out.push({ what, text: ratio(parse(cs.color), bg), border: ratio(over(parse(cs.borderTopColor), ground), ground) });
    });
    setRows(out);
  }, [root]);
  return (
    <table className="p-contrast">
      <thead>
        <tr>
          <th>Button</th>
          <th>Label (AA 4.5)</th>
          <th>Border vs ground (non-text 3)</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.what}>
            <td>{r.what}</td>
            <td className={r.text >= 4.5 ? "num p-pass" : "num p-fail"}>{r.text.toFixed(1)}:1</td>
            <td className={r.border >= 3 ? "num p-pass" : "num p-fail"}>{r.border.toFixed(1)}:1</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ThemePanel({ theme, phone }: { theme: ThemeName; phone?: boolean | undefined }) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div className="p-theme" data-theme={theme} ref={ref}>
      <p className="p-theme__name">{THEME_LABEL[theme]}</p>
      <p className="p-label">Your turn, facing a bet</p>
      <div className={phone ? "p-row p-row--phone" : "p-row"}>
        <OB tone="danger" label="Fold" k="F" phone={phone} />
        <OB tone="accent" label="Call 20" k="C" phone={phone} />
        <OB tone="strong" label="Raise 70" k="R" phone={phone} />
      </div>
      <p className="p-label">Your turn, nothing to call</p>
      <div className={phone ? "p-row p-row--phone" : "p-row"}>
        <OB tone="danger" label="Fold" k="F" phone={phone} />
        <OB tone="accent" label="Check" k="K" phone={phone} />
        <OB tone="strong" label="Bet 4" k="R" phone={phone} />
      </div>
      <p className="p-label">Pre-actions, no bet (click to choose)</p>
      <Pre phone={phone} initial="checkFold" />
      <p className="p-label">Pre-actions, facing a bet</p>
      <Pre phone={phone} facing initial="call" />
      {!phone && (
        <>
          <p className="p-label">States: Fold</p>
          <StateRow tone="danger" label="Fold" k="F" />
          <p className="p-label">States: Call / Check</p>
          <StateRow tone="accent" label="Call 20" k="C" />
          <p className="p-label">States: Bet / Raise</p>
          <StateRow tone="strong" label="Raise 70" k="R" />
          <p className="p-label">States: pre-action</p>
          <StateRow tone="neutral" label="Check" k="K" />
          <Contrast root={ref} />
        </>
      )}
    </div>
  );
}

export function ButtonsProposal() {
  return (
    <div className="p-themes">
      {THEMES.map((t) => (
        <ThemePanel key={t} theme={t} />
      ))}
    </div>
  );
}

export function ButtonsProposalPhone() {
  return (
    <div style={{ display: "grid", gap: 12 }}>
      {THEMES.map((t) => (
        <ThemePanel key={t} theme={t} phone />
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- best hand

interface Case {
  readonly title: string;
  readonly hole: readonly string[];
  readonly board: readonly (readonly string[])[];
  readonly results: readonly { board?: string; rank: string; detail?: string; five: readonly string[] }[];
}

const CASES: readonly Case[] = [
  { title: "Hold'em, turn", hole: ["Ks", "9d"], board: [["Kh", "9c", "4d", "2s"]], results: [{ rank: "Two pair", detail: "Kings and nines, four kicker", five: ["Ks", "Kh", "9d", "9c", "4d"] }] },
  { title: "Hold'em, river", hole: ["Ah", "Th"], board: [["Kh", "9c", "4h", "2h", "7h"]], results: [{ rank: "Flush", detail: "Ace high", five: ["Ah", "Kh", "Th", "7h", "4h"] }] },
  { title: "Pot-limit Omaha: exactly two from your hand, three from the board", hole: ["Ah", "Kh", "Qs", "Jd"], board: [["Th", "9h", "4h", "2c", "7s"]], results: [{ rank: "Flush", detail: "Ace high", five: ["Ah", "Kh", "Th", "9h", "4h"] }] },
  { title: "Pineapple, after the discard", hole: ["Qd", "Qc"], board: [["Qh", "8s", "8d"]], results: [{ rank: "Full house", detail: "Queens full of eights", five: ["Qd", "Qc", "Qh", "8s", "8d"] }] },
  {
    title: "Double board PLO: one result per board",
    hole: ["Ah", "Ad", "Kc", "Qc"],
    board: [
      ["As", "7d", "2h", "9s", "3c"],
      ["Jc", "Tc", "5c", "5d", "8h"],
    ],
    results: [
      { board: "Board 1", rank: "Three of a kind", detail: "Aces", five: ["Ah", "Ad", "As", "9s", "7d"] },
      { board: "Board 2", rank: "Flush", detail: "King high", five: ["Kc", "Qc", "Jc", "Tc", "5c"] },
    ],
  },
];

function BestHandInfo({ r, phone }: { r: Case["results"][number]; phone?: boolean | undefined }) {
  return (
    <div className="p-bh-info" aria-label={`Your best hand${r.board ? ` on ${r.board}` : ""}: ${r.rank}${r.detail ? `, ${r.detail}` : ""}`}>
      {r.board && <span className="p-bh-boardlabel">{r.board}</span>}
      <span className="p-bh-rank">{r.rank}</span>
      {r.detail && <span className="p-bh-detail">{r.detail}</span>}
      <span className="p-bh-five" aria-hidden="true">
        {r.five.map((c) => (
          <PlayingCard key={c} card={c} mini={phone ? "seat-show-4-phone" : "seat-show-phone"} />
        ))}
      </span>
    </div>
  );
}

function CaseView({ c, phone }: { c: Case; phone?: boolean | undefined }) {
  const used = new Set(c.results.flatMap((r) => r.five));
  const four = c.hole.length > 3;
  const size: CardSize = phone ? (four ? "plo-you-phone" : "you-phone") : four ? "plo-you-desktop" : "you-desktop";
  const double = c.board.length > 1;
  return (
    <div className={phone ? "p-bh-case p-bh-case--phone" : "p-bh-case"}>
      <div className="p-bh-hand">
        <div className="p-bh-cards" role="group" aria-label={`Your cards: ${c.hole.join(", ")}`}>
          {c.hole.map((h) => (
            <PlayingCard key={h} card={h} size={size} state={used.has(h) ? "used" : undefined} />
          ))}
        </div>
        {!four && (
          <div className="p-bh-info">
            <span className="p-bh-stack num">436</span>
            {c.results.map((r) => (
              <BestHandInfo key={r.rank + (r.board ?? "")} r={r} phone={phone} />
            ))}
          </div>
        )}
      </div>
      <div className="p-bh-board">
        <span className="p-bh-street">{c.title}</span>
        <Board
          phone={phone && !double}
          rows={c.board.map((b, i) => ({
            label: `Board ${i + 1}`,
            cards: [...b],
            states: Object.fromEntries(b.map((card, k) => [k, used.has(card) ? "used" : undefined]).filter(([, v]) => v)) as Record<number, "used">,
          }))}
        />
        {four && (
          <div className="p-bh-boards">
            {c.results.map((r) => (
              <BestHandInfo key={r.rank + (r.board ?? "")} r={r} phone={phone} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function BestHandProposal({ phone }: { phone?: boolean | undefined }): ReactNode {
  return (
    <div className="p-bh-grid">
      {CASES.map((c) => (
        <CaseView key={c.title} c={c} phone={phone} />
      ))}
    </div>
  );
}
