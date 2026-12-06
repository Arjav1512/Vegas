// Pages that need the game server wait here until it answers (docs/persistence-audit.md §2.2, P2). The free Render
// server sleeps after 15 idle minutes and takes about a minute to wake; static pages on Vercel load instantly either
// way. If the health check has not answered within 2 s, the page says the server is waking up and keeps checking.
import { useEffect, useState, type ReactNode } from "react";
import { serverAwake } from "../lib/api";
import { Button } from "../ui/controls";
import { Icon } from "../ui/Icon";
import { EntryHeader } from "./EntryHeader";
import { EntryLoading } from "./LinkInvalid";
import "./entry.css";

const WAKING_AFTER_MS = 2_000;
const POLL_MS = 3_000;
const REQUEST_TIMEOUT_MS = 10_000;
/** Render's wake-up takes about a minute; after two, something else is wrong. */
const GIVE_UP_MS = 120_000;

/** Once the server has answered in this page load, later pages pass straight through. */
let awake = false;

type GateState = "checking" | "waking" | "ready" | "unreachable";

export function ServerGate({ children, loading = null }: { children: ReactNode; loading?: ReactNode }) {
  const [state, setState] = useState<GateState>(awake ? "ready" : "checking");
  const [round, setRound] = useState(0);

  useEffect(() => {
    if (awake) return;
    let stopped = false;
    let next: ReturnType<typeof setTimeout> | undefined;
    const started = Date.now();
    const slow = setTimeout(() => setState((s) => (s === "checking" ? "waking" : s)), WAKING_AFTER_MS);
    const check = async () => {
      const ctl = new AbortController();
      const timeout = setTimeout(() => ctl.abort(), REQUEST_TIMEOUT_MS);
      const ok = await serverAwake(ctl.signal);
      clearTimeout(timeout);
      if (stopped) return;
      if (ok) {
        awake = true;
        setState("ready");
      } else if (Date.now() - started >= GIVE_UP_MS) setState("unreachable");
      else {
        setState("waking");
        next = setTimeout(() => void check(), POLL_MS);
      }
    };
    void check();
    return () => {
      stopped = true;
      clearTimeout(slow);
      clearTimeout(next);
    };
  }, [round]);

  if (state === "ready") return children;
  // SPEC-GAP: the waking-up state is not drawn (an empty-state.md variant to come); the entry page's spinner and one line.
  if (state === "waking") return <EntryLoading text="Waking up the table server. This can take up to a minute." />;
  if (state === "unreachable") {
    return (
      <ServerUnreachable
        onRetry={() => {
          setState("checking");
          setRound((r) => r + 1);
        }}
      />
    );
  }
  return loading;
}

/**
 * SPEC-GAP: "can't reach the table server" is not drawn. It uses the E5 notice layout (icon tile, title, one line)
 * with a single primary "Try again" in place of E5's paste-a-link and create actions, which also need the server.
 */
function ServerUnreachable({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="t-entry">
      <EntryHeader />
      <main className="t-notice-page">
        <span className="t-notice-page__icon" aria-hidden="true">
          <Icon name="x" size={20} />
        </span>
        <h1 className="t-notice-page__title">Can't reach the table server</h1>
        <p className="t-notice-page__text" role="alert">
          It may be restarting or offline. Check your connection, then try again in a minute.
        </p>
        <Button variant="primary" size="l" block onClick={onRetry}>
          Try again
        </Button>
      </main>
    </div>
  );
}
