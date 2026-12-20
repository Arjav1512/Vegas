// Game settings · Players tab (docs/design-system/screens/P3SettingsPlayers.md): seats, timeouts, co-hosts, chat and
// log. Table settings (auto-approve, add chips, approvals, chat, live log) apply at once; the minimum buy-in is part of
// the game draft and saves with "Update on next hand".
import { LIMITS } from "@vegas/protocol";
import type { SettingsPatch, TableView } from "@vegas/protocol";
import { useState } from "react";
import { Button, Row, SectionHeader, Segmented, Switch } from "../../ui/controls";
import { Icon } from "../../ui/Icon";
import { Avatar } from "../../ui/table";
import type { useTableSocket } from "../useTableSocket";
import { NumberField } from "./NumberField";
import type { GameDraftState } from "./useGameDraft";

type Send = ReturnType<typeof useTableSocket>["send"];

export function SeatsTab({ view, send, game }: { view: TableView; send: Send; game: GameDraftState }) {
  const ro = !view.you.canManage || view.ended;
  const c = view.config;
  const setNow = (patch: SettingsPatch) => void send({ type: "UPDATE_SETTINGS", settings: patch });
  const cohosts = view.players.filter((p) => p.isCohost);
  const candidates = view.players.filter((p) => !p.isHost && !p.isCohost && p.nickname);
  const [picking, setPicking] = useState(false);
  const host = view.you.isHost && !view.ended;
  return (
    <div className="t-settings">
      <SectionHeader>Seats</SectionHeader>
      <Row
        label="Auto-approve seat requests"
        sub={c.autoApprove ? "On: everyone who asks is seated" : "Off: you approve each request"}
        control={<Switch label="Auto-approve seat requests" checked={c.autoApprove} disabled={ro} onChange={(v) => setNow({ autoApprove: v })} />}
      />
      <Row
        label="Minimum buy-in"
        sub="No maximum"
        changed={game.changed.has("minBuyIn")}
        control={<NumberField label="Minimum buy-in" value={game.draft.minBuyIn} min={1} max={LIMITS.buyIn.max} width={88} disabled={ro} onChange={(v) => game.edit({ minBuyIn: v })} />}
      />
      {/* SPEC-GAP: the design edits the table size; it is fixed when the table is created, so it is shown read-only. */}
      <Row label="Table size" sub="Set when the table was created" control={<NumberField label="Table size" value={c.maxSeats} min={2} max={9} suffix="seats" width={96} disabled onChange={() => undefined} />} />
      <Row label="Allow add chips" sub="Added between hands" control={<Switch label="Allow add chips" checked={c.allowRebuys} disabled={ro} onChange={(v) => setNow({ allowRebuys: v })} />} />
      <Row
        label="Approve added chips"
        sub="You or a co-host approves"
        control={<Switch label="Approve added chips" checked={c.approveAddedChips} disabled={ro || !c.allowRebuys} onChange={(v) => setNow({ approveAddedChips: v })} />}
      />

      <SectionHeader>Timeouts</SectionHeader>
      <Row label="Sit out after timeouts" sub="Fixed rule. You can also mark anyone away." locked="2 in a row" />

      <SectionHeader>Co-hosts</SectionHeader>
      {cohosts.map((p) => (
        <div key={p.alias} className="t-cohost">
          <Avatar name={p.nickname} size={36} player={p.seat} />
          <span className="t-cohost__name">{p.nickname}</span>
          {host && (
            <Button variant="ghost" size="s" onClick={() => void send({ type: "SET_COHOST", alias: p.alias, on: false })}>
              Remove
            </Button>
          )}
        </div>
      ))}
      {cohosts.length === 0 && <p className="t-settings__note">No co-hosts. They can approve seats, manage players and change settings.</p>}
      {host &&
        (picking ? (
          // SPEC-GAP: choosing who becomes a co-host is not drawn: the players who could be one, as a list.
          <div className="t-cohost__pick" role="group" aria-label="Choose a co-host">
            {candidates.length === 0 && <p className="t-settings__note">Everyone here is already a host or co-host.</p>}
            {candidates.map((p) => (
              <button
                key={p.alias}
                type="button"
                className="t-cohost t-cohost--pick"
                onClick={() => {
                  void send({ type: "SET_COHOST", alias: p.alias, on: true });
                  setPicking(false);
                }}
              >
                <Avatar name={p.nickname} size={36} player={p.seat} />
                <span className="t-cohost__name">{p.nickname}</span>
                <span className="t-cohost__action">Make co-host</span>
              </button>
            ))}
          </div>
        ) : (
          <button type="button" className="t-cohost__add" onClick={() => setPicking(true)}>
            <Icon name="plus" size={18} /> Add co-host
          </button>
        ))}

      <SectionHeader>Chat and log</SectionHeader>
      {/* SPEC-GAP: the design's "Everyone / Seated", plus "Hosts only" (RQ-60). Spectators chat only under "Everyone"
          (owner, 2026-12-09; SEC-06); chat itself has its own switch. */}
      <Row
        label="Who can chat"
        control={
          <Segmented
            label="Who can chat"
            size="compact"
            inline
            disabled={ro || !c.chatEnabled}
            value={!c.guestChat ? "hosts" : c.spectatorChat ? "all" : "seated"}
            options={[
              { value: "all", label: "Everyone" },
              { value: "seated", label: "Seated" },
              { value: "hosts", label: "Hosts only" },
            ]}
            onChange={(v) => setNow({ guestChat: v !== "hosts", spectatorChat: v === "all" })}
          />
        }
      />
      <Row label="Chat" control={<Switch label="Chat" checked={c.chatEnabled} disabled={ro} onChange={(v) => setNow({ chatEnabled: v })} />} />
      <Row
        label="Live hand log"
        sub="Off by default. When on, everyone can read each action as it happens."
        control={<Switch label="Live hand log" checked={c.liveLog} disabled={ro} onChange={(v) => setNow({ liveLog: v })} />}
      />
      {/* SPEC-GAP: not drawn in P3: each player may see the name of their own made hand (never anyone else's). */}
      <Row
        label="Own hand strength"
        sub="Each player sees the name of their own hand"
        control={<Switch label="Own hand strength" checked={c.showHandStrength} disabled={ro} onChange={(v) => setNow({ showHandStrength: v })} />}
      />
    </div>
  );
}
