import { REACTIONS, REACTION_COOLDOWN_MS, type Reaction } from "@vegas/protocol";
import { useEffect, useState } from "react";

/** Emoji tray: sits at the edge of the table, never over the action bar (design.md §4.13). */
export function ReactionTray({ onReact, disabled }: { onReact: (e: Reaction) => void; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const [cooling, setCooling] = useState(false);
  useEffect(() => {
    if (!cooling) return;
    const id = setTimeout(() => setCooling(false), REACTION_COOLDOWN_MS);
    return () => clearTimeout(id);
  }, [cooling]);
  if (disabled) return null;
  return (
    <div className="reaction-tray">
      {open && (
        <div className="reaction-picker" role="menu" aria-label="Reactions">
          {REACTIONS.map((e) => (
            <button
              key={e}
              role="menuitem"
              className="reaction-btn"
              disabled={cooling}
              aria-label={`React ${e}`}
              onClick={() => {
                onReact(e);
                setCooling(true);
                setOpen(false);
              }}
            >
              {e}
            </button>
          ))}
        </div>
      )}
      <button className={`btn btn-react${cooling ? " cooling" : ""}`} aria-expanded={open} aria-label="Reactions" onClick={() => setOpen(!open)}>
        😊
      </button>
    </div>
  );
}
