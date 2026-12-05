// Gallery: the outlined action button (action-button.md) in all four themes, every state, with a contrast table measured
// live from the rendered colours (WCAG 2.1: label 4.5:1, border 3:1 against the console ground).
import { useEffect, useRef, useState } from "react";
import { THEMES, type ThemeName } from "../styles/tokens";
import { ActionButton, PreActions, type ActionTone } from "../ui/console";
import type { ForcedState } from "../ui/controls";
import { preActionOptions } from "../lib/preActions";
import "./actionButtons.css";

const THEME_LABEL: Record<ThemeName, string> = { jade: "Jade", oxblood: "Oxblood", ink: "Ink", carbon: "Carbon" };

function Row({ phone, children }: { phone?: boolean | undefined; children: React.ReactNode }) {
  return <div className={phone ? "ab-row ab-row--phone" : "ab-row"}>{children}</div>;
}

function Pre({ phone, toCall, initial }: { phone?: boolean | undefined; toCall: number; initial: string }) {
  const [sel, setSel] = useState<string | null>(initial);
  return (
    <div className={phone ? "ab-pre ab-pre--phone" : "ab-pre"}>
      <PreActions options={preActionOptions(toCall)} selected={sel} onSelect={setSel} phone={phone} />
    </div>
  );
}

function StateRow({ tone, label, k }: { tone: ActionTone; label: string; k: string }) {
  const states: { name: string; force?: ForcedState; disabled?: boolean; pressed?: boolean }[] =
    tone === "neutral"
      ? [{ name: "default" }, { name: "hover", force: "hover" }, { name: "pressed", force: "pressed" }, { name: "focus", force: "focus" }, { name: "chosen", pressed: true }]
      : [{ name: "default" }, { name: "hover", force: "hover" }, { name: "pressed", force: "pressed" }, { name: "focus", force: "focus" }, { name: "disabled", disabled: true }];
  return (
    <div className="ab-row ab-row--states">
      {states.map((s) => (
        <div key={s.name} className="ab-state">
          <ActionButton tone={tone} label={label} hint={k} force={s.force} disabled={s.disabled} pressed={tone === "neutral" ? Boolean(s.pressed) : undefined} />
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
    el.querySelectorAll<HTMLButtonElement>(".c-act:not([data-force]):not(:disabled)").forEach((b) => {
      const what = `${b.querySelector(".c-act__label")?.textContent ?? ""}${b.classList.contains("is-on") ? " (chosen)" : ""}`;
      if (seen.has(what)) return;
      seen.add(what);
      const cs = getComputedStyle(b);
      const bg = over(parse(cs.backgroundColor), ground);
      out.push({ what, text: ratio(parse(cs.color), bg), border: ratio(over(parse(cs.borderTopColor), ground), ground) });
    });
    setRows(out);
  }, [root]);
  return (
    <table className="ab-contrast">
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
            <td className={r.text >= 4.5 ? "num ab-pass" : "num ab-fail"}>{r.text.toFixed(1)}:1</td>
            <td className={r.border >= 3 ? "num ab-pass" : "num ab-fail"}>{r.border.toFixed(1)}:1</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ThemePanel({ theme, phone }: { theme: ThemeName; phone?: boolean | undefined }) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div className="ab-theme" data-theme={theme} ref={ref}>
      <p className="ab-theme__name">{THEME_LABEL[theme]}</p>
      <p className="ab-label">Your turn, facing a bet</p>
      <Row phone={phone}>
        <ActionButton tone="danger" label="Fold" hint="F" phone={phone} />
        <ActionButton tone="accent" label="Call 20" hint="C" phone={phone} />
        <ActionButton tone="strong" label="Raise 70" hint="R" phone={phone} />
      </Row>
      <p className="ab-label">Your turn, nothing to call</p>
      <Row phone={phone}>
        <ActionButton tone="danger" label="Fold" hint="F" phone={phone} />
        <ActionButton tone="accent" label="Check" hint="K" phone={phone} />
        <ActionButton tone="strong" label="Bet 4" hint="R" phone={phone} />
      </Row>
      <p className="ab-label">Pre-actions, no bet (click to choose)</p>
      <Pre phone={phone} toCall={0} initial="checkFold" />
      <p className="ab-label">Pre-actions, facing a bet</p>
      <Pre phone={phone} toCall={20} initial="fold" />
      {!phone && (
        <>
          <p className="ab-label">States: Fold</p>
          <StateRow tone="danger" label="Fold" k="F" />
          <p className="ab-label">States: Call / Check</p>
          <StateRow tone="accent" label="Call 20" k="C" />
          <p className="ab-label">States: Bet / Raise</p>
          <StateRow tone="strong" label="Raise 70" k="R" />
          <p className="ab-label">States: pre-action</p>
          <StateRow tone="neutral" label="Check" k="K" />
          <p className="ab-label">Longest labels at real size</p>
          <Row>
            <ActionButton tone="neutral" label="Check / Fold" hint="F" pressed />
            <ActionButton tone="strong" label="All-in 12345" hint="R" />
            <ActionButton tone="danger" label="Fold, not check?" hint="F" />
          </Row>
          <Contrast root={ref} />
        </>
      )}
    </div>
  );
}

export function ActionButtonThemes({ phone }: { phone?: boolean | undefined }) {
  return (
    <div className={phone ? "ab-themes ab-themes--phone" : "ab-themes"}>
      {THEMES.map((t) => (
        <ThemePanel key={t} theme={t} phone={phone} />
      ))}
    </div>
  );
}
