// Landing (docs/design-system/screens/E1Landing.md): the pitch, Create a table, join by pasting an invite link, a live
// preview of the table (the real table component on a fixed, synthetic state, scaled and inert), the three fairness
// points, and the games and house rules.
import type { TableView } from "@vegas/protocol";
import { useEffect, useState } from "react";
import { serverAwake } from "../lib/api";
import { navigate } from "../lib/router";
import { useNarrow } from "../lib/useNarrow";
import { CounterTable } from "../table/counter/CounterTable";
import { Button, Field } from "../ui/controls";
import { Icon } from "../ui/Icon";
import { EntryHeader } from "./EntryHeader";
import "./entry.css";

const noop = () => undefined;
const send = (() => Promise.resolve({ type: "ACK" })) as never;

/** The path of a Vegas invite link pasted as a full URL or a path; null when it is not one. */
export function invitePathOf(text: string): string | null {
  const m = /\/join\/([A-Za-z0-9_-]{16,128})\/?(?:[?#].*)?$/.exec(text.trim());
  return m ? `/join/${m[1]}` : null;
}

/** The preview's synthetic table state, loaded in its own chunk so the fixtures stay out of the main bundle. */
function usePreviewView(): TableView | null {
  const [view, setView] = useState<TableView | null>(null);
  useEffect(() => {
    let live = true;
    void import("../dev/fixtures").then((m) => live && setView(m.previewTable()));
    return () => {
      live = false;
    };
  }, []);
  return view;
}

function Preview({ width, view }: { width: number; view: TableView | null }) {
  const scale = width / 1440;
  return (
    <div className="t-preview" style={{ width, height: 900 * scale }} aria-hidden="true" inert>
      {view && (
        <CounterTable
          view={view}
          now={view.turn ? view.turn.deadline - 18_000 : 0}
          fit={{ frame: "desktop", scale, left: 0, top: 0, width, height: 900 * scale, wide: false }}
          onPickSeat={null}
          selectedSeat={null}
          reconnecting={false}
          onRetry={noop}
          onResume={noop}
          header={{ send, unread: 0, open: null, onPanel: noop, onAddChips: noop, onReactions: noop, reactionsOpen: false, onEndSession: noop }}
          console={{ send, pending: false, onAct: noop, onSit: noop, onAddChips: noop, onChat: noop, onSettings: noop, initialPreAction: "checkFold" }}
        />
      )}
    </div>
  );
}

/** Paste an invite link and Join (E1, E5). */
export function JoinForm() {
  const [link, setLink] = useState("");
  const [error, setError] = useState<string | null>(null);
  const join = () => {
    const path = invitePathOf(link);
    if (!path) return setError("That isn't a Vegas invite link. It looks like …/join/ and a code.");
    navigate(path);
  };
  return (
    <form
      className="t-landing__join"
      onSubmit={(e) => {
        e.preventDefault();
        join();
      }}
    >
      <Field label="Invite link" size="large" hideLabel icon="link" placeholder="Paste an invite link" value={link} error={error} onChange={(e) => (setLink(e.target.value), setError(null))} />
      <Button size="l" variant="secondary" type="submit">
        Join
      </Button>
    </form>
  );
}

/** `toast`: an E3 success toast under the header ("Account created. Welcome to Vegas.", P5). */
export function Landing({ toast }: { toast?: string } = {}) {
  const view = usePreviewView();
  const narrow = useNarrow();
  // Start waking a sleeping game server while the visitor reads (it takes about a minute); nothing waits for it.
  useEffect(() => void serverAwake(), []);
  return (
    <div className="t-entry">
      <EntryHeader create toast={toast} />
      <main className="t-landing">
        <section className="t-landing__hero">
          <p className="t-landing__over">Private poker for your group</p>
          <h1 className="t-landing__title">Your home game, online.</h1>
          <p className="t-landing__lede">Play money, real friends. Create a table, send the link, deal. No download. Friends join with just a link.</p>
          <Button variant="primary" size="xl" className="t-landing__create" onClick={() => navigate("/new")}>
            Create a table
          </Button>
          <JoinForm />
        </section>
        <section className={narrow ? "t-landing__phone-preview" : "t-landing__preview"}>
          <Preview width={narrow ? 350 : 690} view={view} />
        </section>
        <ul className="t-landing__points">
          <li>
            <span className="t-landing__icon">
              <Icon name="shield" size={18} />
            </span>
            <span>
              <strong>A shuffle you can check</strong>
              <span>Every deck is locked before the deal. Players can check their hands after the game.</span>
            </span>
          </li>
          <li>
            <span className="t-landing__icon">
              <Icon name="lock" size={18} />
            </span>
            <span>
              <strong>No HUDs, no odds</strong>
              <span>Nobody sees stats or equity. Just cards and reads.</span>
            </span>
          </li>
          <li>
            <span className="t-landing__icon">
              <Icon name="user" size={18} />
            </span>
            <span>
              <strong>Guests welcome</strong>
              <span>Send a link. Friends sit down without an account.</span>
            </span>
          </li>
        </ul>
        <p className="t-landing__games">
          <strong>Games</strong> No-limit Hold&apos;em · Pot-limit Omaha · Pineapple · Double board PLO <span className="t-landing__sep" aria-hidden="true" />
          <strong>House rules</strong> Run it twice · Rabbit hunt · 7-2 bounty · Bomb pots · Bad beat jackpot · High hand
        </p>
        {/* P5 (owner, 2026-12-12): the Privacy notice and Terms from the landing page too. Ghost buttons, as in A7. */}
        <nav className="t-landing__legal" aria-label="Legal">
          <Button variant="ghost" size="s" onClick={() => navigate("/privacy")}>
            Privacy notice
          </Button>
          <Button variant="ghost" size="s" onClick={() => navigate("/terms")}>
            Terms
          </Button>
        </nav>
      </main>
    </div>
  );
}
