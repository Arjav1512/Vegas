// The settings window (docs/design-system/components/drawer.md, screens P2-P4): a drawer on the right on desktop, a
// full sheet on the phone. Tabs Players · Game · Preferences; the game draft's footer ("● N changes · Discard · Update
// on next hand") shows on the tabs that edit it. Players without management rights see the game settings read-only.
import type { TableView } from "@vegas/protocol";
import type { Frame } from "../game/seating";
import type { GameDraft } from "../game/settings";
import { Button } from "../ui/controls";
import { Drawer, Sheet } from "../ui/panels";
import { GameTab } from "./GameTab";
import { SeatsTab } from "./settings/SeatsTab";
import { PreferencesTab } from "./PreferencesTab";
import { useGameDraft } from "./settings/useGameDraft";
import type { useTableSocket } from "./useTableSocket";

type Send = ReturnType<typeof useTableSocket>["send"];
export type SettingsTab = "players" | "game" | "prefs";

export function SettingsWindow({ view, send, tab, onTab, onClose, frame = "desktop", initialEdits }: { view: TableView; send: Send; tab: SettingsTab; onTab: (t: SettingsTab) => void; onClose: () => void; frame?: Frame; initialEdits?: Partial<GameDraft> | undefined }) {
  const manage = view.you.canManage && !view.ended;
  const options = [...(view.you.canManage ? [{ value: "players" as const, label: "Players" }] : []), { value: "game" as const, label: view.you.canManage ? "Game" : "Table rules" }, { value: "prefs" as const, label: "Preferences" }];
  const current: SettingsTab = options.some((t) => t.value === tab) ? tab : "prefs";
  const game = useGameDraft(view, send, initialEdits);
  const count = game.changed.size;
  const footer =
    manage && (current === "game" || current === "players") ? (
      <>
        <span className="t-settings__changes" role="status">
          {count > 0 && <span className="c-row__dot" aria-hidden="true" />}
          {game.problem ?? (count === 0 ? "No changes" : `${count} change${count === 1 ? "" : "s"}`)}
        </span>
        <Button variant={frame === "phone" ? "secondary" : "ghost"} size={frame === "phone" ? "l" : "default"} disabled={count === 0} onClick={game.discard} className="t-settings-window__discard">
          Discard
        </Button>
        <Button variant="primary" size="l" disabled={count === 0 || game.busy || game.problem !== null} onClick={() => void game.save()} className="t-settings-window__save">
          Update on next hand
        </Button>
      </>
    ) : null;
  const props = {
    title: "Game settings",
    sub: current === "prefs" ? "Your preferences" : view.you.canManage ? "Host only" : "Read only",
    onClose,
    tabs: { options, value: current, onChange: (v: string) => onTab(v as SettingsTab) },
    footer,
    className: "t-settings-window",
  };
  const body = current === "players" ? <SeatsTab view={view} send={send} game={game} /> : current === "game" ? <GameTab view={view} send={send} game={game} /> : <PreferencesTab phone={frame === "phone"} />;
  return frame === "phone" ? <Sheet {...props}>{body}</Sheet> : <Drawer {...props}>{body}</Drawer>;
}
