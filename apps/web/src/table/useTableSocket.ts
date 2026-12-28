import { applyDiff } from "@vegas/protocol";
import { seedSent, seedStep } from "../lib/fairnessSeeds";
import type { ChatMessage, ClientMessage, LedgerView, LogLine, QuickPhrase, Reaction, ServerMessage, TableView, FairnessReveal } from "@vegas/protocol";
import { CHAT_KEEP, LOG_KEEP, mergeFeed } from "../game/feed";
import { play } from "../lib/sound";
import { useCallback, useEffect, useRef, useState } from "react";
import { messageFor } from "../lib/copy";
import { clearSeat, randomId, saveInvitePath, saveSeatToken } from "../lib/session";
import { accessToken } from "../account/auth";
import { wsUrl } from "../lib/server";
import { isSilent, PING_EVERY_MS, reconnectDelayMs, WATCHDOG_EVERY_MS } from "./reconnect";

/** D7: raw-DEFLATE frames from the server, unpacked in the browser (Safari 16.4+, Chrome 80+, Firefox 113+). */
const canInflate = typeof DecompressionStream !== "undefined";
async function inflate(buf: ArrayBuffer): Promise<string> {
  const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Response(stream).text();
}

export type SocketStatus = "connecting" | "open" | "reconnecting" | "denied" | "removed" | "tooMany";
type IntentInput = ClientMessage extends infer M ? (M extends { intentId: string } ? Omit<M, "intentId"> : never) : never;
type Reply = Extract<ServerMessage, { type: "ACK" | "REJECT" }>;

/** A reaction on its way over a seat (P12): one of the eight emoji, or a quick phrase. */
export interface LiveReaction {
  readonly id: string;
  readonly seat: number;
  readonly emoji?: Reaction | undefined;
  readonly phrase?: QuickPhrase | undefined;
}

export interface Notice {
  readonly kind: "error" | "info" | "warning";
  readonly text: string;
}

/**
 * Connects to the table, says HELLO with this tab's guest token, keeps the latest server snapshot, and reconnects
 * after 1 s, 2 s, then every 3 s (`reconnect.ts`). The server is the only source of table state.
 * `guestToken`: this tab's seat token, or null for a signed-in account opening its seat by its access token.
 */
