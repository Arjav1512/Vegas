import { useState, type FormEvent } from "react";
import { ApiError, api } from "../lib/api";
import { navigate } from "../lib/router";
import { saveInvitePath, saveSeatToken } from "../lib/session";

export function CreateTable() {
  const [form, setForm] = useState({ tableName: "Home game", hostNickname: "", smallBlind: 1, bigBlind: 2, maxSeats: 9, minBuyIn: 80, maxBuyIn: 400, actionTimeoutSec: 30 });
  const [age, setAge] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: k === "tableName" || k === "hostNickname" ? e.target.value : Number(e.target.value) });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const r = await api.createTable({ ...form, ageConfirmed: true });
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
      <form className="panel" onSubmit={(e) => void submit(e)}>
        <h1 className="brand">VEGAS</h1>
        <p className="lede">Private poker for your home game. Create a table, share the link, play.</p>
        <label>
          Table name
          <input value={form.tableName} onChange={set("tableName")} maxLength={40} required />
        </label>
        <label>
          Your nickname
          <input value={form.hostNickname} onChange={set("hostNickname")} minLength={2} maxLength={20} required autoFocus />
        </label>
        <div className="row">
          <label>
            Small blind
            <input type="number" min={1} value={form.smallBlind} onChange={set("smallBlind")} />
          </label>
          <label>
            Big blind
            <input type="number" min={1} value={form.bigBlind} onChange={set("bigBlind")} />
          </label>
          <label>
            Seats
            <select value={form.maxSeats} onChange={set("maxSeats")}>
              {[2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="row">
          <label>
            Min buy-in
            <input type="number" min={1} value={form.minBuyIn} onChange={set("minBuyIn")} />
          </label>
          <label>
            Max buy-in
            <input type="number" min={1} value={form.maxBuyIn} onChange={set("maxBuyIn")} />
          </label>
          <label>
            Turn timer (s)
            <input type="number" min={10} max={120} value={form.actionTimeoutSec} onChange={set("actionTimeoutSec")} />
          </label>
        </div>
        <label className="check">
          <input type="checkbox" checked={age} onChange={(e) => setAge(e.target.checked)} required />I am 18 or older
        </label>
        <p className="hint">No-Limit Hold'em · play chips only, settled outside the app.</p>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn btn-primary btn-big" disabled={busy || !age}>
          Create table
        </button>
      </form>
    </main>
  );
}
