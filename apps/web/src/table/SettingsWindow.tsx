import type { TableView } from "@vegas/protocol";
import { GameTab } from "./GameTab";
import { PlayersTab } from "./PlayersTab";
import { PreferencesTab } from "./PreferencesTab";
import { Sheet } from "./Sheet";
import type { useTableSocket } from "./useTableSocket";

type Send = ReturnType<typeof useTableSocket>["send"];
export type SettingsTab = "players" | "game" | "prefs";

/**
 * The settings window: Players and Game for the host and co-hosts, Preferences for everyone. Players without
 * management rights see the game settings read-only, so everyone knows the table's rules.
 */
export function SettingsWindow({ view, send, tab, onTab, onClose }: { view: TableView; send: Send; tab: SettingsTab; onTab: (t: SettingsTab) => void; onClose: () => void }) {
  const tabs: { id: SettingsTab; label: string }[] = [...(view.you.canManage ? [{ id: "players" as const, label: "Players" }] : []), { id: "game", label: view.you.canManage ? "Game" : "Table rules" }, { id: "prefs", label: "Preferences" }];
  const current = tabs.some((t) => t.id === tab) ? tab : "prefs";
  return (
    <Sheet title="Settings" onClose={onClose} tabs={tabs} tab={current} onTab={onTab} wide>
      {current === "players" ? <PlayersTab view={view} send={send} /> : current === "game" ? <GameTab view={view} send={send} /> : <PreferencesTab />}
    </Sheet>
  );
}
