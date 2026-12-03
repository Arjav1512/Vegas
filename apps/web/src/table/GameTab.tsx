import type { SettingsPatch, TableView } from "@vegas/protocol";
import { Toggle } from "./Controls";
import type { useTableSocket } from "./useTableSocket";

type Send = ReturnType<typeof useTableSocket>["send"];

/** Table settings. Management settings apply at once; read-only for players who don't manage the table. */
export function GameTab({ view, send }: { view: TableView; send: Send }) {
  const c = view.config;
  const ro = !view.you.canManage || view.ended;
  const set = (patch: SettingsPatch) => void send({ type: "UPDATE_SETTINGS", settings: patch });
  return (
    <div className="settings game-tab">
      <h3>Table</h3>
      <p className="hint">These apply at once.</p>
      <Toggle label="Auto-approve seat requests" value={c.autoApprove} disabled={ro} onChange={(v) => set({ autoApprove: v })} hint="Seat everyone who asks, without a popup." />
      <Toggle label="Show players their own hand strength" value={c.showHandStrength} disabled={ro} onChange={(v) => set({ showHandStrength: v })} hint="Each player sees the name of their own made hand only." />
      <Toggle label="Chat" value={c.chatEnabled} disabled={ro} onChange={(v) => set({ chatEnabled: v })} />
      <Toggle label="Guests can chat" value={c.guestChat} disabled={ro || !c.chatEnabled} onChange={(v) => set({ guestChat: v })} hint="Off: only the host and co-hosts can write." />
      <Toggle label="Live log" value={c.liveLog} disabled={ro} onChange={(v) => set({ liveLog: v })} hint="A readable list of public actions for everyone, with a banner while it is on. Never hole cards." />
    </div>
  );
}
