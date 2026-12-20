// Players management (docs/design-system/screens/P5Players.md): requests with Deny / Approve, everyone at the table
// with tags and stacks, and a row menu: Edit stack, Make / remove co-host, Mark away (NEW), Mute in chat, Remove from
// table. Desktop drawer; phone sheet. The server checks every action; the menu only offers what would work.
import type { ParticipantView, TableView } from "@vegas/protocol";
import { useEffect, useRef, useState } from "react";
import type { Frame } from "../../game/seating";
import { actionsFor, displayName, rosterOrder } from "../../game/players";
import { Button, IconButton, Row, SectionHeader, Switch, Tag } from "../../ui/controls";
import { Dialog, Drawer, Menu, Sheet, type MenuItem } from "../../ui/panels";
import { Avatar } from "../../ui/table";
import type { useTableSocket } from "../useTableSocket";
import { StackEditor } from "./EditStack";

type Send = ReturnType<typeof useTableSocket>["send"];

export function PlayersPanel({ view, send, frame, onClose, initialMenu }: { view: TableView; send: Send; frame: Frame; onClose: () => void; initialMenu?: string | undefined }) {
  const [menu, setMenu] = useState<string | null>(initialMenu ?? null);
  const [editing, setEditing] = useState<ParticipantView | null>(null);
  const [removing, setRemoving] = useState<ParticipantView | null>(null);
  const [handing, setHanding] = useState<ParticipantView | null>(null);
  // SEC-05 (owner, 2026-12-09): removing also replaces the invite link by default, so a guest can't walk back in.
  const [newLink, setNewLink] = useState(true);
  const seated = rosterOrder(view);
  const unseated = view.players.filter((p) => p.seat === null && p.alias !== view.you.alias && p.nickname);
  const waiting = view.requests.length + view.chipRequests.length;
  const sub = `${seated.length} seated${waiting ? ` · ${waiting} request${waiting === 1 ? "" : "s"}` : ""}`;
  const phone = frame === "phone";
  const body = (
    <div className="t-roster">
      {waiting > 0 && (
        <>
          <SectionHeader>Requests</SectionHeader>
          {view.requests.map((r) => (
            <RequestRow
              key={r.alias}
              name={r.nickname}
              title={`${r.nickname} · seat ${r.seat}`}
              line={
                <>
                  Buy-in <span className="num">{r.stack}</span> · guest
                </>
              }
              onDeny={() => send({ type: "ANSWER_SEAT_REQUEST", alias: r.alias, accept: false })}
              onApprove={() => send({ type: "ANSWER_SEAT_REQUEST", alias: r.alias, accept: true })}
            />
          ))}
          {view.chipRequests.map((r) => (
            <RequestRow
              key={`chips-${r.alias}`}
              name={r.nickname}
              title={`${r.nickname} · add chips`}
              line={
                <>
                  Add <span className="num">{r.amount}</span> · seat {r.seat}
                </>
              }
              onDeny={() => send({ type: "ANSWER_CHIPS_REQUEST", alias: r.alias, accept: false })}
              onApprove={() => send({ type: "ANSWER_CHIPS_REQUEST", alias: r.alias, accept: true })}
            />
          ))}
        </>
      )}
      <SectionHeader>At the table · {seated.length}</SectionHeader>
      <ul className="t-roster__list" aria-label="Players">
        {seated.map((p) => {
          const can = actionsFor(view, p);
          const you = p.alias === view.you.alias;
          const items: MenuItem[] = [
            ...(can.editStack ? [{ id: "stack", label: "Edit stack", icon: "edit" as const, onSelect: () => setEditing(p) }] : []),
            ...(can.cohost ? [{ id: "cohost", label: p.isCohost ? "Remove co-host" : "Make co-host", icon: "crown" as const, onSelect: () => void send({ type: "SET_COHOST", alias: p.alias, on: !p.isCohost }) }] : []),
            // SPEC-GAP: "Make host" isn't drawn; a row-menu item like "Make co-host" (QA-06).
            ...(can.makeHost ? [{ id: "host", label: "Make host", icon: "crown" as const, onSelect: () => setHanding(p) }] : []),
            ...(can.markAway ? [{ id: "away", label: "Mark away", icon: "clock" as const, onSelect: () => void send({ type: "MARK_AWAY", alias: p.alias }) }] : []),
            ...(can.mute ? [{ id: "mute", label: p.muted ? "Unmute in chat" : "Mute in chat", icon: "mute" as const, onSelect: () => void send({ type: "MUTE", alias: p.alias, on: !p.muted }) }] : []),
            ...(can.remove ? [{ id: "remove", label: "Remove from table", icon: "trash" as const, danger: true, divider: true, onSelect: () => setRemoving(p) }] : []),
          ];
          return (
            <li key={p.alias} className="t-roster__row">
              <Avatar name={p.nickname} size={36} variant={you ? "you" : "plain"} player={p.seat} />
              <span className="t-roster__name">
                {you ? "You" : displayName(p)}
                {p.isHost && <Tag variant="accent">Host</Tag>}
                {p.isCohost && <Tag variant="accent">Co-host</Tag>}
                {p.status === "AWAY" && <Tag variant="warning">Away</Tag>}
                {/* SPEC-GAP: no "disconnected" tag; the warning tag unchanged (QA-03). */}
                {!you && !p.connected && <Tag variant="warning">Disconnected</Tag>}
                {p.muted && <Tag>Muted</Tag>}
              </span>
              <span className="t-roster__stack num">{p.stack}</span>
              <span className="t-roster__more">
                {items.length > 0 && (
                  <RowMenu label={`Actions for ${displayName(p)}`} open={menu === p.alias} onOpen={(o) => setMenu(o ? p.alias : null)} items={items} />
                )}
              </span>
            </li>
          );
        })}
      </ul>
      {/* SPEC-GAP: people here without a seat are not drawn; listed so the host can still mute or remove them. */}
      {unseated.length > 0 && (
        <>
          <SectionHeader>Not seated · {unseated.length}</SectionHeader>
          <ul className="t-roster__list" aria-label="Not seated">
            {unseated.map((p) => {
              const can = actionsFor(view, p);
              const items: MenuItem[] = [
                ...(can.makeHost ? [{ id: "host", label: "Make host", icon: "crown" as const, onSelect: () => setHanding(p) }] : []),
                ...(can.mute ? [{ id: "mute", label: p.muted ? "Unmute in chat" : "Mute in chat", icon: "mute" as const, onSelect: () => void send({ type: "MUTE", alias: p.alias, on: !p.muted }) }] : []),
                ...(can.remove ? [{ id: "remove", label: "Remove from table", icon: "trash" as const, danger: true, divider: true, onSelect: () => setRemoving(p) }] : []),
              ];
              return (
                <li key={p.alias} className="t-roster__row">
                  <Avatar name={p.nickname} size={36} />
                  <span className="t-roster__name">
                    {displayName(p)}
                    {p.status === "REQUESTED" ? <Tag>Asked for a seat</Tag> : <Tag>Watching</Tag>}
                    {p.muted && <Tag>Muted</Tag>}
                  </span>
                  <span className="t-roster__more">{items.length > 0 && <RowMenu label={`Actions for ${displayName(p)}`} open={menu === p.alias} onOpen={(o) => setMenu(o ? p.alias : null)} items={items} />}</span>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
  return (
    <>
      {phone ? (
        <Sheet title="Players" sub={sub} onClose={onClose}>
          {body}
        </Sheet>
      ) : (
        <Drawer title="Players" sub={sub} onClose={onClose}>
          {body}
        </Drawer>
      )}
      {editing && <StackEditor view={view} player={editing} send={send} frame={frame} onClose={() => setEditing(null)} />}
      {handing && (
        // SPEC-GAP: the confirmation uses the alert dialog of "Remove", unchanged, with a primary action (QA-06).
        <Dialog
          title={`Make ${displayName(handing)} the host?`}
          variant="alert"
          width={400}
          onClose={() => setHanding(null)}
          footer={
            <>
              <Button onClick={() => setHanding(null)}>Cancel</Button>
              <Button
                variant="primary"
                onClick={() => {
                  void send({ type: "TRANSFER_HOST", alias: handing.alias });
                  setHanding(null);
                }}
              >
                Make host
              </Button>
            </>
          }
        >
          <p className="t-dialog__text">{displayName(handing)} gets every host control. You stay at the table as a player, and they can hand it back.</p>
        </Dialog>
      )}
      {removing && (
        <Dialog
          title={`Remove ${displayName(removing)}?`}
          variant="alert"
          width={400}
          onClose={() => setRemoving(null)}
          footer={
            <>
              <Button onClick={() => setRemoving(null)}>Cancel</Button>
              <Button
                variant="danger"
                onClick={() => {
                  void send({ type: "REMOVE_PLAYER", alias: removing.alias }).then((r) => {
                    if (r.type === "ACK" && newLink) void send({ type: "NEW_INVITE" });
                  });
                  setRemoving(null);
                  setNewLink(true);
                }}
              >
                Remove
              </Button>
            </>
          }
        >
          <p className="t-dialog__text">{removing.seat !== null ? "They are cashed out when the current hand ends and" : "They"} can't come back to this table.</p>
          {/* SPEC-GAP: the alert dialog has no option row; the settings Row with a Switch, unchanged (SEC-05). */}
          <Row label="Also replace the invite link" sub="The old link stops working. Share the new one from the menu." control={<Switch label="Also replace the invite link" checked={newLink} onChange={setNewLink} />} />
        </Dialog>
      )}
    </>
  );
}

function RequestRow({ name, title, line, onDeny, onApprove }: { name: string; title: string; line: React.ReactNode; onDeny: () => unknown; onApprove: () => unknown }) {
  const [busy, setBusy] = useState(false);
  const run = (fn: () => unknown) => async () => {
    setBusy(true);
    await fn();
    setBusy(false);
  };
  return (
    <div className="t-request" role="group" aria-label={title}>
      <Avatar name={name} size={36} variant="you" />
      <span className="t-request__text">
        <span className="t-request__title">{title}</span>
        <span className="t-request__line">{line}</span>
      </span>
      <Button size="s" disabled={busy} onClick={run(onDeny)}>
        Deny
      </Button>
      <Button size="s" variant="primary" disabled={busy} onClick={run(onApprove)}>
        Approve
      </Button>
    </div>
  );
}

/** The "…" button and its menu, closed by Escape or a click elsewhere. */
function RowMenu({ label, open, onOpen, items }: { label: string; open: boolean; onOpen: (o: boolean) => void; items: MenuItem[] }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && onOpen(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open]);
  return (
    <span ref={ref} className="t-rowmenu">
      <IconButton icon="more" label={label} selected={open} onClick={() => onOpen(!open)} />
      {open && (
        <Menu
          label={label}
          row
          className="t-rowmenu__menu"
          items={items.map((i) => ({ ...i, onSelect: () => (onOpen(false), i.onSelect?.()) }))}
        />
      )}
    </span>
  );
}
