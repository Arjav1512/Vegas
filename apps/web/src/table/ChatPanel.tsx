import type { ChatMessage, TableView } from "@vegas/protocol";
import { useEffect, useRef, useState } from "react";
import { LIMITS } from "@vegas/protocol";
import { Sheet } from "./Sheet";
import type { useTableSocket } from "./useTableSocket";

type Send = ReturnType<typeof useTableSocket>["send"];

const time = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

function whyNot(view: TableView): string {
  if (view.ended) return "The session has ended.";
  if (!view.config.chatEnabled) return "The host turned chat off.";
  if (view.you.muted) return "The host muted you.";
  if (!view.config.guestChat && !view.you.canManage) return "Only the host and co-hosts can write.";
  if (!view.you.nickname) return "Ask for a seat to pick a nickname, then you can chat.";
  return "";
}

/** Table chat (CHAT-001…005) with system notices about the table. Plain text; links are not clickable. */
export function ChatPanel({ view, messages, send, onClose }: { view: TableView; messages: readonly ChatMessage[]; send: Send; onClose: () => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [messages.length]);
  const submit = async () => {
    const t = text.trim();
    if (!t || busy) return;
    setBusy(true);
    const r = await send({ type: "CHAT", text: t });
    setBusy(false);
    if (r.type === "ACK") setText("");
  };
  const reason = whyNot(view);
  return (
    <Sheet
      title="Chat"
      onClose={onClose}
      footer={
        view.you.canChat ? (
          <form
            className="chat-form"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <input aria-label="Message" value={text} maxLength={LIMITS.chat.max} placeholder="Say something nice" onChange={(e) => setText(e.target.value)} autoFocus />
            <button className="btn btn-primary" type="submit" disabled={busy || text.trim() === ""}>
              Send
            </button>
          </form>
        ) : (
          <span className="hint">{reason}</span>
        )
      }
    >
      {messages.length === 0 ? (
        <p className="hint">No messages yet. Chat is not saved: it is deleted when the session ends.</p>
      ) : (
        <ol className="chat-list" aria-label="Messages">
          {messages.map((m) => (
            <li key={m.id} className={m.system ? "chat-system" : m.alias === view.you.alias ? "chat-mine" : ""}>
              {!m.system && <strong>{m.nickname}</strong>}
              <span className="chat-text">{m.text}</span>
              <span className="hint chat-time">{time(m.at)}</span>
            </li>
          ))}
        </ol>
      )}
      <div ref={end} />
    </Sheet>
  );
}
