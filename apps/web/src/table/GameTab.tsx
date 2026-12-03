import type { BadBeatQualifierKind, SettingsPatch, TableView, VariantKind } from "@vegas/protocol";
import { useEffect, useState } from "react";
import { BOUNTY_VARIANTS, draftChanges, draftFrom, draftProblem, loadPresets, savePresets, VARIANT_NAMES, withPreset, type GameDraft, type Preset } from "../game/settings";
import { Segmented, Stepper, Toggle } from "./Controls";
import type { useTableSocket } from "./useTableSocket";

type Send = ReturnType<typeof useTableSocket>["send"];

/**
 * Game settings (host and co-hosts): a draft saved with "Update on next hand", presets in this browser, and the
 * table settings that apply at once. Read-only for everyone else, so all players know the table's rules.
 */
export function GameTab({ view, send }: { view: TableView; send: Send }) {
  const ro = !view.you.canManage || view.ended;
  const [draft, setDraft] = useState<GameDraft>(() => draftFrom(view));
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  // Follow the table while the draft is untouched (another co-host may change settings).
  useEffect(() => {
    if (!dirty) setDraft(draftFrom(view));
  }, [view.config, view.pendingSettings, dirty]);
  const edit = (patch: Partial<GameDraft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setDirty(true);
  };
  const changes = draftChanges(view, draft);
  const changed = Object.keys(changes).length > 0;
  const problem = draftProblem(draft);
  const save = async () => {
    setBusy(true);
    const r = await send({ type: "UPDATE_SETTINGS", settings: changes });
    setBusy(false);
    if (r.type === "ACK") setDirty(false);
  };
  const setNow = (patch: SettingsPatch) => void send({ type: "UPDATE_SETTINGS", settings: patch });
  const c = view.config;
  const d = draft;
  const handRunning = view.status === "RUNNING";
  const bountyOk = BOUNTY_VARIANTS.includes(d.variant);
  return (
    <div className="settings game-tab">
      {!ro && <Presets draft={draft} onLoad={(s) => edit(s)} />}
      {view.pendingSettings && <p className="pill pending-pill">Saved changes apply from the next hand.</p>}

      <h3>Game</h3>
      <Segmented label="Game" value={d.variant} disabled={ro} options={view.availableVariants.map((v) => ({ id: v, label: VARIANT_NAMES[v] }))} onChange={(v: VariantKind) => edit({ variant: v })} />

      <h3>Blinds and buy-in</h3>
      <Stepper label="Small blind" value={d.smallBlind} min={1} max={1_000_000} disabled={ro} onChange={(v) => edit({ smallBlind: v })} />
      <Stepper label="Big blind" value={d.bigBlind} min={1} max={1_000_000} disabled={ro} onChange={(v) => edit({ bigBlind: v })} />
      <Stepper label="Ante" value={d.ante} min={0} max={1_000_000} disabled={ro} onChange={(v) => edit({ ante: v })} />
      <Stepper label="Minimum buy-in" value={d.minBuyIn} min={1} max={1_000_000_000} step={d.bigBlind * 10} disabled={ro} onChange={(v) => edit({ minBuyIn: v })} hint="No maximum." />
      <Toggle label="Rising blinds" value={d.blindLevels} disabled={ro} onChange={(v) => edit({ blindLevels: v })} hint="Blinds go up every few minutes of play (1/2 → 2/4 → 3/6 → 4/8 …)." />
      {d.blindLevels && <Stepper label="Minutes per level" value={d.blindLevelMinutes} min={5} max={120} step={5} disabled={ro} onChange={(v) => edit({ blindLevelMinutes: v })} />}

      <h3>Time</h3>
      <Stepper label="Decision time" value={d.actionTimeoutSec} min={10} max={120} step={5} suffix="s" disabled={ro} onChange={(v) => edit({ actionTimeoutSec: v })} />
      <Stepper label="Time bank" value={d.timeBankSec} min={0} max={300} step={10} suffix="s" disabled={ro} onChange={(v) => edit({ timeBankSec: v })} hint="Starts when the decision time runs out. Changing it gives everyone the new amount." />
      <Stepper label="Time bank refill: +5 s every" value={d.timeBankRefillHands} min={1} max={100} suffix="hands" disabled={ro} onChange={(v) => edit({ timeBankRefillHands: v })} />

      <h3>Home-game rules</h3>
      <Toggle label="Run it twice" value={d.runItTwice} disabled={ro} onChange={(v) => edit({ runItTwice: v })} hint="On an all-in, everyone in the pot is asked every time (10 s; no answer is no)." />
      <Toggle label="Rabbit hunting" value={d.rabbitHunt} disabled={ro} onChange={(v) => edit({ rabbitHunt: v })} hint="After everyone folds, see the cards that would have come." />
      <Toggle label="Show cards after the hand" value={d.showCards} disabled={ro} onChange={(v) => edit({ showCards: v })} />
      <Toggle label="Reveal hands at an all-in" value={d.revealAllIn} disabled={ro} onChange={(v) => edit({ revealAllIn: v })} hint="When no more betting is possible, every live hand is shown before the board runs out." />
      <Stepper label="7-2 bounty" value={d.bounty72} min={0} max={1_000_000} step={d.bigBlind * 5} disabled={ro || !bountyOk} onChange={(v) => edit({ bounty72: v })} hint={bountyOk ? "0 = off. Win the whole pot with 7-2 and show it: everyone else pays this." : "Hold'em and Pineapple only."} />
      <Toggle label="Deal to away players" value={d.dealToAway} disabled={ro} onChange={(v) => edit({ dealToAway: v })} hint="Away players are dealt in, post blinds, and check or fold at once." />

      <h3>Bomb pots</h3>
      <Stepper label="Bomb pot every" value={d.bombPotEvery} min={0} max={100} suffix="hands" disabled={ro} onChange={(v) => edit({ bombPotEvery: v })} hint="0 = only when called." />
      <Stepper label="Bomb pot size" value={d.bombPotBB} min={1} max={100} suffix="BB" disabled={ro} onChange={(v) => edit({ bombPotBB: v })} />
      <Toggle label="Double board" value={d.bombPotDoubleBoard} disabled={ro} onChange={(v) => edit({ bombPotDoubleBoard: v })} />
      {!ro && (
        <div className="setting-row">
          <div className="setting-text">
            <span className="setting-label">Next hand</span>
            <span className="hint">{view.bombPotNext ? "A bomb pot is set for the next hand." : "Call a bomb pot for the next hand."}</span>
          </div>
          <button className="btn btn-secondary" onClick={() => void send({ type: "TRIGGER_BOMB_POT", on: !view.bombPotNext })}>
            {view.bombPotNext ? "Cancel bomb pot" : "Bomb pot next hand"}
          </button>
        </div>
      )}

      <h3>Bad beat jackpot and high hand</h3>
      <Toggle label="Session bad beat jackpot" value={d.jackpot} disabled={ro} onChange={(v) => edit({ jackpot: v })} hint="A small drop from pots that see a flop; paid out on a qualifying bad beat, returned to contributors at the end." />
      {d.jackpot && (
        <>
          <Stepper label="Drop per pot" value={d.jackpotDropBB} min={1} max={10} suffix="BB" disabled={ro} onChange={(v) => edit({ jackpotDropBB: v })} />
          <Stepper label="Jackpot cap" value={d.jackpotCapBB} min={10} max={1000} step={10} suffix="BB" disabled={ro} onChange={(v) => edit({ jackpotCapBB: v })} />
          <Segmented
            label="Losing hand must be"
            value={d.badBeatQualifier}
            disabled={ro}
            options={[
              { id: "ACES_FULL", label: "Aces full+" },
              { id: "QUAD_EIGHTS", label: "Four 8s+" },
              { id: "STRAIGHT_FLUSH", label: "Straight flush" },
            ]}
            onChange={(v: BadBeatQualifierKind) => edit({ badBeatQualifier: v })}
          />
          <Stepper label="Players dealt in, at least" value={d.jackpotMinDealtIn} min={2} max={9} disabled={ro} onChange={(v) => edit({ jackpotMinDealtIn: v })} />
        </>
      )}
      <Toggle label="High hand of the session" value={d.highHand} disabled={ro} onChange={(v) => edit({ highHand: v })} hint="Recognition only: the best hand shown at showdown." />

      {!ro && (
        <div className="save-bar">
          {problem ? <span className="field-error">{problem}</span> : <span className="hint">{changed ? (handRunning ? "Saved now, used from the next hand." : "Used from the next hand.") : "No changes."}</span>}
          <button className="btn btn-primary" disabled={!changed || busy || problem !== null} onClick={() => void save()}>
            Update on next hand
          </button>
        </div>
      )}

      <h3>Table</h3>
      <p className="hint">These apply at once.</p>
      <Toggle label="Auto-approve seat requests" value={c.autoApprove} disabled={ro} onChange={(v) => setNow({ autoApprove: v })} hint="Seat everyone who asks, without a popup." />
      <Toggle label="Allow rebuys" value={c.allowRebuys} disabled={ro} onChange={(v) => setNow({ allowRebuys: v })} />
      <Toggle label="Show players their own hand strength" value={c.showHandStrength} disabled={ro} onChange={(v) => setNow({ showHandStrength: v })} hint="Each player sees the name of their own made hand only." />
      <Toggle label="Chat" value={c.chatEnabled} disabled={ro} onChange={(v) => setNow({ chatEnabled: v })} />
      <Toggle label="Guests can chat" value={c.guestChat} disabled={ro || !c.chatEnabled} onChange={(v) => setNow({ guestChat: v })} hint="Off: only the host and co-hosts can write." />
      <Toggle label="Live log" value={c.liveLog} disabled={ro} onChange={(v) => setNow({ liveLog: v })} hint="A readable list of public actions for everyone, with a banner while it is on. Never hole cards." />
    </div>
  );
}

