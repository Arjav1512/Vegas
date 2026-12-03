import { useId, type ReactNode } from "react";

/** Large two-way segmented toggle (Off | On) for settings: easy to hit on a phone, state readable at a glance. */
export function Toggle({ label, value, onChange, hint, disabled, offLabel = "Off", onLabel = "On" }: { label: string; value: boolean; onChange: (v: boolean) => void; hint?: ReactNode; disabled?: boolean | undefined; offLabel?: string; onLabel?: string }) {
  return (
    <Segmented
      label={label}
      hint={hint}
      disabled={disabled}
      value={value ? "on" : "off"}
      options={[
        { id: "off", label: offLabel },
        { id: "on", label: onLabel },
      ]}
      onChange={(v) => onChange(v === "on")}
    />
  );
}

/** Large segmented choice with any number of options (radio group). */
export function Segmented<T extends string>({ label, value, options, onChange, hint, disabled }: { label: string; value: T; options: readonly { id: T; label: string }[]; onChange: (v: T) => void; hint?: ReactNode; disabled?: boolean | undefined }) {
  const id = useId();
  return (
    <div className="setting-row">
      <div className="setting-text">
        <span id={id} className="setting-label">
          {label}
        </span>
        {hint && <span className="hint">{hint}</span>}
      </div>
      <div className="seg-big" role="radiogroup" aria-labelledby={id}>
        {options.map((o) => (
          <button key={o.id} type="button" role="radio" aria-checked={value === o.id} className={value === o.id ? "active" : ""} disabled={disabled} onClick={() => onChange(o.id)}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** A whole-number setting with − and + buttons. */
export function Stepper({ label, value, min, max, step = 1, onChange, hint, disabled, suffix }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; hint?: ReactNode; disabled?: boolean | undefined; suffix?: string }) {
  const id = useId();
  const clamp = (v: number) => Math.min(max, Math.max(min, Math.round(v)));
  return (
    <div className="setting-row">
      <div className="setting-text">
        <label htmlFor={id} className="setting-label">
          {label}
        </label>
        {hint && <span className="hint">{hint}</span>}
      </div>
      <div className="stepper">
        <button type="button" aria-label={`Less ${label}`} disabled={disabled || value <= min} onClick={() => onChange(clamp(value - step))}>
          −
        </button>
        <input id={id} inputMode="numeric" value={value} disabled={disabled} onChange={(e) => onChange(clamp(Number(e.target.value.replace(/[^0-9]/g, "")) || min))} />
        {suffix && <span className="hint">{suffix}</span>}
        <button type="button" aria-label={`More ${label}`} disabled={disabled || value >= max} onClick={() => onChange(clamp(value + step))}>
          +
        </button>
      </div>
    </div>
  );
}
