// Table chat (docs/design-system/screens/P11Chat.md, P11bChatCollapsed.md, P11cChatDocked.md, P11dChatWatching.md):
// desktop float panel (collapses to the rail while the acting seat is under it, NEW), docked at >= 1656 px (NEW),
// phone sheet from y 120. Watchers read but cannot write ("Take a seat to chat"). Plain text; links are not clickable.
import type { ChatMessage, TableView } from "@vegas/protocol";
import { useEffect, useRef, useState } from "react";
import type { Frame } from "../game/seating";
import { ChatBubble, ChatReadOnly, Composer, EmptyState, SystemLine } from "../ui/content";
import { FloatPanel, PanelRail, Sheet } from "../ui/panels";
import { usePushToast } from "./toasts";
import { useFloatCollapse } from "./useFloatCollapse";
import type { useTableSocket } from "./useTableSocket";

type Send = ReturnType<typeof useTableSocket>["send"];

const hhmm = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });

/** Why you cannot write right now, or "" when you can. */
export function whyNot(view: TableView): string {
  if (view.ended) return "The session has ended.";
  if (!view.config.chatEnabled) return "The host turned chat off.";
  if (view.you.muted) return "The host muted you.";
  if (!view.config.guestChat && !view.you.canManage) return "Only the host and co-hosts can write.";
  if (view.you.seat === null && !view.you.canManage && !view.config.spectatorChat) return "Take a seat to chat";
  if (!view.you.nickname) return "Take a seat to chat";
  return "";
}

export function ChatPanel({ view, messages, send, frame, docked, unread, onClose, onTakeSeat, onSeen }: { view: TableView; messages: readonly ChatMessage[]; send: Send; frame: Frame; docked: boolean; unread: number; onClose: () => void; onTakeSeat: () => void; onSeen?: ((id: string | null) => void) | undefined }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const toast = usePushToast();
  const end = useRef<HTMLLIElement>(null);
  const { collapsed, expand } = useFloatCollapse(view, frame, docked);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
    // Messages shown in the open panel are read; while collapsed they count on the rail's badge.
    if (!collapsed) onSeen?.(messages.at(-1)?.id ?? null);
  }, [messages.length, collapsed]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  if (collapsed) return <PanelRail icon="chat" label="Chat" unread={unread || undefined} onExpand={expand} style={{ position: "fixed", right: 12, top: 72 }} />;
  // E3: a message that fails says so in an error toast with Retry; the text stays in the composer meanwhile.
  const post = async (t: string): Promise<void> => {
    setBusy(true);
    const r = await send({ type: "CHAT", text: t }, { quiet: true });
    setBusy(false);
    if (r.type === "ACK") setText((cur) => (cur.trim() === t ? "" : cur));
    else toast({ kind: "error", text: "Message didn't send", action: { label: "Retry", onClick: () => void post(t) } });
  };
  const submit = async () => {
    const t = text.trim();
    if (!t || busy) return;
    await post(t);
  };
  const reason = whyNot(view);
  const seated = view.seats.filter((s) => s.player).length;
  const list = (
    <ol className="t-chat" aria-label="Messages">
      {messages.length === 0 && (
        <li>
          <EmptyState icon="chat" title="No messages yet" body="Chat is not saved: it is deleted when the session ends." />
        </li>
      )}
      {messages.map((m) => (m.system ? <SystemLine key={m.id}>{m.text}</SystemLine> : <ChatBubble key={m.id} player={view.seats.find((s) => s.player?.alias === m.alias)?.seat} name={m.nickname} text={m.text} time={hhmm(m.at)} mine={m.alias === view.you.alias} />))}
      <li ref={end} aria-hidden="true" />
    </ol>
  );
  // P11d: watchers read only; SPEC-GAP: other reasons (muted, chat off) are not drawn: the reason, in the same place.
  const footer = view.you.canChat ? (
    // SPEC-GAP: the composer's emoji button has no picker in the design; it is left out.
    <Composer value={text} onChange={setText} onSend={() => void submit()} placeholder="Message the table" emoji={false} />
  ) : reason === "Take a seat to chat" ? (
    <ChatReadOnly onTakeSeat={onTakeSeat} />
  ) : (
    <p className="t-chat__why">{reason}</p>
  );
  const watching = view.you.seat === null && !view.you.canChat;
  const sub = watching ? "You're watching · read only" : `Everyone at the table · ${seated}`;
  if (frame === "phone") {
    return (
      <Sheet title="Chat" sub={sub} onClose={onClose} top={120} footer={footer} className="t-chat-sheet">
        {list}
      </Sheet>
    );
  }
  return (
    <FloatPanel title="Chat" sub={sub} mode={docked ? "docked" : "float"} onClose={onClose} footer={footer} className="t-chat-panel">
      {list}
    </FloatPanel>
  );
}