/** Presets saved in this browser (RQ-54): load one into the draft, or save the draft under a name. */
function Presets({ draft, onLoad }: { draft: GameDraft; onLoad: (s: Partial<GameDraft>) => void }) {
  const [list, setList] = useState<Preset[]>(loadPresets);
  const [name, setName] = useState("");
  const store = (next: Preset[]) => {
    setList(next);
    savePresets(next);
  };
  return (
    <div className="presets-box">
      <h3>Presets</h3>
      {list.length > 0 && (
        <ul className="preset-list" aria-label="Saved presets">
          {list.map((p) => (
            <li key={p.name}>
              <span>{p.name}</span>
              <button className="btn btn-small" onClick={() => onLoad(p.settings)}>
                Load
              </button>
              <button className="btn btn-small" aria-label={`Delete preset ${p.name}`} onClick={() => store(list.filter((x) => x !== p))}>
                Delete
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="preset-save"
        onSubmit={(e) => {
          e.preventDefault();
          const n = name.trim();
          if (!n) return;
          store(withPreset(list, { name: n, settings: draft }));
          setName("");
        }}
      >
        <input aria-label="Preset name" placeholder="Preset name, e.g. Friday PLO" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn btn-small" type="submit" disabled={!name.trim()}>
          Save as preset
        </button>
      </form>
      <p className="hint">Saved in this browser. Loading a preset fills the form; press "Update on next hand" to use it.</p>
    </div>
  );
}
