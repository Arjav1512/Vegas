import { VARIANT_KINDS, type VariantKind } from "@vegas/protocol";
import { VARIANT_NAMES } from "../game/settings";
import { useState, type FormEvent } from "react";
import { ApiError, api } from "../lib/api";
import { navigate } from "../lib/router";
import { saveInvitePath, saveSeatToken } from "../lib/session";
import { validateTableForm, type TableField, type TableForm } from "../lib/validate";

const INITIAL: TableForm = { tableName: "Home game", hostNickname: "", smallBlind: "1", bigBlind: "2", maxSeats: "9", minBuyIn: "80", actionTimeoutSec: "30" };

function Field({ id, label, value, error, onChange, onBlur, numeric = false, hint, autoFocus = false }: { id: TableField; label: string; value: string; error: string | undefined; onChange: (v: string) => void; onBlur: () => void; numeric?: boolean; hint?: string; autoFocus?: boolean }) {
  return (
    <label className={error ? "field field-invalid" : "field"}>
      {label}
      <input
        id={id}
        value={value}
        inputMode={numeric ? "numeric" : undefined}
        pattern={numeric ? "[1-9][0-9]*" : undefined}
        autoComplete="off"
        autoFocus={autoFocus}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
        onChange={(e) => onChange(numeric ? e.target.value.replace(/\s/g, "") : e.target.value)}
        onBlur={onBlur}
      />
      {error ? (
        <span id={`${id}-error`} className="field-error" role="alert">
          {error}
        </span>
      ) : (
        hint && (
          <span id={`${id}-hint`} className="field-hint">
            {hint}
          </span>
        )
      )}
    </label>
  );
}

export function CreateTable() {
  const [form, setForm] = useState<TableForm>(INITIAL);
  const [touched, setTouched] = useState<Partial<Record<TableField, boolean>>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [variant, setVariant] = useState<VariantKind>("NLHE");
  const { value, errors } = validateTableForm(form);
  const shown = (f: TableField) => (touched[f] || form[f] !== INITIAL[f] ? errors[f] : undefined);
  const bind = (f: TableField) => ({
    id: f,
    value: form[f],
    error: shown(f),
    onChange: (v: string) => setForm({ ...form, [f]: v }),
    onBlur: () => setTouched({ ...touched, [f]: true }),
  });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!value) return;
    setError(null);
    setBusy(true);
    try {
      const r = await api.createTable({ ...value, variant });
      saveSeatToken(r.tableId, r.guestToken);
      saveInvitePath(r.tableId, r.invitePath);
      navigate(`/t/${r.tableId}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="page">
      <form className="panel" onSubmit={(e) => void submit(e)} noValidate>
        <h1 className="brand">VEGAS</h1>
        <p className="lede">Private poker for your home game. Create a table, share the link, play.</p>
        <Field label="Table name" {...bind("tableName")} />
        <Field label="Your nickname" {...bind("hostNickname")} autoFocus />
        <fieldset className="field variant-pick">
          <legend>Game</legend>
          <div className="seg-big" role="radiogroup" aria-label="Game">
            {VARIANT_KINDS.map((v) => (
              <button key={v} type="button" role="radio" aria-checked={variant === v} className={variant === v ? "active" : ""} onClick={() => setVariant(v)}>
                {VARIANT_NAMES[v]}
              </button>
            ))}
          </div>
        </fieldset>
        <div className="row">
          <Field label="Small blind" numeric {...bind("smallBlind")} />
          <Field label="Big blind" numeric {...bind("bigBlind")} />
          <label className="field">
            Seats
            <select value={form.maxSeats} onChange={(e) => setForm({ ...form, maxSeats: e.target.value })}>
              {[2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
                <option key={n} value={String(n)}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="row row-2">
          <Field label="Minimum buy-in" numeric hint="No maximum. Rebuy any time between hands." {...bind("minBuyIn")} />
          <Field label="Turn timer (seconds)" numeric hint="10–120" {...bind("actionTimeoutSec")} />
        </div>
        <p className="hint">
          {VARIANT_NAMES[variant]} · change the game any time in Game settings · play chips only, settled outside the app.
        </p>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button className="btn btn-primary btn-big" disabled={busy || !value} aria-describedby={!value ? "form-status" : undefined}>
          Create table
        </button>
        {!value && (
          <p id="form-status" className="field-hint">
            Fix the highlighted fields to continue.
          </p>
        )}
      </form>
    </main>
  );
}