export function useTableSocket(tableId: string, guestToken: string | null) {
  const [view, setView] = useState<TableView | null>(null);
  // Snapshot deltas (D6): the view and seq the next SNAPSHOT_DIFF applies to.
  const held = useRef<{ seq: number; view: TableView } | null>(null);
  /** The ledger we currently hold, read synchronously in the message handler (the state closure can be stale). */
  const ledgerRef = useRef<LedgerView | null>(null);
  const [status, setStatus] = useState<SocketStatus>("connecting");
  // E3: errors (rejections, failures) become persistent error toasts; server notices hide after a few seconds.
  const [notice, setNotice] = useState<Notice | null>(null);
  /** Intents whose rejection the sender reports itself (chat shows "Message didn't send" with Retry). */
  const quiet = useRef(new Set<string>());
  const [pending, setPending] = useState(false);
  const [reactions, setReactions] = useState<LiveReaction[]>([]);
  const [ledger, setLedger] = useState<LedgerView | null>(null);
  // Verifiable shuffle: the session's reveal, once this tab asked for it (FAIRNESS_REVEAL).
  const [reveal, setReveal] = useState<FairnessReveal | null>(null);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [log, setLog] = useState<LogLine[]>([]);
  const offsetRef = useRef(0);
  const wsRef = useRef<WebSocket | null>(null);
  const waiters = useRef(new Map<string, (r: Reply) => void>());
  /** Reconnect now instead of waiting for the back-off (the Reconnecting banner's Retry, S8). */
  const retryNow = useRef<() => void>(() => undefined);

  /** The seat token in use; replaced when the server sends a new one (SEAT_TOKEN, after linking an account). */
  const seatRef = useRef(guestToken);
  useEffect(() => {
    let stopped = false;
    let attempt = 0;
    let retry: ReturnType<typeof setTimeout> | undefined;
    /** When this tab last heard from the server (any frame, PONGs included). */
    let lastHeardAt = Date.now();
    const sendRaw = (msg: ClientMessage) => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
    };
    const connect = () => {
      const ws = new WebSocket(wsUrl());
      // D7: the server may deflate messages itself (behind Render's edge) and send them as binary frames.
      ws.binaryType = "arraybuffer";
      // Shuffle phase 2: this browser's seed messages already sent on this connection (a reconnect sends again).
      const seedsSent = new Set<string>();
      const seedStepFor = (table: TableView) => {
        void seedStep(tableId, table, seedsSent).then((m) => {
          if (!m || ws.readyState !== WebSocket.OPEN) return;
          ws.send(JSON.stringify(m));
          if (m.type === "SEED_REVEAL") seedSent(tableId, m.hand, m.seed);
        });
      };
      wsRef.current = ws;
      ws.onopen = () => {
        attempt = 0;
        lastHeardAt = Date.now();
        // A signed-in account also sends its access token: it reopens the account's seat from any device.
        void accessToken().then((token) => {
          if (ws.readyState !== WebSocket.OPEN) return;
          const seat = seatRef.current;
          // Opting in to ledger deltas (ledgerDeltas: true) ships in a SECOND PR, once the server that accepts the field
          // is live — Vercel deploys the web before Render deploys the server, and the old server refuses an unknown
          // HELLO field (owner, 2026-12-28). The receive handler below is already here and harmless until we opt in.
          ws.send(JSON.stringify({ type: "HELLO", tableId, ...(seat ? { guestToken: seat } : {}), ...(token ? { accessToken: token } : {}), ...(canInflate ? { compress: true } : {}) } satisfies ClientMessage));
          sendRaw({ type: "PING", t: Date.now() });
        });
      };
      // Messages are handled strictly in arrival order, though a compressed one is unpacked asynchronously.
      let inbox: Promise<void> = Promise.resolve();
      ws.onmessage = (e: MessageEvent<string | ArrayBuffer>) => {
        lastHeardAt = Date.now();
        const data = e.data;
        inbox = inbox.then(async () => {
          const text = typeof data === "string" ? data : await inflate(data);
          if (wsRef.current === ws) handle(JSON.parse(text) as ServerMessage);
        }).catch(() => undefined);
      };
      const handle = (msg: ServerMessage) => {
        switch (msg.type) {
          case "WELCOME":
            setStatus("open");
            break;
          case "INVITE":
            // A new invite link (NEW_INVITE): older links stopped working (SEC-05).
            if (msg.tableId === tableId) saveInvitePath(tableId, `/join/${msg.inviteToken}`);
            break;
          case "SEAT_TOKEN":
            // Linking an account revoked the guest token; this tab keeps its seat with the new one (RQ-7).
            if (msg.tableId === tableId) {
              seatRef.current = msg.guestToken;
              saveSeatToken(tableId, msg.guestToken);
            }
            break;
          case "SNAPSHOT_DIFF": {
            const base = held.current;
            // Out of step (a missed message, or a new connection): ask for the whole table.
            if (!base || base.seq !== msg.base) {
              held.current = null;
              ws.send(JSON.stringify({ type: "RESYNC" } satisfies ClientMessage));
              break;
            }
            const table = applyDiff(base.view, msg.ops);
            held.current = { seq: msg.seq, view: table };
            setView(table);
            seedStepFor(table);
            if (table.ended) clearSeat(tableId);
            break;
          }
          case "SNAPSHOT":
            held.current = { seq: msg.seq, view: msg.table };
            setView(msg.table);
            seedStepFor(msg.table);
            // The session is over: this browser forgets its seat there (owner, 2026-12-09). This tab keeps showing
            // the results.
            if (msg.table.ended) clearSeat(tableId);
            break;
          case "PONG": {
            const now = Date.now();
            offsetRef.current = msg.serverNow - (msg.t + now) / 2;
            break;
          }
          case "ACK":
          case "REJECT": {
            if (msg.type === "REJECT" && !quiet.current.delete(msg.intentId)) setNotice({ kind: "error", text: messageFor(msg.code, msg.message) });
            quiet.current.delete(msg.intentId);
            waiters.current.get(msg.intentId)?.(msg);
            waiters.current.delete(msg.intentId);
            break;
          }
          case "REACTION": {
            const r: LiveReaction = { id: `${msg.id}-${Date.now()}`, seat: msg.seat, ...("phrase" in msg ? { phrase: msg.phrase } : { emoji: msg.emoji }) };
            setReactions((list) => [...list.slice(-12), r]);
            play("reaction");
            setTimeout(() => setReactions((list) => list.filter((x) => x.id !== r.id)), 2600);
            break;
          }
          case "NOTICE":
            setNotice({ kind: msg.tone === "warn" ? "warning" : "info", text: msg.text });
            break;
          case "FAIRNESS_REVEAL":
            setReveal(msg.reveal);
            break;
          case "LEDGER":
            ledgerRef.current = msg.ledger;
            setLedger(msg.ledger);
            break;
          case "LEDGER_DELTA": {
            // Only the timeline entries added since we last heard; append them, take every other field whole. If we are
            // out of step (a delta we can't attach), don't keep the old ledger — drop it and ask for the whole thing.
            const prev = ledgerRef.current;
            if (!prev || prev.timeline.length !== msg.from) {
              ledgerRef.current = null;
              setLedger(null);
              ws.send(JSON.stringify({ type: "RESYNC" } satisfies ClientMessage));
              break;
            }
            const merged = { ...msg.ledger, timeline: [...prev.timeline, ...msg.ledger.timeline] };
            ledgerRef.current = merged;
            setLedger(merged);
            break;
          }
          case "CHAT":
            setChat((list) => mergeFeed(list, msg.messages, msg.replace, CHAT_KEEP));
            break;
          case "LOG":
            setLog((list) => mergeFeed(list, msg.lines, msg.replace, LOG_KEEP));
            break;
          case "ERROR":
            if (msg.code === "UNAUTHENTICATED") {
              stopped = true;
              setStatus("denied");
            } else if (msg.code === "TOO_MANY_CONNECTIONS") {
              // Open in too many tabs (SEC-02): this one stops reconnecting and says why.
              stopped = true;
              setStatus("tooMany");
            } else if (msg.code === "REMOVED") {
              stopped = true;
              setStatus("removed");
            } else setNotice({ kind: "error", text: messageFor(msg.code, msg.message) });
            break;
        }
      };
      ws.onclose = () => {
        for (const resolve of waiters.current.values()) resolve({ type: "REJECT", intentId: "", code: "INTERNAL", message: "Connection lost." });
        waiters.current.clear();
        setPending(false);
        if (stopped) return;
        setStatus("reconnecting");
        retry = setTimeout(connect, reconnectDelayMs(attempt++));
      };
    };
    retryNow.current = () => {
      if (stopped || wsRef.current?.readyState === WebSocket.OPEN || wsRef.current?.readyState === WebSocket.CONNECTING) return;
      clearTimeout(retry);
      connect();
    };
    connect();
    // The PING also keeps a free Render server awake: it counts WebSocket messages as traffic.
    const ping = setInterval(() => sendRaw({ type: "PING", t: Date.now() }), PING_EVERY_MS);
    // A connection that went quiet without closing (QA-04): replace it instead of waiting for the browser to notice.
    const watchdog = setInterval(() => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN && isSilent(lastHeardAt, Date.now())) ws.close();
    }, WATCHDOG_EVERY_MS);
    // A phone waking up or a network coming back: reconnect now instead of waiting out the back-off.
    const wake = () => {
      if (document.visibilityState === "visible") retryNow.current();
    };
    window.addEventListener("online", wake);
    document.addEventListener("visibilitychange", wake);
    return () => {
      stopped = true;
      clearTimeout(retry);
      clearInterval(ping);
      clearInterval(watchdog);
      window.removeEventListener("online", wake);
      document.removeEventListener("visibilitychange", wake);
      wsRef.current?.close();
    };
  }, [tableId, guestToken]);

  const send = useCallback((msg: IntentInput, opts?: { quiet?: boolean }): Promise<Reply> => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      if (!opts?.quiet) setNotice({ kind: "error", text: "Reconnecting… try again in a moment." });
      return Promise.resolve({ type: "REJECT", intentId: "", code: "INTERNAL", message: "Not connected." });
    }
    const intentId = randomId();
    if (opts?.quiet) quiet.current.add(intentId);
    setPending(true);
    return new Promise<Reply>((resolve) => {
      waiters.current.set(intentId, (r) => {
        setPending(false);
        resolve(r);
      });
      ws.send(JSON.stringify({ ...msg, intentId }));
    });
  }, []);

  const react = useCallback((r: { emoji: Reaction } | { phrase: QuickPhrase }) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "REACT", ...r } as ClientMessage));
  }, []);

  /** Server time now, corrected by the measured clock offset (UI-003). */
  const serverNow = useCallback(() => Date.now() + offsetRef.current, []);

  return { view, status, notice, clearNotice: () => setNotice(null), send, pending, serverNow, reactions, react, ledger, reveal, chat, log, retry: () => retryNow.current() };
}
