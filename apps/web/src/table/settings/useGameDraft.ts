// The game-settings draft shared by the Players and Game tabs (P2, P3): edits stay local until "Update on next hand";
// "Reset" goes back to what the next hand would use. Follows the table while untouched (a co-host may save).
import { withPlayedRules, type TableView } from "@vegas/protocol";
import { useEffect, useState } from "react";
import { draftChanges, draftFrom, draftProblem, type GameDraft } from "../../game/settings";
import type { useTableSocket } from "../useTableSocket";

type Send = ReturnType<typeof useTableSocket>["send"];

export interface GameDraftState {
  readonly draft: GameDraft;
  readonly edit: (patch: Partial<GameDraft>) => void;
  /** Keys that differ from what the next hand would use (the accent dot on each row). */
  readonly changed: ReadonlySet<string>;
  readonly problem: string | null;
  readonly busy: boolean;
  readonly discard: () => void;
  readonly save: () => Promise<void>;
}

/** `initial`: dev harness and visual tests only, edits already made when the window opens (P2: 3 changes). */
export function useGameDraft(view: TableView, send: Send, initial?: Partial<GameDraft> | undefined): GameDraftState {
  const [draft, setDraft] = useState<GameDraft>(() => ({ ...draftFrom(view), ...initial }));
  const [dirty, setDirty] = useState(Boolean(initial));
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!dirty) setDraft(draftFrom(view));
  }, [view.config, view.pendingSettings, dirty]);
  const changes = draftChanges(view, draft);
  return {
    draft,
    // A game that doesn't play a house rule turns it off (2026-12-21): it is saved off with the game, and stays off
    // when another game is picked again.
    edit: (patch) => {
      setDraft((d) => withPlayedRules({ ...d, ...patch }));
      setDirty(true);
    },
    changed: new Set(Object.keys(changes)),
    problem: draftProblem(draft),
    busy,
    discard: () => {
      setDraft(draftFrom(view));
      setDirty(false);
    },
    save: async () => {
      setBusy(true);
      const r = await send({ type: "UPDATE_SETTINGS", settings: changes });
      setBusy(false);
      if (r.type === "ACK") setDirty(false);
    },
  };
}
