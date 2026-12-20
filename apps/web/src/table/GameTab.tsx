// Game settings · Game tab (docs/design-system/screens/P2SettingsGame.md): presets saved in this browser, the game,
// blinds, rising blinds, timing and house rules. Edits go into the shared draft (useGameDraft); changed rows carry the
// accent dot; the drawer footer saves with "Update on next hand". Read-only for players who do not manage the table.
import { LIMITS, PACES, playsBounty, playsRunItTwice, type Pace } from "@vegas/protocol";
import type { BadBeatQualifierKind, TableView, VariantKind } from "@vegas/protocol";
import { useState } from "react";
import { loadPresets, savePresets, withPreset, type GameDraft, type Preset } from "../game/settings";
import { Button, Chip, Field, Row, SectionHeader, Segmented, Switch, type SegmentOption } from "../ui/controls";
import { NumberField } from "./settings/NumberField";
import type { GameDraftState } from "./settings/useGameDraft";
import type { useTableSocket } from "./useTableSocket";

type Send = ReturnType<typeof useTableSocket>["send"];

const VARIANT_TABS: Record<VariantKind, string> = { NLHE: "NLH", PLO4: "PLO", PIN: "Pineapple", DBO: "DB PLO" };

const PACE_LABEL: Record<Pace, string> = { RELAXED: "Relaxed", NORMAL: "Normal", FAST: "Fast" };

const QUALIFIER_TEXT: Record<BadBeatQualifierKind, string> = {
  ACES_FULL: "Aces full or better must lose",
  QUAD_EIGHTS: "Four eights or better must lose",
  STRAIGHT_FLUSH: "A straight flush must lose",
};

/** Segmented options for a numeric setting; the current value joins the list when it is not one of the designed ones. */
function choices(values: readonly number[], current: number, label: (n: number) => string): SegmentOption<string>[] {
  const all = values.includes(current) ? values : [...values, current].sort((a, b) => a - b);
  return all.map((n) => ({ value: String(n), label: label(n) }));
}

