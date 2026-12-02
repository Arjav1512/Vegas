import { setPrefs, usePrefs, type AnimationSpeed } from "../lib/prefs";
import { play } from "../lib/sound";

/** Personal settings (design.md §5.10): saved in this browser only. */
export function SettingsPanel({ onClose }: { onClose: () => void }) {
  const p = usePrefs();
  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div className="dialog settings" role="dialog" aria-modal="true" aria-labelledby="settings-title" onClick={(e) => e.stopPropagation()}>
        <h2 id="settings-title">Preferences</h2>
        <label className="check">
          <input type="checkbox" checked={p.sound} onChange={(e) => setPrefs({ sound: e.target.checked })} />
          Sound
        </label>
        <label className="field">
          Volume
          <div className="volume-row">
            <input type="range" min={0} max={100} value={Math.round(p.volume * 100)} disabled={!p.sound} onChange={(e) => setPrefs({ volume: Number(e.target.value) / 100 })} aria-label="Volume" />
            <button className="btn btn-preset" disabled={!p.sound} onClick={() => play("chips")}>
              Test
            </button>
          </div>
        </label>
        <fieldset className="field">
          <legend>Animations</legend>
          <div className="segmented">
            {(["off", "normal", "fast"] as AnimationSpeed[]).map((s) => (
              <label key={s} className={p.animation === s ? "seg active" : "seg"}>
                <input type="radio" name="anim" value={s} checked={p.animation === s} onChange={() => setPrefs({ animation: s })} />
                {s === "off" ? "Off" : s === "normal" ? "Normal" : "Fast"}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="check">
          <input type="checkbox" checked={p.fourColour} onChange={(e) => setPrefs({ fourColour: e.target.checked })} />
          Four-colour deck (♦ blue, ♣ green)
        </label>
        <label className="check">
          <input type="checkbox" checked={p.largerCards} onChange={(e) => setPrefs({ largerCards: e.target.checked })} />
          Larger cards
        </label>
        <label className="check">
          <input type="checkbox" checked={p.largeIndex} onChange={(e) => setPrefs({ largeIndex: e.target.checked })} />
          Large card index (big rank and suit)
        </label>
        <label className="check">
          <input type="checkbox" checked={p.shortcuts} onChange={(e) => setPrefs({ shortcuts: e.target.checked })} />
          Keyboard shortcuts (F fold, K check, C call, R raise, Enter confirm, Esc cancel)
        </label>
        <p className="hint">Saved in this browser. Table rules are set by the host.</p>
        <div className="dialog-actions">
          <button className="btn btn-primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
