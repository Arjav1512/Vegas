// A whole-number field that edits as text and reports a number when it parses (settings rows: blinds, bounty, buy-in).
import { useEffect, useState } from "react";
import { Field } from "../../ui/controls";

export function NumberField({ label, value, min, max, suffix, width, disabled, onChange }: { label: string; value: number; min: number; max: number; suffix?: string; width?: number; disabled?: boolean; onChange: (v: number) => void }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  return (
    <Field
      label={label}
      hideLabel
      size="compact"
      numeric
      suffix={suffix}
      width={width}
      disabled={disabled}
      inputMode="numeric"
      value={text}
      onChange={(e) => {
        const t = e.target.value.replace(/[^0-9]/g, "");
        setText(t);
        const n = Number(t);
        if (t !== "" && n >= min && n <= max) onChange(n);
      }}
      onBlur={() => setText(String(value))}
    />
  );
}