export function GameTab({ view, send, game }: { view: TableView; send: Send; game: GameDraftState }) {
  const ro = !view.you.canManage || view.ended;
  const { draft: d, edit, changed } = game;
  const dot = (k: keyof GameDraft) => changed.has(k);
  const [lastBounty, setLastBounty] = useState(d.bounty72 || 5);
  return (
    <div className="t-settings">
      {!ro && <Presets draft={d} onLoad={(s) => edit(s)} />}
      {view.pendingSettings && <p className="t-settings__note">Saved changes apply from the next hand.</p>}

      <SectionHeader>Game</SectionHeader>
      <Segmented
        label="Game"
        disabled={ro}
        value={d.variant}
        options={view.availableVariants.map((v) => ({ value: v, label: VARIANT_TABS[v] }))}
        onChange={(v) => edit({ variant: v })}
        className="t-settings__wide"
      />
      <Row
        label="Blinds"
        changed={dot("smallBlind") || dot("bigBlind")}
        control={
          <span className="t-settings__pair">
            <NumberField label="Small blind" value={d.smallBlind} min={1} max={LIMITS.blind.max} suffix="SB" width={64} disabled={ro} onChange={(v) => edit({ smallBlind: v })} />
            <NumberField label="Big blind" value={d.bigBlind} min={1} max={LIMITS.blind.max} suffix="BB" width={64} disabled={ro} onChange={(v) => edit({ bigBlind: v })} />
          </span>
        }
      />
      <Row
        label="Rising blinds"
        // Copy: our levels go 1/2 → 2/4 → 3/6 …, so the design's "Blinds double every level" would be wrong.
        sub="Blinds go up every level"
        changed={dot("blindLevels") || dot("blindLevelMinutes")}
        control={
          <span className="t-settings__pair">
            <Segmented
              label="Minutes per level"
              size="compact"
              inline
              mono
              disabled={ro || !d.blindLevels}
              value={String(d.blindLevelMinutes)}
              options={choices([15, 20, 30], d.blindLevelMinutes, (n) => `${n}m`)}
              onChange={(v) => edit({ blindLevelMinutes: Number(v) })}
            />
            <Switch label="Rising blinds" checked={d.blindLevels} disabled={ro} onChange={(v) => edit({ blindLevels: v })} />
          </span>
        }
      />

      <SectionHeader>Timing</SectionHeader>
      <div className="t-settings__timing">
        <div>
          <span className="t-settings__label">
            {dot("actionTimeoutSec") && <span className="c-row__dot" aria-label="Changed" role="img" />}
            Action timer
          </span>
          <Segmented label="Action timer" mono disabled={ro} value={String(d.actionTimeoutSec)} options={choices([15, 20, 30], d.actionTimeoutSec, (n) => `${n}s`)} onChange={(v) => edit({ actionTimeoutSec: Number(v) })} />
        </div>
        <div>
          <span className="t-settings__label">
            {dot("timeBankSec") && <span className="c-row__dot" aria-label="Changed" role="img" />}
            Time bank
          </span>
          <Segmented label="Time bank" mono disabled={ro} value={String(d.timeBankSec)} options={choices([0, 30, 60], d.timeBankSec, (n) => (n === 0 ? "Off" : `${n}s`))} onChange={(v) => edit({ timeBankSec: Number(v) })} />
        </div>
        {/* SPEC-GAP: Pace is not drawn in P2 (owner, 2026-12-20): the same control, across both columns. */}
        <div className="t-settings__pace">
          <span className="t-settings__label">
            {dot("pace") && <span className="c-row__dot" aria-label="Changed" role="img" />}
            Pace
          </span>
          <Segmented label="Pace" disabled={ro} value={d.pace ?? "NORMAL"} options={PACES.map((p) => ({ value: p, label: PACE_LABEL[p] }))} onChange={(v) => edit({ pace: v })} />
          <p className="t-settings__note">How long the table rests after each action, card and shown hand. Never taken from the action timer.</p>
        </div>
      </div>

      <SectionHeader>House rules</SectionHeader>
      {(!playsRunItTwice(d.variant) || !playsBounty(d.variant)) && (
        <p className="t-settings__note">
          {[!playsRunItTwice(d.variant) && "Run it twice isn't played in Double Board Omaha.", !playsBounty(d.variant) && "The 7-2 bounty is played only in No-Limit Hold'em."].filter(Boolean).join(" ")}
        </p>
      )}
      {/* Only the rules this game plays (owner, 2026-12-21; game-rules.md §15.1, §15.3). */}
      {playsRunItTwice(d.variant) && <Row label="Run it twice" sub="All-in players vote, 10 seconds" changed={dot("runItTwice")} control={<Switch label="Run it twice" checked={d.runItTwice} disabled={ro} onChange={(v) => edit({ runItTwice: v })} />} />}
      <Row label="Rabbit hunt" changed={dot("rabbitHunt")} control={<Switch label="Rabbit hunt" checked={d.rabbitHunt} disabled={ro} onChange={(v) => edit({ rabbitHunt: v })} />} />
      {playsBounty(d.variant) && (
      <Row
        label="7-2 bounty"
        changed={dot("bounty72")}
        control={
          <span className="t-settings__pair">
            {d.bounty72 > 0 && <NumberField label="Bounty per player" value={d.bounty72} min={1} max={LIMITS.blind.max} suffix="each" width={72} disabled={ro} onChange={(v) => edit({ bounty72: v })} />}
            <Switch
              label="7-2 bounty"
              checked={d.bounty72 > 0}
              disabled={ro}
              onChange={(v) => {
                if (!v) setLastBounty(d.bounty72);
                edit({ bounty72: v ? lastBounty : 0 });
              }}
            />
          </span>
        }
      />
      )}
      <Row
        label="Bomb pots"
        sub={d.bombPotEvery > 0 ? `Every ${d.bombPotEvery} hands${d.bombPotDoubleBoard ? " · double board" : ""}` : "Only when called"}
        changed={dot("bombPotEvery") || dot("bombPotDoubleBoard")}
        control={<Switch label="Bomb pots" checked={d.bombPotEvery > 0} disabled={ro} onChange={(v) => edit({ bombPotEvery: v ? 10 : 0 })} />}
      />
      <Row label="Bad beat jackpot" sub={QUALIFIER_TEXT[d.badBeatQualifier]} changed={dot("jackpot") || dot("badBeatQualifier")} control={<Switch label="Bad beat jackpot" checked={d.jackpot} disabled={ro} onChange={(v) => edit({ jackpot: v })} />} />

      {/* SPEC-GAP: these rules exist but are not drawn in P2; built from the same rows. */}
      <SectionHeader>More rules</SectionHeader>
      <Row label="Ante" changed={dot("ante")} control={<NumberField label="Ante" value={d.ante} min={0} max={LIMITS.blind.max} width={72} disabled={ro} onChange={(v) => edit({ ante: v })} />} />
      <Row label="Show cards after the hand" changed={dot("showCards")} control={<Switch label="Show cards after the hand" checked={d.showCards} disabled={ro} onChange={(v) => edit({ showCards: v })} />} />
      <Row label="Reveal hands at an all-in" sub="When no more betting is possible" changed={dot("revealAllIn")} control={<Switch label="Reveal hands at an all-in" checked={d.revealAllIn} disabled={ro} onChange={(v) => edit({ revealAllIn: v })} />} />
      <Row label="Deal to away players" sub="They post blinds and check or fold at once" changed={dot("dealToAway")} control={<Switch label="Deal to away players" checked={d.dealToAway} disabled={ro} onChange={(v) => edit({ dealToAway: v })} />} />
      <Row label="Time bank refill" sub="+5 s every so many hands" changed={dot("timeBankRefillHands")} control={<NumberField label="Time bank refill" value={d.timeBankRefillHands} min={1} max={100} suffix="hands" width={96} disabled={ro} onChange={(v) => edit({ timeBankRefillHands: v })} />} />
      <Row label="Bomb pot every" changed={dot("bombPotEvery")} control={<NumberField label="Bomb pot every" value={d.bombPotEvery} min={0} max={100} suffix="hands" width={96} disabled={ro} onChange={(v) => edit({ bombPotEvery: v })} />} />
      <Row label="Bomb pot size" changed={dot("bombPotBB")} control={<NumberField label="Bomb pot size" value={d.bombPotBB} min={1} max={100} suffix="BB" width={80} disabled={ro} onChange={(v) => edit({ bombPotBB: v })} />} />
      <Row label="Bomb pots on two boards" changed={dot("bombPotDoubleBoard")} control={<Switch label="Bomb pots on two boards" checked={d.bombPotDoubleBoard} disabled={ro} onChange={(v) => edit({ bombPotDoubleBoard: v })} />} />
      {!ro && (
        <Row
          label="Next hand"
          sub={view.bombPotNext ? "A bomb pot is set for the next hand" : "Call a bomb pot for the next hand"}
          control={
            <Button size="s" onClick={() => void send({ type: "TRIGGER_BOMB_POT", on: !view.bombPotNext })}>
              {view.bombPotNext ? "Cancel bomb pot" : "Bomb pot next hand"}
            </Button>
          }
        />
      )}
      {d.jackpot && (
        <>
          <Segmented
            label="Losing hand must be"
            disabled={ro}
            value={d.badBeatQualifier}
            options={[
              { value: "ACES_FULL", label: "Aces full+" },
              { value: "QUAD_EIGHTS", label: "Four 8s+" },
              { value: "STRAIGHT_FLUSH", label: "Straight flush" },
            ]}
            onChange={(v) => edit({ badBeatQualifier: v as BadBeatQualifierKind })}
            className="t-settings__wide"
          />
          <Row label="Jackpot drop per pot" changed={dot("jackpotDropBB")} control={<NumberField label="Jackpot drop per pot" value={d.jackpotDropBB} min={1} max={10} suffix="BB" width={80} disabled={ro} onChange={(v) => edit({ jackpotDropBB: v })} />} />
          <Row label="Jackpot cap" changed={dot("jackpotCapBB")} control={<NumberField label="Jackpot cap" value={d.jackpotCapBB} min={10} max={1000} suffix="BB" width={88} disabled={ro} onChange={(v) => edit({ jackpotCapBB: v })} />} />
          <Row label="Players dealt in, at least" changed={dot("jackpotMinDealtIn")} control={<NumberField label="Players dealt in, at least" value={d.jackpotMinDealtIn} min={2} max={9} width={64} disabled={ro} onChange={(v) => edit({ jackpotMinDealtIn: v })} />} />
        </>
      )}
      <Row label="High hand of the session" sub="Recognition only" changed={dot("highHand")} control={<Switch label="High hand of the session" checked={d.highHand} disabled={ro} onChange={(v) => edit({ highHand: v })} />} />
    </div>
  );
}

