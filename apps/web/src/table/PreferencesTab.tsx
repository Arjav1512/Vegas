// Game settings · Preferences tab (docs/design-system/screens/P4SettingsPrefs.md): personal, saved in this browser and
// applied at once. Theme, deck, card index, motion and sound, and the your-turn alert (NEW).
import { THEMES, TOKENS, type ThemeName } from "../styles/tokens";
import { effectiveFourColour, setPrefs, usePrefs, type AnimationSpeed } from "../lib/prefs";
import { Row, SectionHeader, Segmented, Switch } from "../ui/controls";
import { PlayingCard } from "../ui/cards";
import { ThemeCard } from "../ui/content";
import { Icon } from "../ui/Icon";

const THEME_NAMES: Record<ThemeName, string> = { jade: "Jade", oxblood: "Oxblood", ink: "Ink", carbon: "Carbon" };
const DECK_NAMES = { "two-colour": "two-colour", "four-colour": "four-colour" } as const;

export function PreferencesTab({ phone }: { phone?: boolean }) {
  const p = usePrefs();
  const themeDeck = TOKENS.theme[p.theme].deck;
  const four = effectiveFourColour(p);
  return (
    <div className="t-settings">
      <p className="t-settings__info">
        <Icon name="user" size={15} /> Only you see these. They apply right away.
      </p>

      <SectionHeader>Table theme</SectionHeader>
      <div className="t-themes" role="radiogroup" aria-label="Table theme">
        {THEMES.map((t) => (
          <ThemeCard key={t} theme={t} name={THEME_NAMES[t]} phone={phone} selected={p.theme === t} onSelect={() => setPrefs({ theme: t })} />
        ))}
      </div>
      <Row label="Match deck to table" sub={`${THEME_NAMES[p.theme]} uses the ${DECK_NAMES[themeDeck]} deck`} control={<Switch label="Match deck to table" checked={p.matchDeck} onChange={(v) => setPrefs({ matchDeck: v })} />} />

      <SectionHeader>Deck</SectionHeader>
      <div className="t-deck">
        <Segmented
          label="Deck"
          disabled={p.matchDeck}
          value={four ? "four" : "two"}
          options={[
            { value: "two", label: "Two-colour" },
            { value: "four", label: "Four-colour" },
          ]}
          onChange={(v) => setPrefs({ fourColour: v === "four" })}
        />
        <span className="t-deck__preview" aria-hidden="true">
          {["As", "Kh", "Qd", "Jc"].map((c) => (
            <PlayingCard key={c} card={c} mini="verify-desktop" />
          ))}
        </span>
      </div>
      {p.matchDeck && <p className="t-settings__note">Turn off Match deck to choose your own.</p>}
      <Row label="Large card index" sub="Bigger rank and suit on every card" control={<Switch label="Large card index" checked={p.largeIndex} onChange={(v) => setPrefs({ largeIndex: v })} />} />
      {/* SPEC-GAP: kept by owner decision, not drawn in P4. */}
      <Row label="Larger cards" sub="Your cards and the board drawn bigger" control={<Switch label="Larger cards" checked={p.largerCards} onChange={(v) => setPrefs({ largerCards: v })} />} />

      <SectionHeader>Motion and sound</SectionHeader>
      <Row
        label="Animation speed"
        sub="Off also follows your system setting"
        control={
          <Segmented
            label="Animation speed"
            size="compact"
            inline
            value={p.animation}
            options={[
              { value: "off", label: "Off" },
              { value: "normal", label: "Normal" },
              { value: "fast", label: "Fast" },
            ]}
            onChange={(v) => setPrefs({ animation: v as AnimationSpeed })}
          />
        }
      />
      <Row label="Sounds" control={<Switch label="Sounds" checked={p.sound} onChange={(v) => setPrefs({ sound: v })} />} />
      <Row label="Your-turn alert" sub="Sound and tab title" control={<Switch label="Your-turn alert" checked={p.turnAlert} onChange={(v) => setPrefs({ turnAlert: v })} />} />
      {/* SPEC-GAP: kept by owner decision, not drawn in P4 (desktop keys; "?" lists them). */}
      {!phone && <Row label="Keyboard shortcuts" sub="F fold · K check · C call · R raise · ? for all" control={<Switch label="Keyboard shortcuts" checked={p.shortcuts} onChange={(v) => setPrefs({ shortcuts: v })} />} />}
    </div>
  );
}
