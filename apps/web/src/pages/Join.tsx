import type { InvitePreview } from "@vegas/protocol";
import { useEffect, useState, type FormEvent } from "react";
import { ApiError, api } from "../lib/api";
import { navigate } from "../lib/router";
import { saveSeatToken } from "../lib/session";

export function Join({ token }: { token: string }) {
  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [nickname, setNickname] = useState("");
  const [age, setAge] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.preview(token).then(setPreview, (err: unknown) => setLoadError(err instanceof ApiError ? err.message : "Could not load this invite."));
  }, [token]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const r = await api.join(token, nickname);
      saveSeatToken(r.tableId, r.guestToken);
      navigate(`/t/${r.tableId}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  if (loadError) {
    return (
      <main className="page">
        <div className="panel">
          <h1 className="brand">VEGAS</h1>
          <p className="error" role="alert">{loadError}</p>
        </div>
      </main>
    );
  }
  if (!preview) return <main className="page"><p className="loading">Loading invite…</p></main>;
  return (
    <main className="page">
      <form className="panel" onSubmit={(e) => void submit(e)}>
        <h1 className="brand">VEGAS</h1>
        <h2>{preview.tableName}</h2>
        <p className="lede">
          Hosted by {preview.hostNickname} · No-Limit Hold'em {preview.smallBlind}/{preview.bigBlind} · min buy-in {preview.minBuyIn} · {preview.freeSeats} of {preview.maxSeats} seats free
        </p>
        <label>
          Your nickname
          <input value={nickname} onChange={(e) => setNickname(e.target.value)} minLength={2} maxLength={20} required autoFocus />
        </label>
        <label className="check">
          <input type="checkbox" checked={age} onChange={(e) => setAge(e.target.checked)} required />I am 18 or older
        </label>
        <p className="hint">No account needed. Play chips only.</p>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn btn-primary btn-big" disabled={busy || !age}>
          Join table
        </button>
      </form>
    </main>
  );
}