/** Presets saved in this browser (RQ-54): a chip per preset loads it into the draft; "+ Save current" names the draft. */
function Presets({ draft, onLoad }: { draft: GameDraft; onLoad: (s: Partial<GameDraft>) => void }) {
  const [list, setList] = useState<Preset[]>(loadPresets);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const store = (next: Preset[]) => {
    setList(next);
    savePresets(next);
  };
  const matches = (p: Preset) => Object.entries(p.settings).every(([k, v]) => draft[k as keyof GameDraft] === v);
  return (
    <>
      <SectionHeader>Presets</SectionHeader>
      <div className="t-settings__chips" role="group" aria-label="Presets">
        {list.map((p) => (
          <Chip key={p.name} kind="radio" on={matches(p)} onClick={() => onLoad(p.settings)}>
            {p.name}
          </Chip>
        ))}
        {/* SPEC-GAP: naming a preset is not drawn: an inline field replaces the chip. Deleting is not drawn either. */}
        {naming ? (
          <form
            className="t-settings__name"
            onSubmit={(e) => {
              e.preventDefault();
              const n = name.trim();
              if (!n) return;
              store(withPreset(list, { name: n, settings: draft }));
              setName("");
              setNaming(false);
            }}
          >
            <Field label="Preset name" hideLabel size="compact" autoFocus maxLength={40} placeholder="Preset name" value={name} onChange={(e) => setName(e.target.value)} width={160} />
            <Button size="s" type="submit" disabled={!name.trim()}>
              Save
            </Button>
          </form>
        ) : (
          <Chip kind="action" onClick={() => setNaming(true)}>
            + Save current
          </Chip>
        )}
      </div>
    </>
  );
}
