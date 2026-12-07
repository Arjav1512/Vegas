// Counter component gallery (dev only, /dev/gallery): every component in every specified state, in every theme and deck,
// at desktop and phone width, next to its spec file and reference image. SPEC-GAP items are badged.
import { useEffect, useState, type ReactNode } from "react";
import { THEMES, type ThemeName } from "../styles/tokens";
import { ICON_NAMES, Icon } from "../ui/Icon";
import { AmountPill, Button, Chip, Field, IconButton, Kbd, Row, SectionHeader, Segmented, Switch, Tag, signed, type ButtonVariant, type ForcedState } from "../ui/controls";
import { BetChip, Board, CardBacks, ChipTrail, DealerButton, PlayingCard, type CardSize } from "../ui/cards";
import { Avatar, Pot, Seat, SeatPlate, TableFelt, TimerBar, TimerPill, TimerRing, VoteRing } from "../ui/table";
import { ActionPanel, Console, ConsoleFootnote, ConsoleStatus, HandPanel, PreActions, RaiseSizing, TurnActions, YouBlock, type PreActionOption } from "../ui/console";
import {
  ActionBanner,
  ApprovalCard,
  Dialog,
  Drawer,
  FloatPanel,
  Header,
  HighHandCard,
  LiveLogNote,
  Menu,
  PanelRail,
  PausedCard,
  ReconnectingBanner,
  SeatRequestFrame,
  ShortcutSheet,
  Sheet,
  Toast,
} from "../ui/panels";
import {
  BalancedLine,
  BountyPill,
  ChatBubble,
  ChatReadOnly,
  Composer,
  DeckGrid,
  EMOJI,
  Emoji,
  EmptyState,
  FinishedHandCard,
  FoldedNote,
  HexLine,
  JackpotContent,
  LedgerTable,
  LiveHandCard,
  LogCard,
  ReactionTray,
  SettleRow,
  StatTiles,
  SystemLine,
  ThemeCard,
  TimelineRow,
  VariantCard,
  VerifyStatus,
  type EmojiName,
} from "../ui/content";
import { RefImage, SpecText, type RefSpec } from "./refs";
import { ActionButtonThemes } from "./actionButtons";

type View = "desktop" | "phone" | "both";

interface Section {
  readonly id: string;
  readonly title: string;
  /** Spec file in docs/design-system/components/, or null for items the design does not cover. */
  readonly spec: string | null;
  readonly refs: readonly RefSpec[];
  /** SPEC-GAP notes: states, sizes or values the design does not give. */
  readonly gaps?: readonly string[];
  /** The whole item is not in the design (built from the closest specified component). */
  readonly notInDesign?: boolean;
  readonly desktop: () => ReactNode;
  /** Phone variant; "same" renders the desktop demo inside the 390 px frame. */
  readonly phone?: (() => ReactNode) | "same";
}

const THEME_LABEL: Record<ThemeName, string> = { jade: "Jade", oxblood: "Oxblood", ink: "Ink", carbon: "Carbon" };
const SC = "SystemComponents";
const SF = "SystemFoundations";

// ---------------------------------------------------------------- small demo helpers

function Cell({ label, children, wide }: { readonly label: string; readonly children: ReactNode; readonly wide?: boolean }) {
  return (
    <div className={wide ? "g-cell g-cell--wide" : "g-cell"}>
      <span className="g-cell__label">{label}</span>
      <div className="g-cell__body">{children}</div>
    </div>
  );
}

function Grid({ children, cols }: { readonly children: ReactNode; readonly cols?: number }) {
  return (
    <div className="g-grid" style={cols ? { gridTemplateColumns: `repeat(${cols}, minmax(0, max-content))` } : undefined}>
      {children}
    </div>
  );
}

function Stage({ w, h, scale = 1, children }: { readonly w: number; readonly h: number; readonly scale?: number; readonly children: ReactNode }) {
  return (
    <div className="g-stage" style={{ width: w * scale, height: h * scale }}>
      <div className="g-stage__inner" style={{ width: w, height: h, transform: `scale(${scale})` }}>
        {children}
      </div>
    </div>
  );
}

const STATES: Array<[string, ForcedState | "disabled" | "loading" | "selected" | undefined]> = [
  ["default", undefined],
  ["hover", "hover"],
  ["pressed", "pressed"],
  ["focus", "focus"],
  ["disabled", "disabled"],
  ["loading", "loading"],
];

const NO_BET: PreActionOption[] = [
  { id: "checkFold", label: "Check/Fold", key: "F", rule: "Checks if it can. Folds if anyone bets." },
  { id: "check", label: "Check", key: "K", rule: "Checks. Clears if anyone bets." },
  { id: "callAny", label: "Call any", key: "A", rule: "Calls any bet, including all-in." },
];
const FACING: PreActionOption[] = [
  { id: "fold", label: "Fold", key: "F", rule: "Folds on your turn." },
  { id: "call", label: "Call 20", key: "C", rule: "Calls 20. Clears if the amount changes." },
  { id: "callAny", label: "Call any", key: "A", rule: "Calls any bet, including all-in." },
];

// ---------------------------------------------------------------- interactive demos

function SegmentedDemo({ phone }: { readonly phone?: boolean }) {
  const [tab, setTab] = useState("game");
  const [timer, setTimer] = useState("20");
  const [len, setLen] = useState("20m");
  const [raise, setRaise] = useState("half");
  return (
    <Grid cols={1}>
      <Cell label="tabs · 44" wide>
        <Segmented size="tabs" tabs label="Settings tabs" value={tab} onChange={setTab} options={[{ value: "players", label: "Players" }, { value: "game", label: "Game" }, { value: "prefs", label: "Preferences" }]} />
      </Cell>
      <Cell label="default · 40 · mono numbers" wide>
        <Segmented label="Action timer" mono value={timer} onChange={setTimer} options={[{ value: "15", label: "15s" }, { value: "20", label: "20s" }, { value: "30", label: "30s" }]} />
      </Cell>
      <Cell label="compact · 36 · inline">
        <Segmented size="compact" inline mono label="Level length" value={len} onChange={setLen} options={[{ value: "15m", label: "15m" }, { value: "20m", label: "20m" }, { value: "30m", label: "30m" }]} />
      </Cell>
      <Cell label="focus">
        <Segmented size="compact" inline label="Who can chat" value="everyone" force="focus" options={[{ value: "everyone", label: "Everyone" }, { value: "hosts", label: "Hosts only" }]} />
      </Cell>
      <Cell label="disabled (.45)">
        <Segmented size="compact" inline label="Deck" value="two" disabled options={[{ value: "two", label: "Two-colour" }, { value: "four", label: "Four-colour" }]} />
      </Cell>
      <Cell label="raise presets · 50 · two lines" wide>
        <div style={{ width: phone ? 350 : 360 }}>
          <Segmented size="raise" label="Raise presets" value={raise} onChange={setRaise} options={[{ value: "min", label: "Min", sub: 40 }, { value: "half", label: "½ pot", sub: 70 }, { value: "3q", label: "¾ pot", sub: 95 }, { value: "pot", label: "Pot", sub: 120 }]} />
        </div>
      </Cell>
    </Grid>
  );
}

function SwitchDemo() {
  const [on, setOn] = useState(true);
  return (
    <Grid>
      <Cell label="on (click me)">
        <Switch checked={on} onChange={setOn} label="Demo switch" />
      </Cell>
      <Cell label="off">
        <Switch checked={false} label="Off" />
      </Cell>
      <Cell label="hover off">
        <Switch checked={false} label="Hover off" force="hover" />
      </Cell>
      <Cell label="hover on">
        <Switch checked label="Hover on" force="hover" />
      </Cell>
      <Cell label="focus">
        <Switch checked label="Focus" force="focus" />
      </Cell>
      <Cell label="disabled">
        <Switch checked disabled label="Disabled" />
      </Cell>
    </Grid>
  );
}

function ActionDemo({ phone, plo, short }: { readonly phone?: boolean; readonly plo?: boolean; readonly short?: boolean }) {
  const max = short ? 96 : plo ? 120 : 436;
  const [amount, setAmount] = useState(plo ? 70 : 70);
  const presets = plo
    ? [
        { label: "Min", amount: 40 },
        { label: "½ pot", amount: 70 },
        { label: "¾ pot", amount: 95 },
        short ? { label: "All-in", amount: 96 } : { label: "Pot", amount: 120 },
      ]
    : [
        { label: "Min", amount: 40 },
        { label: "½ pot", amount: 70 },
        { label: "¾ pot", amount: 95 },
        { label: "Pot", amount: 120 },
        { label: "All-in", amount: 436 },
      ];
  const label = plo ? `RAISE TO · POT LIMIT · MAX ${max}` : "RAISE TO";
  const raiseText = amount >= max && (short || !plo) ? `All-in ${amount}` : `Raise ${amount}`;
  const props = { phone, raiseLabel: label, amount, bigBlind: 2, min: 40, max, presets, onAmount: setAmount, toCall: 20, raiseText, timeBank: { seconds: 30 } } as const;
  const cards = plo ? ["Ah", "Kh", "Qs", "Jd"] : ["Ah", "Kc"];
  if (phone) {
    return (
      <Console phone timer={{ seconds: 14, total: 20 }}>
        <HandPanel phone cards={cards} stack={436} label="Pair of kings" />
        <ActionPanel {...props} />
      </Console>
    );
  }
  return (
    <div className="g-zoomable">
      <Console timer={{ seconds: 14, total: 20 }} left={<HandPanel cards={cards} stack={436} label="Pair of kings" sub="Ace kicker" />} mid={<RaiseSizing {...props} />} right={<TurnActions {...props} />} />
    </div>
  );
}

function PreActionsDemo({ phone, facing }: { readonly phone?: boolean; readonly facing?: boolean }) {
  const [sel, setSel] = useState<string | null>(facing ? "call" : "checkFold");
  const pre = <PreActions phone={phone} options={facing ? FACING : NO_BET} selected={sel} onSelect={setSel} />;
  const status = <ConsoleStatus title="Maya is deciding" time="0:18" progress={0.6} line="Then Leo, then you." />;
  if (phone) {
    return (
      <Console phone>
        <HandPanel phone cards={["Ah", "Kc"]} stack={436} label="Pair of kings" />
        <div style={{ position: "absolute", left: 12, top: 120, width: 350 }}>{status}</div>
        {pre}
      </Console>
    );
  }
  return (
    <div className="g-zoomable">
      <Console left={<HandPanel cards={["Ah", "Kc"]} stack={436} label="Pair of kings" sub="Ace kicker" />} mid={status} right={pre} />
    </div>
  );
}

function FieldDemo() {
  const [v, setV] = useState("200");
  return (
    <Grid>
      <Cell label="default">
        <Field label="Buy-in" numeric value={v} onChange={(e) => setV(e.target.value)} width={220} />
      </Cell>
      <Cell label="focus">
        <Field label="Focus" numeric defaultValue="200" force="focus" width={220} />
      </Cell>
      <Cell label="error">
        <Field label="Error" numeric defaultValue="40" error="Minimum buy-in is 100" width={220} />
      </Cell>
      <Cell label="disabled">
        <Field label="Disabled" numeric defaultValue="100" disabled width={220} />
      </Cell>
      <Cell label="placeholder">
        <Field label="Your name" placeholder="e.g. Maya" width={220} />
      </Cell>
      <Cell label="compact + suffix">
        <Field label="Small blind" hideLabel size="compact" numeric defaultValue="1" suffix="SB" width={96} />
      </Cell>
      <Cell label="large numeric (52)">
        <Field label="New stack" size="large" numeric defaultValue="250" width={220} hint="Min 100 · no maximum" />
      </Cell>
      <Cell label="leading icon + trailing button" wide>
        <Field label="Invite link" hideLabel icon="link" placeholder="Paste an invite link" width={340} trailing={<Button>Join</Button>} />
      </Cell>
    </Grid>
  );
}

function DrawerDemo({ footer }: { readonly footer: "settings" | "ledger" | "none" }) {
  const [tab, setTab] = useState("game");
  return (
    <div className="g-frame" style={{ width: 600, height: 560 }}>
      <Drawer
        contained
        title={footer === "ledger" ? "Ledger" : "Game settings"}
        sub={footer === "ledger" ? "Friday Night" : "Host only"}
        onClose={() => {}}
        tabs={footer === "ledger" ? { options: [{ value: "players", label: "Players" }, { value: "timeline", label: "Timeline" }, { value: "settle", label: "Settle up" }], value: "players" } : { options: [{ value: "players", label: "Players" }, { value: "game", label: "Game" }, { value: "prefs", label: "Preferences" }], value: tab, onChange: setTab }}
        footer={
          footer === "settings" ? (
            <>
              <span className="g-changes">
                <span className="c-row__dot" /> 3 changes
              </span>
              <span style={{ flex: 1 }} />
              <Button variant="ghost">Discard</Button>
              <Button variant="primary" size="l">
                Update on next hand
              </Button>
            </>
          ) : footer === "ledger" ? (
            <>
              <Button icon="download">Download CSV</Button>
              <span style={{ flex: 1 }} />
              <Button variant="primary" size="l">
                Settle up
              </Button>
            </>
          ) : null
        }
      >
        {footer === "ledger" ? (
          <LedgerTable
            caption="Session ledger"
            rows={[
              { name: "You", buyIn: 200, stack: 436, net: 236 },
              { name: "Raj", buyIn: 400, stack: 702, net: 302 },
              { name: "Leo", buyIn: 300, stack: 265, net: -35 },
            ]}
          />
        ) : (
          <SettingsRows />
        )}
      </Drawer>
    </div>
  );
}

function SettingsRows() {
  const [rit, setRit] = useState(true);
  return (
    <>
      <SectionHeader>House rules</SectionHeader>
      <Row label="Run it twice" sub="All-in players vote, 10 seconds" control={<Switch checked={rit} onChange={setRit} label="Run it twice" />} />
      <Row label="7-2 bounty" changed control={<Field label="Bounty" hideLabel size="compact" numeric defaultValue="5" suffix="each" width={96} />} />
      <SectionHeader>Timeouts</SectionHeader>
      <Row label="Sit out after timeouts" sub="Fixed rule. You can also mark anyone away." locked="2 in a row" />
    </>
  );
}

// ---------------------------------------------------------------- sections

const SECTIONS: Section[] = [
  {
    id: "foundations",
    title: "Foundations: icons, type, theme tokens",
    spec: null,
    refs: [
      { file: SF, crop: [0, 160, 1440, 640], caption: "colours" },
      { file: SF, crop: [0, 800, 1440, 400], caption: "themes" },
      { file: SF, crop: [0, 1660, 1440, 1140], caption: "typography" },
    ],
    gaps: ["minus icon (raise −/+ buttons) is not in foundations §5; drawn as the plus icon's horizontal stroke", "The '?' shortcut sheet is not designed (foundations §7.3): built from Dialog + key labels, desktop only (see Built but not in the design)"],
    desktop: () => (
      <>
        <h4 className="g-h4">Icons (foundations §5) · 20 px, stroke 1.7</h4>
        <div className="g-icons">
          {ICON_NAMES.map((n) => (
            <span key={n} className="g-icon">
              <Icon name={n} />
              <code>{n}</code>
              {n === "minus" && <span className="g-gap">SPEC-GAP</span>}
            </span>
          ))}
        </div>
        <h4 className="g-h4">Type styles</h4>
        <div className="g-type">
          {(["display-l", "title-xl", "title-l", "title-m", "title-s", "title-xs", "body-l", "body", "body-s", "caption", "micro", "overline", "seat-name"] as const).map((s) => (
            <div key={s} className="g-type__row">
              <code>{s}</code>
              <span className={`type-${s}`}>Friday Night at the table</span>
            </div>
          ))}
          {(["num-hero", "num-pot", "num-stack", "num-l", "num-seat", "num-s", "kbd"] as const).map((s) => (
            <div key={s} className="g-type__row">
              <code>{s}</code>
              <span className={`type-${s}`}>436 · 1/2 · 0:18</span>
            </div>
          ))}
        </div>
        <h4 className="g-h4">Theme swatches (current theme)</h4>
        <div className="g-swatches">
          {["--felt-0", "--felt-1", "--felt-2", "--accent", "--on-accent", "--accent-hover", "--accent-pressed", "--card-back", "--card-back-border", "--pot-label"].map((v) => (
            <span key={v} className="g-swatch">
              <span className="g-swatch__chip" style={{ background: `var(${v})` }} />
              <code>{v}</code>
            </span>
          ))}
        </div>
      </>
    ),
    phone: "same",
  },
  {
    id: "button",
    title: "Button",
    spec: "button.md",
    refs: [{ file: SC, crop: [40, 165, 1380, 345], caption: "button states" }],
    gaps: ["Danger hover / pressed colours: derived token in tokens.json, pending designer confirmation", "Hero size font (17) taken from the action slots spec"],
    desktop: () => (
      <>
        <div className="g-matrix">
          <span />
          {STATES.map(([l]) => (
            <span key={l} className="g-cell__label">
              {l}
            </span>
          ))}
          {(["primary", "secondary", "ghost", "danger"] as ButtonVariant[]).map((v) => (
            <Row4 key={v} variant={v} />
          ))}
        </div>
        <h4 className="g-h4">Sizes and extras</h4>
        <Grid>
          <Cell label="s · 36">
            <Button size="s">Remove</Button>
          </Cell>
          <Cell label="m · 40">
            <Button size="m">Min 100</Button>
          </Cell>
          <Cell label="selected preset">
            <Button size="m" selected>
              200
            </Button>
          </Cell>
          <Cell label="default · 44">
            <Button>Cancel</Button>
          </Cell>
          <Cell label="l · 52">
            <Button size="l" variant="primary">
              Update on next hand
            </Button>
          </Cell>
          <Cell label="xl · 56">
            <Button size="xl" variant="primary">
              Create a table
            </Button>
          </Cell>
          <Cell label="leading icon">
            <Button icon="copy">Copy invite link</Button>
          </Cell>
          <Cell label="danger + power icon">
            <Button variant="danger" icon="power">
              End session
            </Button>
          </Cell>
          <Cell label="hero · 96" wide>
            <div style={{ width: 336 }}>
              <Button size="hero96" variant="primary" block>
                Start game
              </Button>
            </div>
          </Cell>
          <Cell label="hero · 120 (action footprint)">
            <div style={{ width: 336 }}>
              <Button size="hero120" variant="primary" block>
                Sit back in <Kbd>Enter</Kbd>
              </Button>
            </div>
          </Cell>
        </Grid>
      </>
    ),
    phone: () => (
      <Grid>
        <Cell label="phone primary · l 52" wide>
          <div style={{ width: 350 }}>
            <Button size="l" variant="primary" block>
              Request seat
            </Button>
          </div>
        </Cell>
        <Cell label="xl 56" wide>
          <div style={{ width: 350 }}>
            <Button size="xl" variant="primary" block>
              Sit in seat 1
            </Button>
          </div>
        </Cell>
        <Cell label="secondary 52" wide>
          <div style={{ width: 350 }}>
            <Button size="l" block>
              Sit out next hand
            </Button>
          </div>
        </Cell>
      </Grid>
    ),
  },
  {
    id: "icon-button",
    title: "Icon button",
    spec: "icon-button.md",
    refs: [{ file: SC, crop: [40, 550, 1180, 150] }],
    desktop: () => (
      <Grid>
        <Cell label="default">
          <IconButton icon="chat" label="Chat" />
        </Cell>
        <Cell label="hover">
          <IconButton icon="chat" label="Chat" force="hover" />
        </Cell>
        <Cell label="pressed">
          <IconButton icon="chat" label="Chat" force="pressed" />
        </Cell>
        <Cell label="focus">
          <IconButton icon="chat" label="Chat" force="focus" />
        </Cell>
        <Cell label="disabled">
          <IconButton icon="chat" label="Chat" disabled />
        </Cell>
        <Cell label="selected / open">
          <IconButton icon="chat" label="Chat" selected />
        </Cell>
        <Cell label="badge">
          <IconButton icon="chat" label="Chat" badge={3} />
        </Cell>
        <Cell label="compact 36">
          <IconButton icon="copy" label="Copy" compact />
        </Cell>
      </Grid>
    ),
    phone: "same",
  },
  {
    id: "segmented",
    title: "Segmented control",
    spec: "segmented-control.md",
    refs: [{ file: SC, crop: [40, 1100, 400, 200] }],
    desktop: () => <SegmentedDemo />,
    phone: () => <SegmentedDemo phone />,
  },
  { id: "switch", title: "Switch", spec: "switch.md", refs: [{ file: SC, crop: [500, 1100, 380, 160] }], gaps: ["Off-hover track colour: derived token in tokens.json, pending designer confirmation"], desktop: () => <SwitchDemo />, phone: "same" },
  {
    id: "action-button",
    title: "Action button",
    spec: "action-button.md",
    refs: [{ file: "V1PLOTurnDesktop", crop: [940, 640, 380, 200], caption: "before: filled slots" }],
    gaps: [
      "Owner-approved 2026-12-06. Label title-xs 17/22 semibold, 72 px tall on desktop (56 on the phone); 'Check/Fold' without spaces so it fits",
      "SPEC-GAP: 'Fold, not check?' is wider than the button at any size in the type scale; that one transient label wraps to two lines",
      "Desktop slots top 64 / height 72 and time bank top 148 (layout tokens): derived, pending designer confirmation",
    ],
    desktop: () => <ActionButtonThemes />,
    phone: () => <ActionButtonThemes phone />,
  },
  {
    id: "pre-action",
    title: "Pre-action toggle",
    spec: "pre-action-toggle.md",
    refs: [
      { file: SC, crop: [40, 720, 1000, 290] },
      { file: "S6PreActionsDesktop", crop: [120, 628, 1200, 248], caption: "console" },
      { file: "S6bPreActionsBetDesktop", crop: [120, 628, 1200, 248], caption: "facing a bet" },
    ],
    desktop: () => (
      <>
        <h4 className="g-h4">States</h4>
        <div style={{ position: "relative", width: 336, height: 200 }}>
          <PreActions options={NO_BET} selected="check" force={{ id: "checkFold", state: "hover" }} />
        </div>
        <div style={{ position: "relative", width: 336, height: 160 }}>
          <PreActions options={NO_BET} selected="checkFold" force={{ id: "checkFold", state: "focus" }} />
        </div>
        <div style={{ position: "relative", width: 336, height: 160 }}>
          <PreActions options={NO_BET} selected={null} disabled />
        </div>
        <h4 className="g-h4">In the console: no bet facing (click to toggle)</h4>
        <PreActionsDemo />
        <h4 className="g-h4">Facing a bet</h4>
        <PreActionsDemo facing />
      </>
    ),
    phone: () => (
      <>
        <PreActionsDemo phone />
        <div style={{ height: 16 }} />
        <PreActionsDemo phone facing />
      </>
    ),
  },
  {
    id: "chip",
    title: "Chip",
    spec: "chip.md",
    refs: [
      { file: SC, crop: [900, 1100, 400, 120] },
      { file: "P2SettingsGameDesktop", crop: [1000, 120, 440, 120], caption: "presets" },
    ],
    desktop: () => (
      <Grid>
        <Cell label="on">
          <Chip on kind="radio">
            Classic NLH
          </Chip>
        </Cell>
        <Cell label="off">
          <Chip kind="radio">Omaha night</Chip>
        </Cell>
        <Cell label="hover">
          <Chip force="hover">Action</Chip>
        </Cell>
        <Cell label="focus">
          <Chip force="focus">Action</Chip>
        </Cell>
        <Cell label="disabled">
          <Chip disabled>Disabled</Chip>
        </Cell>
        <Cell label="rule chip on (36)">
          <Chip rule on>
            Run it twice
          </Chip>
        </Cell>
        <Cell label="rule chip off">
          <Chip rule>Bomb pots</Chip>
        </Cell>
        <Cell label="reason chips (NEW)" wide>
          <div className="g-row">
            {["Correction", "Missed payout", "Prize", "Other"].map((r, i) => (
              <Chip key={r} kind="radio" on={i === 0}>
                {r}
              </Chip>
            ))}
          </div>
        </Cell>
        <Cell label="timeline filters (NEW)" wide>
          <div className="g-row">
            {["All", "Chips", "Hands", "Seats"].map((r, i) => (
              <Chip key={r} kind="radio" on={i === 0}>
                {r}
              </Chip>
            ))}
          </div>
        </Cell>
      </Grid>
    ),
    phone: "same",
  },
  {
    id: "tag",
    title: "Tag and amount pill",
    spec: "tag.md",
    refs: [{ file: SC, crop: [1030, 1250, 260, 130] }],
    desktop: () => (
      <Grid>
        <Cell label="tag accent">
          <Tag variant="accent">Host</Tag>
        </Cell>
        <Cell label="tag accent">
          <Tag variant="accent">Co-host</Tag>
        </Cell>
        <Cell label="tag warning">
          <Tag variant="warning">Away</Tag>
        </Cell>
        <Cell label="tag neutral">
          <Tag>Guest</Tag>
        </Cell>
        <Cell label="tag neutral">
          <Tag>Muted</Tag>
        </Cell>
        <Cell label="pill win">
          <AmountPill variant="win">{signed(240)}</AmountPill>
        </Cell>
        <Cell label="pill prize">
          <AmountPill variant="prize">{signed(35)}</AmountPill>
        </Cell>
        <Cell label="pill neutral">
          <AmountPill variant="neutral">{signed(-5)}</AmountPill>
        </Cell>
        <Cell label="pill label">
          <AmountPill variant="label">Shown</AmountPill>
        </Cell>
        <Cell label="pill label">
          <AmountPill variant="label">All in</AmountPill>
        </Cell>
      </Grid>
    ),
    phone: () => (
      <Grid>
        <Cell label="phone pills (18)">
          <div className="g-row">
            <AmountPill variant="win" phone>
              +240
            </AmountPill>
            <AmountPill variant="prize" phone>
              +35
            </AmountPill>
            <AmountPill variant="neutral" phone>
              {signed(-5)}
            </AmountPill>
            <AmountPill variant="label" phone>
              Choosing
            </AmountPill>
            <AmountPill variant="label" phone>
              Done
            </AmountPill>
          </div>
        </Cell>
      </Grid>
    ),
  },
  { id: "field", title: "Field", spec: "field.md", refs: [{ file: SC, crop: [40, 1250, 980, 160] }], desktop: () => <FieldDemo />, phone: "same" },
  {
    id: "avatar",
    title: "Avatar",
    spec: "avatar.md",
    refs: [{ file: SC, crop: [40, 1480, 1340, 120] }],
    desktop: () => (
      <Grid>
        <Cell label="in · 56">
          <Avatar name="Maya" size={56} variant="in" />
        </Cell>
        <Cell label="you · 72">
          <Avatar name="Ana" size={72} variant="you" />
        </Cell>
        <Cell label="folded (seat .38)">
          <span style={{ opacity: 0.38 }}>
            <Avatar name="Maya" size={56} />
          </span>
        </Cell>
        <Cell label="away">
          <Avatar name="Maya" size={56} variant="away" />
        </Cell>
        <Cell label="pending">
          <Avatar name="Kabir" size={56} variant="pending" />
        </Cell>
        <Cell label="empty">
          <Avatar size={56} variant="empty" />
        </Cell>
        <Cell label="list 36">
          <Avatar name="Maya" size={36} />
        </Cell>
        <Cell label="row 28">
          <Avatar name="Leo" size={28} />
        </Cell>
        <Cell label="tiny 24">
          <Avatar name="Raj" size={24} />
        </Cell>
      </Grid>
    ),
    phone: () => (
      <Grid>
        <Cell label="plate 26">
          <Avatar name="Maya" size={26} variant="in" phone />
        </Cell>
        <Cell label="away 26">
          <Avatar name="Sam" size={26} variant="away" phone />
        </Cell>
        <Cell label="pending 26">
          <Avatar name="Kabir" size={26} variant="pending" phone />
        </Cell>
      </Grid>
    ),
  },
  {
    id: "playing-card",
    title: "Playing card",
    spec: "playing-card.md",
    refs: [{ file: SF, crop: [0, 1220, 1440, 400], caption: "cards" }],
    gaps: ["PLO desktop card padding not given: board-desktop padding used", "Verify-grid mini font sizes not given: scaled from the seat minis"],
    desktop: () => (
      <>
        <h4 className="g-h4">Sizes (deck follows the toolbar toggle)</h4>
        <div className="g-row g-row--end">
          {(["you-desktop", "board-desktop", "board-double-desktop", "plo-you-desktop"] as CardSize[]).map((s) => (
            <figure key={s} className="g-fig">
              <PlayingCard card="Ah" size={s} />
              <figcaption>{s}</figcaption>
            </figure>
          ))}
        </div>
        <h4 className="g-h4">Suits: two-colour and four-colour side by side</h4>
        <div className="g-row">
          <div className="g-row" data-deck="two-colour">
            {["As", "Kh", "Qd", "Jc"].map((c) => (
              <PlayingCard key={c} card={c} />
            ))}
          </div>
          <div className="g-row" data-deck="four-colour">
            {["As", "Kh", "Qd", "Jc"].map((c) => (
              <PlayingCard key={c} card={c} />
            ))}
          </div>
        </div>
        <h4 className="g-h4">Large index (preference)</h4>
        <div className="g-row">
          {["As", "Kh", "Qd", "Jc"].map((c) => (
            <PlayingCard key={c} card={c} largeIndex />
          ))}
        </div>
        <h4 className="g-h4">States</h4>
        <div className="g-row g-row--states">
          <Cell label="lifted">
            <PlayingCard card="Kh" state="lifted" />
          </Cell>
          <Cell label="used (double boards)">
            <PlayingCard card="Kh" size="board-double-desktop" state="used" />
          </Cell>
          <Cell label="unused .32">
            <PlayingCard card="9s" state="unused" />
          </Cell>
          <Cell label="rabbit">
            <PlayingCard card="7d" state="rabbit" />
          </Cell>
          <Cell label="selected to discard">
            <PlayingCard card="7c" size="you-desktop" state="discard" />
          </Cell>
          <Cell label="folded mine .45">
            <PlayingCard card="Ah" size="you-desktop" state="folded" />
          </Cell>
        </div>
        <h4 className="g-h4">Minis</h4>
        <div className="g-row g-row--end">
          <PlayingCard card="Ah" mini="seat-show-desktop" />
          <PlayingCard card="6h" mini="seat-show-desktop" />
          <PlayingCard card="Ah" mini="seat-show-4-desktop" />
          <PlayingCard card="Kc" mini="verify-desktop" />
          <span className="g-gap">SPEC-GAP</span>
        </div>
      </>
    ),
    phone: () => (
      <>
        <div className="g-row g-row--end">
          {(["you-phone", "board-phone", "plo-you-phone"] as CardSize[]).map((s) => (
            <figure key={s} className="g-fig">
              <PlayingCard card="Kh" size={s} />
              <figcaption>{s}</figcaption>
            </figure>
          ))}
        </div>
        <div className="g-row g-row--end" style={{ marginTop: 12 }}>
          <PlayingCard card="Ah" mini="seat-show-phone" />
          <PlayingCard card="Ah" mini="seat-show-4-phone" />
          <PlayingCard card="Qd" mini="board-double-phone" />
          <PlayingCard card="Qd" mini="verify-phone" />
        </div>
      </>
    ),
  },
  {
    id: "card-back",
    title: "Card back",
    spec: "card-back.md",
    refs: [
      { file: SF, crop: [40, 1450, 420, 180], caption: "backs per theme" },
      { file: "S6PreActionsDesktop", crop: [1120, 250, 260, 160] },
    ],
    gaps: ["Stripe colour: derived token in tokens.json, pending designer confirmation", "Phone fans for 3 and 4 backs are not given: scaled from desktop"],
    desktop: () => (
      <Grid>
        {[2, 3, 4].map((n) => (
          <Cell key={n} label={`${n} backs`}>
            <span style={{ position: "relative", display: "inline-block" }}>
              <Avatar name="Leo" size={56} variant="in">
                <CardBacks count={n} />
              </Avatar>
            </span>
          </Cell>
        ))}
      </Grid>
    ),
    phone: () => (
      <Grid>
        {[2, 3, 4].map((n) => (
          <Cell key={n} label={`${n} backs`}>
            <Avatar name="Leo" size={26} variant="in" phone>
              <CardBacks count={n} phone />
            </Avatar>
            {n > 2 && <span className="g-gap">SPEC-GAP</span>}
          </Cell>
        ))}
      </Grid>
    ),
  },
  {
    id: "board",
    title: "Board",
    spec: "board.md",
    refs: [
      { file: "S6PreActionsDesktop", crop: [470, 330, 500, 160], caption: "dealing" },
      { file: "H1ShowdownDesktop", crop: [470, 270, 500, 230], caption: "showdown" },
      { file: "H4RunItTwiceResultDesktop", crop: [350, 300, 700, 280], caption: "double" },
      { file: "H5RabbitHuntDesktop", crop: [470, 300, 500, 200], caption: "rabbit" },
    ],
    desktop: () => (
      <>
        <Cell label="dealing (flop + slots)" wide>
          <Board rows={[{ cards: ["Kh", "9s", "4d"] }]} />
        </Cell>
        <Cell label="showdown: lift and dim" wide>
          <Board rows={[{ cards: ["Kh", "9s", "4d", "7h", "2h"], states: { 0: "lifted", 1: "unused", 2: "unused", 3: "lifted", 4: "lifted" } }]} />
        </Cell>
        <Cell label="rabbit" wide>
          <Board rabbit rows={[{ cards: ["Kh", "9s", "4d", "7c", "Qs"], states: { 3: "rabbit", 4: "rabbit" } }]} />
        </Cell>
        <Cell label="double (run it twice): outline, no lift" wide>
          <Board
            rows={[
              { cards: ["Kh", "9s", "4d", "Kc", "2s"], label: "RUN 1", winner: "Maya · Pair of kings", states: { 0: "used", 3: "used" } },
              { cards: ["Kh", "9s", "4d", "Jh", "Th"], label: "RUN 2", winner: "You · Straight" },
            ]}
          />
        </Cell>
      </>
    ),
    phone: () => (
      <>
        <Cell label="single" wide>
          <Board phone rows={[{ cards: ["Kh", "9s", "4d"] }]} />
        </Cell>
        <Cell label="rabbit" wide>
          <Board phone rabbit rows={[{ cards: ["Kh", "9s", "4d", "7c", "Qs"], states: { 3: "rabbit", 4: "rabbit" } }]} />
        </Cell>
        <Cell label="double" wide>
          <Board
            phone
            rows={[
              { cards: ["Kh", "9s", "4d", "Kc", "2s"], tag: "R1", states: { 0: "used", 3: "used" } },
              { cards: ["Kh", "9s", "4d", "Jh", "Th"], tag: "R2" },
            ]}
          />
        </Cell>
      </>
    ),
  },
  {
    id: "table",
    title: "Table (rail, felt, front edge)",
    spec: "table.md",
    refs: [
      { file: "S6PreActionsDesktop", caption: "desktop frame" },
      { file: "S6PreActionsPhone", caption: "phone frame" },
    ],
    gaps: ["Front-edge highlight and shadow colours: derived token in tokens.json, pending designer confirmation"],
    desktop: () => (
      <Stage w={1440} h={640} scale={0.5}>
        <TableFelt />
        <Pot label="Pot" amount={60} style={{ position: "absolute", left: 720, top: 296, transform: "translate(-50%, -50%)" }} />
        <div style={{ position: "absolute", left: 490, top: 356 }}>
          <Board rows={[{ cards: ["Kh", "9s", "4d"] }]} />
        </div>
      </Stage>
    ),
    phone: () => (
      <Stage w={390} h={490} scale={0.8}>
        <TableFelt phone />
        <Pot phone label="Pot" amount={60} style={{ position: "absolute", left: 195, top: 276, transform: "translate(-50%, -50%)" }} />
        <div style={{ position: "absolute", left: 33, top: 356 }}>
          <Board phone rows={[{ cards: ["Kh", "9s", "4d"] }]} />
        </div>
      </Stage>
    ),
  },
  {
    id: "seat",
    title: "Seat (desktop)",
    spec: "seat.md",
    refs: [{ file: SC, crop: [40, 1480, 1360, 260], caption: "seat states" }],
    gaps: ["Reaction bubble anchor: spec gives (centre.x+40, centre.y−34); drawn as the bubble's centre"],
    desktop: () => (
      <div className="g-seats">
        <Cell label="in">
          <Seat state="in" name="Maya" stack={356} backs={2} />
        </Cell>
        <Cell label="acting 18 s">
          <Seat state="acting" name="Maya" stack={356} backs={2} secondsLeft={18} totalSeconds={30} />
        </Cell>
        <Cell label="acting ≤ 5 s (warning)">
          <Seat state="acting" name="Maya" stack={356} backs={2} secondsLeft={4} totalSeconds={30} />
        </Cell>
        <Cell label="acting, paused">
          <Seat state="acting" name="Maya" stack={356} backs={2} secondsLeft={12} totalSeconds={30} paused />
        </Cell>
        <Cell label="folded .38">
          <Seat state="folded" name="Maya" stack={356} />
        </Cell>
        <Cell label="away">
          <Seat state="away" name="Maya" stack={356} />
        </Cell>
        <Cell label="empty (button)">
          <Seat state="empty" seatNumber={6} />
        </Cell>
        <Cell label="pending">
          <Seat state="pending" name="Kabir" />
        </Cell>
        <Cell label="wait (between hands)">
          <Seat state="wait" name="Theo" stack={530} />
        </Cell>
        <Cell label="winner, cards shown">
          <Seat state="showdown" name="Maya" stack={356} cards={["Ah", "6h"]} result="win" used={[0, 1]} pill={{ text: "+240", variant: "win" }} />
        </Cell>
        <Cell label="shown">
          <Seat state="showdown" name="Leo" stack={265} cards={["Kc", "Qc"]} result="show" pill={{ text: "Shown", variant: "label" }} />
        </Cell>
        <Cell label="lost .6">
          <Seat state="showdown" name="Raj" stack={702} cards={["9d", "9c"]} result="lose" />
        </Cell>
        <Cell label="Omaha shown (4)">
          <Seat state="showdown" name="Maya" stack={356} cards={["Ah", "Kh", "Qs", "Jd"]} result="win" used={[0, 1]} pill={{ text: "+180", variant: "win" }} />
        </Cell>
        <Cell label="dealer">
          <Seat state="in" name="Ollie" stack={150} backs={2} dealer />
        </Cell>
        <Cell label="Pineapple: 3 backs, Choosing">
          <Seat state="in" name="Leo" stack={265} backs={3} pill={{ text: "Choosing", variant: "label" }} />
        </Cell>
        <Cell label="reaction">
          <Seat state="in" name="Priya" stack={96} backs={2} reaction={{ emoji: "tears-of-joy", label: "😂" }} />
        </Cell>
        <Cell label="bounty payer">
          <Seat state="folded" name="Sam" stack={240} pill={{ text: signed(-5), variant: "neutral" }} />
        </Cell>
      </div>
    ),
  },
  {
    id: "seat-plate",
    title: "Seat plate (phone)",
    spec: "seat-plate.md",
    refs: [
      { file: "S6PreActionsPhone", crop: [0, 80, 390, 400] },
      { file: "H1ShowdownPhone", crop: [0, 60, 390, 300], caption: "show-down" },
    ],
    desktop: () => <p className="g-note">Phone only: switch the view to Phone or Both.</p>,
    phone: () => (
      <div className="g-plates">
        <Cell label="in">
          <SeatPlate state="in" name="Leo" stack={265} backs={2} />
        </Cell>
        <Cell label="acting">
          <SeatPlate state="acting" name="Maya" stack={356} backs={2} secondsLeft={18} />
        </Cell>
        <Cell label="warning">
          <SeatPlate state="acting" name="Maya" stack={356} backs={2} secondsLeft={4} />
        </Cell>
        <Cell label="folded">
          <SeatPlate state="folded" name="Priya" stack={96} />
        </Cell>
        <Cell label="away">
          <SeatPlate state="away" name="Sam" stack={240} />
        </Cell>
        <Cell label="empty">
          <SeatPlate state="empty" seatNumber={4} />
        </Cell>
        <Cell label="pending">
          <SeatPlate state="pending" name="Kabir" />
        </Cell>
        <Cell label="selected (request)">
          <SeatPlate state="empty" seatNumber={4} selected />
        </Cell>
        <Cell label="winner">
          <SeatPlate state="showdown" name="Maya" stack={356} cards={["Ah", "6h"]} result="win" used={[0, 1]} pill={{ text: "+240", variant: "win" }} />
        </Cell>
        <Cell label="dealer">
          <SeatPlate state="in" name="Ollie" stack={150} dealer backs={2} />
        </Cell>
        <Cell label="reaction">
          <SeatPlate state="in" name="Raj" stack={702} backs={2} reaction={{ emoji: "fire", label: "🔥" }} />
        </Cell>
      </div>
    ),
  },
  {
    id: "dealer",
    title: "Dealer button, bet chip, chips to winner",
    spec: "bet-chip.md",
    refs: [
      { file: "S6bPreActionsBetDesktop", crop: [300, 140, 840, 300], caption: "bet pills" },
      { file: "H1ShowdownDesktop", crop: [560, 90, 400, 260], caption: "chips to winner" },
    ],
    desktop: () => (
      <Grid>
        <Cell label="dealer 24">
          <DealerButton />
        </Cell>
        <Cell label="bet pill">
          <BetChip amount={20} />
        </Cell>
        <Cell label="chips to winner (static frame)" wide>
          <div className="g-felt-box" style={{ width: 280, height: 160 }}>
            <ChipTrail from={[40, 140]} to={[240, 20]} />
          </div>
        </Cell>
        <Cell label="animated (reload)" wide>
          <AnimatedTrail />
        </Cell>
      </Grid>
    ),
    phone: () => (
      <Grid>
        <Cell label="dealer 20">
          <DealerButton phone />
        </Cell>
        <Cell label="bet pill phone">
          <BetChip amount={20} phone />
        </Cell>
        <Cell label="trail phone" wide>
          <div className="g-felt-box" style={{ width: 200, height: 120 }}>
            <ChipTrail phone from={[30, 100]} to={[170, 20]} />
          </div>
        </Cell>
      </Grid>
    ),
  },
  {
    id: "pot",
    title: "Pot and result",
    spec: "pot.md",
    refs: [
      { file: "S6PreActionsDesktop", crop: [560, 240, 320, 110], caption: "pot" },
      { file: "H1ShowdownDesktop", crop: [520, 260, 400, 110], caption: "result" },
      { file: "H2SplitPotDesktop", crop: [470, 260, 500, 110], caption: "split" },
    ],
    desktop: () => (
      <div className="g-felt-box g-row" style={{ padding: 24, gap: 48 }}>
        <Pot label="Pot" amount={60} />
        <Pot label="Pot · 356 per run" amount={712} />
        <Pot label="Bomb pot" amount={70} />
        <Pot tone="win" label="Maya wins" amount={240} hand="Flush, ace high" />
        <Pot tone="win" label="Split pot · 2 ways" amount="150 / 150" hand="Straight, king high" />
        <Pot tone="prize" label="Bad beat jackpot" amount="1,200" />
      </div>
    ),
    phone: () => (
      <div className="g-felt-box g-row" style={{ padding: 16, gap: 24, flexWrap: "wrap" }}>
        <Pot phone label="Pot" amount={60} />
        <Pot phone tone="win" label="Maya wins" amount={240} hand="Flush, ace high" />
      </div>
    ),
  },
  {
    id: "timer",
    title: "Timers (ring, pill, bar, vote ring)",
    spec: "timer.md",
    refs: [
      { file: "S6PreActionsDesktop", crop: [740, 60, 220, 180], caption: "seat ring + pill" },
      { file: "H3RunItTwiceVoteDesktop", crop: [120, 628, 1200, 248], caption: "vote ring" },
    ],
    desktop: () => (
      <Grid>
        <Cell label="ring 18/30">
          <span style={{ position: "relative", display: "inline-grid", width: 56, height: 56, margin: 8 }}>
            <TimerRing seconds={18} total={30} />
            <Avatar name="Maya" size={56} variant="acting" />
          </span>
        </Cell>
        <Cell label="ring warning">
          <span style={{ position: "relative", display: "inline-grid", width: 56, height: 56, margin: 8 }}>
            <TimerRing seconds={4} total={30} />
            <Avatar name="Maya" size={56} variant="acting" />
          </span>
        </Cell>
        <Cell label="pill">
          <TimerPill seconds={18} />
        </Cell>
        <Cell label="pill warning (pulse)">
          <TimerPill seconds={4} />
        </Cell>
        <Cell label="vote ring">
          <VoteRing seconds={8} total={10} />
        </Cell>
        <Cell label="vote ring warning">
          <VoteRing seconds={3} total={10} />
        </Cell>
        <Cell label="console bar" wide>
          <div className="g-bar-box">
            <TimerBar seconds={12} total={20} />
          </div>
        </Cell>
      </Grid>
    ),
    phone: () => (
      <Grid>
        <Cell label="phone pill">
          <TimerPill seconds={18} phone />
        </Cell>
        <Cell label="phone pill warning">
          <TimerPill seconds={4} phone />
        </Cell>
      </Grid>
    ),
  },
  {
    id: "console",
    title: "Console",
    spec: "console.md",
    refs: [
      { file: "S6PreActionsDesktop", crop: [120, 628, 1200, 248], caption: "waiting" },
      { file: "S4WaitingHostDesktop", crop: [120, 628, 1200, 248], caption: "waiting room" },
      { file: "E4SittingOutDesktop", crop: [120, 628, 1200, 248], caption: "sitting out" },
      { file: "S1ViewingDesktop", crop: [120, 628, 1200, 248], caption: "viewing" },
    ],
    desktop: () => (
      <div className="g-zoomable g-stack">
        <Cell label="between hands" wide>
          <Console left={<YouBlock avatar={<Avatar name="Ana" size={72} variant="you" />} who="You" stack={436} seat="Seat 1" />} mid={<ConsoleStatus kicker="Between hands" title="Next hand in 0:04" />} />
        </Cell>
        <Cell label="viewing" wide>
          <Console
            left={<YouBlock avatar={<Avatar size={72} variant="empty" />} who="Seat 1" note="Open" tone="accent" />}
            mid={<ConsoleStatus title="You're watching" line={<>Pick an open seat to join. The host approves every seat. Hole cards stay hidden until you're dealt in.<br /><span className="num">6 of 9 seated · min 100</span></>} />}
            right={
              <div style={{ paddingTop: 26 }}>
                <Button size="xl" variant="primary" block>
                  Sit in seat 1
                </Button>
                {/* Sign-in prompt is DEFERRED (NEW-FUNCTIONALITY.md): the guest line shows without the link. */}
                <ConsoleFootnote>You're playing as a guest.</ConsoleFootnote>
              </div>
            }
          />
        </Cell>
        <Cell label="waiting room (host)" wide>
          <Console
            left={<YouBlock avatar={<Avatar name="Ana" size={72} variant="you" />} who="You · host" stack={200} seat="Seat 1" />}
            mid={
              <div className="c-status">
                <span className="c-status__title">Invite your table</span>
                <Field label="Invite link" hideLabel icon="link" readOnly value="vegas.gg/t/friday-night" trailing={<Button icon="copy">Copy</Button>} />
                <span className="c-status__line">Anyone with the link can watch and request a seat. You approve each one.</span>
              </div>
            }
            right={
              <div style={{ paddingTop: 26, display: "grid", gap: 8 }}>
                <Button size="hero96" variant="primary" block>
                  <span style={{ display: "grid", justifyItems: "center", gap: 6 }}>
                    <Icon name="play" size={18} />
                    Start game
                  </span>
                </Button>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  <Button icon="shuffle">Shuffle seats</Button>
                  <Button icon="settings">Settings</Button>
                </div>
                <ConsoleFootnote>5 seated · needs 2 to start</ConsoleFootnote>
              </div>
            }
          />
        </Cell>
        <Cell label="waiting room (guest)" wide>
          <Console
            left={<YouBlock avatar={<Avatar name="Leo" size={72} variant="you" />} who="You" stack={200} seat="Seat 4" />}
            mid={<ConsoleStatus title="Waiting for Maya to start" line="You're seated. The game starts when the host is ready." />}
            right={
              <div style={{ paddingTop: 26, display: "grid", gap: 8 }}>
                <Button size="l" block>
                  Change buy-in
                </Button>
                <Button size="l" variant="ghost" block icon="door">
                  Stand up
                </Button>
              </div>
            }
          />
        </Cell>
        <Cell label="after hand" wide>
          <Console
            left={<HandPanel cards={["Ah", "Kc"]} stack={412} label="Pair of kings" sub="Ace kicker" />}
            mid={<ConsoleStatus title="Maya wins 240" line="Flush, ace high beats your pair of kings." />}
            right={
              <div style={{ paddingTop: 26, display: "grid", gap: 12 }}>
                <ConsoleStatus kicker="Next hand" title="" time="0:04" />
                <div style={{ marginTop: 56 }}>
                  <Button size="l" block>
                    Sit out next hand
                  </Button>
                </div>
              </div>
            }
          />
        </Cell>
        <Cell label="sitting out" wide>
          <Console
            left={<YouBlock avatar={<Avatar name="Ana" size={72} variant="away" />} who="You" stack={436} note="Sitting out" tone="warning" />}
            mid={<ConsoleStatus kicker="Away" title="You're sitting out" line="You timed out twice in a row, so you were sat out. Your seat and stack are safe. You're not dealt in until you come back." />}
            right={
              <div style={{ paddingTop: 26 }}>
                <Button size="hero120" variant="primary" block>
                  <span style={{ display: "grid", justifyItems: "center", gap: 10 }}>
                    Sit back in <Kbd>Enter</Kbd>
                  </span>
                </Button>
                <ConsoleFootnote>You'll be dealt in from the next hand.</ConsoleFootnote>
              </div>
            }
          />
        </Cell>
        <Cell label="dimmed (paused / reconnecting)" wide>
          <Console dimmed left={<HandPanel cards={["Ah", "Kc"]} stack={436} label="Pair of kings" />} right={<PreActions options={NO_BET} selected="checkFold" disabled />} />
        </Cell>
      </div>
    ),
    phone: () => (
      <>
        <Console phone>
          <HandPanel phone cards={["Ah", "Kc"]} stack={412} label="Pair of kings" sub="Ace kicker" />
          <div style={{ position: "absolute", left: 16, top: 120, right: 16 }}>
            <ConsoleStatus title="Maya wins 240" line="Flush, ace high beats your pair of kings." />
          </div>
          <div style={{ position: "absolute", left: 16, right: 16, top: 250 }}>
            <Button size="l" block>
              Sit out next hand
            </Button>
          </div>
        </Console>
        <div style={{ height: 12 }} />
        <Console phone dimmed>
          <HandPanel phone cards={["Ah", "Kc"]} stack={436} label="Pair of kings" />
          <PreActions phone options={NO_BET} selected="checkFold" disabled />
        </Console>
      </>
    ),
  },
  {
    id: "hand-panel",
    title: "Hand panel",
    spec: "hand-panel.md",
    refs: [
      { file: "S6PreActionsDesktop", crop: [120, 628, 420, 248] },
      { file: "V1PLOTurnDesktop", crop: [120, 628, 420, 248], caption: "4 cards" },
      { file: "V4DoubleBoardOmahaDesktop", crop: [120, 628, 420, 248], caption: "double board" },
    ],
    gaps: ["Own hand label shows made-hand names only (RQ-65): the references' board-relative label becomes 'Pair of kings'", "Best hand during play (owner-approved option B, 2026-12-06): the ranking badge and the 'best' card state; the last three desktop boxes and the last two phone boxes"],
    desktop: () => (
      <div className="g-row g-row--wrap">
        <div className="g-hand-box">
          <HandPanel cards={["Ah", "Kc"]} stack={436} label="Pair of kings" sub="Ace kicker" />
        </div>
        <div className="g-hand-box">
          <HandPanel cards={["Ah", "Kh", "Qs", "Jd"]} stack={436} label="Two pair" sub="Aces and kings" pill={{ text: "+180", variant: "win" }} />
        </div>
        <div className="g-hand-box">
          <HandPanel cards={["Ah", "Kh", "Qs", "Jd"]} stack={436} boards={["Pair of eights", "Flush, ace high"]} />
        </div>
        <div className="g-hand-box">
          <HandPanel cards={["Ah", "Kc"]} stack={412} label="Pair of kings" cardStates={{ 1: "lifted" }} />
        </div>
        <div className="g-hand-box">
          <HandPanel cards={["Ah", "Kc"]} stack={436} folded />
        </div>
        <div className="g-hand-box">
          <HandPanel cards={["Ks", "9d"]} stack={436} best={[{ rank: "Two pair", detail: "Kings and nines" }]} cardStates={{ 0: "best", 1: "best" }} />
        </div>
        <div className="g-hand-box">
          <HandPanel cards={["Ah", "Kh", "Qs", "Jd"]} stack={436} best={[{ rank: "Flush", detail: "Ace high" }]} cardStates={{ 0: "best", 1: "best" }} />
        </div>
        <div className="g-hand-box">
          <HandPanel cards={["Ah", "Ad", "Kc", "Qc"]} stack={436} best={[{ tag: "B1", rank: "Three of a kind", detail: "Aces" }, { tag: "B2", rank: "Flush", detail: "King high" }]} cardStates={{ 0: "best", 1: "best", 2: "best", 3: "best" }} />
        </div>
      </div>
    ),
    phone: () => (
      <div style={{ display: "grid", gap: 12 }}>
        <div className="g-hand-box g-hand-box--phone">
          <HandPanel phone cards={["Ah", "Kc"]} stack={436} label="Pair of kings" sub="Ace kicker" />
        </div>
        <div className="g-hand-box g-hand-box--phone">
          <HandPanel phone cards={["Ah", "Kh", "Qs", "Jd"]} stack={436} boards={["Pair of eights", "Flush"]} />
        </div>
        <div className="g-hand-box g-hand-box--phone">
          <HandPanel phone cards={["Ah", "Th"]} stack={436} best={[{ rank: "Flush", detail: "Ace high" }]} cardStates={{ 0: "best", 1: "best" }} />
        </div>
        <div className="g-hand-box g-hand-box--phone">
          <HandPanel phone cards={["Ah", "Ad", "Kc", "Qc"]} stack={436} best={[{ tag: "B1", rank: "Three of a kind" }, { tag: "B2", rank: "Flush" }]} cardStates={{ 0: "best", 1: "best", 2: "best", 3: "best" }} />
        </div>
      </div>
    ),
  },
  {
    id: "action-panel",
    title: "Action panel (your turn)",
    spec: "action-panel.md",
    refs: [
      { file: "V1PLOTurnDesktop", crop: [120, 628, 1200, 248], caption: "PLO" },
      { file: "V1bPLOAllInDesktop", crop: [120, 628, 1200, 248], caption: "PLO short stack" },
      { file: "V1PLOTurnPhone", crop: [0, 480, 390, 364], caption: "phone" },
    ],
    gaps: ["Slider under-stroke, track and highlight colours: derived token in tokens.json, pending designer confirmation"],
    desktop: () => (
      <>
        <Cell label="NLH (drag the slider)" wide>
          <ActionDemo />
        </Cell>
        <Cell label="PLO · pot limit" wide>
          <ActionDemo plo />
        </Cell>
        <Cell label="PLO · stack below the pot max" wide>
          <ActionDemo plo short />
        </Cell>
      </>
    ),
    phone: () => <ActionDemo phone plo />,
  },
  {
    id: "header",
    title: "Header",
    spec: "header.md",
    refs: [
      { file: "S6PreActionsDesktop", crop: [0, 0, 1440, 60] },
      { file: "H7BombPotDesktop", crop: [0, 0, 1440, 60], caption: "bomb pot pill" },
      { file: "S3bHostApprovalCollapsedPhone", crop: [0, 0, 390, 56], caption: "phone badge" },
    ],
    desktop: () => (
      <div className="g-zoomable g-zoomable--wide" style={{ display: "grid", gap: 12, width: 1440 }}>
        <Header
          tableName="Friday Night"
          game="NLH 1/2"
          pills={[{ kind: "level", text: <>Level 2 · 2/4 in <span className="num">8:12</span></> }]}
          tools={[
            { icon: "ledger", label: "Ledger" },
            { icon: "log", label: "Hand log" },
            { icon: "smile", label: "Reactions" },
            { icon: "chat", label: "Chat", badge: 2 },
          ]}
          menu={{ icon: "more", label: "Menu" }}
        />
        <Header
          tableName="Friday Night"
          game="NLH 1/2"
          pills={[
            { kind: "watching", text: "Watching" },
            { kind: "bomb", text: "Bomb pot · double board" },
            { kind: "high-hand", text: "High hand: Theo · Four nines" },
            { kind: "jackpot", text: <>Jackpot <span className="num">1,200</span></> },
            { kind: "requests", text: "2 requests" },
          ]}
          tools={[
            { icon: "ledger", label: "Ledger" },
            { icon: "log", label: "Hand log" },
            { icon: "smile", label: "Reactions", selected: true },
            { icon: "chat", label: "Chat" },
          ]}
          menu={{ icon: "more", label: "Menu" }}
        />
        <Header tableName="Friday Night" game="NLH 1/2" pills={[{ kind: "not-started", text: "Not started" }, { kind: "sitting-out", text: "Sitting out" }]} tools={[{ icon: "chat", label: "Chat" }]} menu={{ icon: "more", label: "Menu" }} />
      </div>
    ),
    phone: () => (
      <div style={{ display: "grid", gap: 8, width: 390 }}>
        <Header phone tableName="Friday Night" game="NLH 1/2" sub="NLH 1/2 · 2/4 in 8:12" menu={{ icon: "menu", label: "Menu" }} tools={[{ icon: "smile", label: "Reactions" }, { icon: "chat", label: "Chat", badge: 1 }]} />
        <Header phone tableName="Friday Night" game="NLH 1/2" badge={{ text: "1 seat request" }} menu={{ icon: "menu", label: "Menu" }} tools={[{ icon: "smile", label: "Reactions" }, { icon: "chat", label: "Chat" }]} />
        <Header phone tableName="Friday Night" game="NLH 1/2" tools={[]} toast={<Toast kind="success" phone>Invite link copied</Toast>} />
      </div>
    ),
  },
  {
    id: "drawer",
    title: "Drawer (desktop)",
    spec: "drawer.md",
    refs: [
      { file: "P2SettingsGameDesktop", crop: [1000, 0, 440, 900], caption: "settings" },
      { file: "P7LedgerDesktop", crop: [1000, 0, 440, 900], caption: "ledger" },
    ],
    desktop: () => (
      <div className="g-row g-row--wrap">
        <DrawerDemo footer="settings" />
        <DrawerDemo footer="ledger" />
        <DrawerDemo footer="none" />
      </div>
    ),
  },
  {
    id: "sheet",
    title: "Sheet (phone)",
    spec: "sheet.md",
    refs: [
      { file: "P2SettingsGamePhone", caption: "full" },
      { file: "P13AddChipsPhone", caption: "dialog" },
      { file: "P12ReactionsPhone", caption: "tray" },
    ],
    desktop: () => <p className="g-note">Phone only: switch the view to Phone or Both.</p>,
    phone: () => (
      <div style={{ display: "grid", gap: 12 }}>
        <div className="g-frame" style={{ width: 390, height: 520 }}>
          <Sheet contained title="Game settings" sub="Host only" onClose={() => {}} top={40} tabs={{ options: [{ value: "players", label: "Players" }, { value: "game", label: "Game" }, { value: "prefs", label: "Preferences" }], value: "game" }} footer={<Button variant="primary" size="l" block>Update on next hand</Button>}>
            <SettingsRows />
          </Sheet>
        </div>
        <div className="g-frame" style={{ width: 390, height: 420 }}>
          <Sheet
            contained
            variant="dialog"
            top={90}
            title="Add chips"
            footer={
              <>
                <Button size="l">Cancel</Button>
                <Button size="l" variant="primary">
                  Add 200
                </Button>
              </>
            }
          >
            <Field label="Amount" size="large" numeric defaultValue="200" hint="New stack 636 · added before the next hand" />
          </Sheet>
        </div>
        <div className="g-frame" style={{ width: 390, height: 300 }}>
          <Sheet contained variant="tray" top={40} title="Reactions">
            <ReactionTray />
          </Sheet>
        </div>
      </div>
    ),
  },
  {
    id: "dialog",
    title: "Dialog (desktop)",
    spec: "dialog.md",
    refs: [
      { file: "P6EditStackDesktop", caption: "default" },
      { file: "P14EndSessionDesktop", caption: "alertdialog" },
      { file: "H9JackpotDesktop", caption: "prize" },
    ],
    desktop: () => (
      <div className="g-row g-row--wrap">
        <div className="g-frame" style={{ width: 520, height: 360 }}>
          <Dialog
            contained
            title="Edit stack · Leo"
            onClose={() => {}}
            footer={
              <>
                <Button>Cancel</Button>
                <Button variant="primary">Save</Button>
              </>
            }
          >
            <Field label="New stack" size="large" numeric defaultValue="250" hint="Logged with your name; applies before the next hand." />
          </Dialog>
        </div>
        <div className="g-frame" style={{ width: 520, height: 300 }}>
          <Dialog
            contained
            variant="alert"
            title="End the session?"
            footer={
              <>
                <Button>Keep playing</Button>
                <Button variant="danger" icon="power">
                  End session
                </Button>
              </>
            }
          >
            <p className="g-p">The current hand finishes first. Then everyone sees the final ledger and settle-up.</p>
          </Dialog>
        </div>
        <div className="g-frame" style={{ width: 600, height: 620 }}>
          <Dialog contained variant="prize" title="Bad beat jackpot" hideTitle width={520}>
            <JackpotContent
              amount={1200}
              countdown="0:08"
              rows={[
                { name: "Theo · Four fours", role: "Lost the hand · 50%", amount: 600, cards: ["4s", "4h"] },
                { name: "Maya · Straight flush", role: "Won the hand · 25%", amount: 300, cards: ["Qh", "Kh"] },
                { name: "Table share", role: "6 players dealt in · 50 each", amount: 300 },
              ]}
            />
          </Dialog>
        </div>
      </div>
    ),
  },
  {
    id: "float",
    title: "Float panel, docked panel, rail",
    spec: "float-panel.md",
    refs: [
      { file: "P11ChatDesktop", crop: [1000, 60, 440, 580], caption: "float" },
      { file: "P11bChatCollapsedDesktop", crop: [1340, 60, 100, 200], caption: "rail" },
      { file: "P11cChatDockedDesktop", crop: [1540, 0, 380, 1080], caption: "docked" },
    ],
    desktop: () => (
      <div className="g-row g-row--wrap g-row--start">
        <FloatPanel mode="float" title="Chat" onClose={() => {}} footer={<Composer value="" />}>
          <ul className="g-ul">
            <SystemLine>Maya made Leo a co-host</SystemLine>
            <ChatBubble name="Leo" text="nice river" time="22:41" />
            <ChatBubble name="Ana" text="thanks 😅" time="22:41" mine />
          </ul>
        </FloatPanel>
        <PanelRail icon="chat" label="Chat" unread={3} />
        <div style={{ height: 548, display: "flex" }}>
          <FloatPanel mode="docked" title="Hand log" sub="Updates live" onClose={() => {}} footer={<Button icon="download" block disabled>Download hands</Button>}>
            <LiveLogNote>The live log is on: everyone at this table can read it.</LiveLogNote>
          </FloatPanel>
        </div>
      </div>
    ),
  },
  {
    id: "menu",
    title: "Menu and row menu",
    spec: "menu.md",
    refs: [
      { file: "P1MenuDesktop", crop: [1100, 50, 340, 700], caption: "menu" },
      { file: "P5PlayersDesktop", crop: [1000, 0, 440, 900], caption: "row menu" },
    ],
    desktop: () => (
      <div className="g-row g-row--start g-row--wrap">
        <div className="g-panel-bg">
          <Menu
            label="Menu"
            head={{ name: "Friday Night", sub: "You · host · 2h 14m" }}
            items={[
              { id: "s", label: "Game settings", icon: "settings" },
              { id: "p", label: "Players", icon: "user", trailing: <Tag variant="accent">1 request</Tag> },
              { id: "a", label: "Add chips", icon: "plus", divider: true },
              { id: "o", label: "Sit out next hand", icon: "clock", trailing: <Switch checked={false} label="Sit out next hand" /> },
              { id: "u", label: "Stand up", icon: "door" },
              { id: "c", label: "Copy invite link", icon: "link", divider: true },
              { id: "v", label: "Verify shuffle", icon: "shield", sub: "Verifiable when the session ends", disabled: true },
              { id: "z", label: "Pause game", icon: "pause", divider: true },
              { id: "e", label: "End session", icon: "power", danger: true, divider: true },
            ]}
          />
        </div>
        <Menu
          row
          label="Actions for Leo"
          items={[
            { id: "e", label: "Edit stack", icon: "edit" },
            { id: "c", label: "Make co-host", icon: "crown" },
            { id: "a", label: "Mark away", icon: "clock" },
            { id: "m", label: "Mute in chat", icon: "mute" },
            { id: "r", label: "Remove from table", icon: "trash", danger: true, divider: true },
          ]}
        />
      </div>
    ),
    phone: "same",
  },
  {
    id: "toast",
    title: "Toast",
    spec: "toast.md",
    refs: [
      { file: SC, crop: [40, 1770, 1220, 104] },
      { file: "E3ToastsDesktop", crop: [0, 50, 360, 260] },
    ],
    gaps: ["Success / warning / error disc tints: derived token in tokens.json, pending designer confirmation"],
    desktop: () => (
      <Grid>
        <Toast kind="success">Invite link copied</Toast>
        <Toast kind="info">Blinds go up to 3/6 next hand</Toast>
        <Toast kind="warning">One more timeout and you sit out</Toast>
        <Toast kind="error" action={{ label: "Retry" }} onDismiss={() => {}}>
          Message didn't send
        </Toast>
      </Grid>
    ),
    phone: () => (
      <div style={{ display: "grid", gap: 8 }}>
        <Toast kind="success" phone>
          Invite link copied
        </Toast>
        <Toast kind="error" phone action={{ label: "Retry" }} onDismiss={() => {}}>
          Message didn't send
        </Toast>
      </div>
    ),
  },
  {
    id: "banner",
    title: "Banners",
    spec: "banner.md",
    refs: [
      { file: "S8ReconnectingDesktop", crop: [0, 50, 400, 100], caption: "reconnecting" },
      { file: "P10bActionBannerPhone", crop: [0, 40, 390, 80], caption: "action banner" },
      { file: "P10HandLogOnDesktop", crop: [1560, 60, 360, 100], caption: "live-log note" },
    ],
    desktop: () => (
      <div style={{ display: "grid", gap: 16, justifyItems: "start" }}>
        <ReconnectingBanner />
        <ActionBanner name="Leo" text="checks" />
        <div style={{ width: 360 }}>
          <LiveLogNote>The live log is on: everyone at this table can read it.</LiveLogNote>
        </div>
      </div>
    ),
    phone: () => (
      <div style={{ display: "grid", gap: 12, justifyItems: "center" }}>
        <ReconnectingBanner phone />
        <ActionBanner phone name="Leo" text="checks" />
      </div>
    ),
  },
  {
    id: "notice",
    title: "Notice cards",
    spec: "notice-card.md",
    refs: [
      { file: "S3HostApprovalDesktop", crop: [1130, 60, 310, 260], caption: "approval" },
      { file: "S7PausedDesktop", crop: [500, 250, 440, 400], caption: "paused" },
      { file: "H10HighHandDesktop", crop: [1130, 60, 310, 160], caption: "high hand" },
      { file: "S3HostApprovalPhone", crop: [0, 680, 390, 150], caption: "phone approval" },
    ],
    gaps: ["Added-chips approval (RQ-69) reuses the seat-approval card: not drawn in the design"],
    desktop: () => (
      <div className="g-row g-row--start g-row--wrap">
        <ApprovalCard name="Kabir" seat={4} buyIn={200} more={1} onEdit={() => {}} />
        <div>
          <ApprovalCard kind="chips" name="Leo" buyIn={200} />
          <span className="g-gap">SPEC-GAP</span>
        </div>
        <PausedCard ago="2:14" byYou canResume />
        <PausedCard ago="2:14" byYou={false} canResume={false} />
        <HighHandCard holder="Theo" hand="Four nines" />
      </div>
    ),
    phone: () => (
      <div style={{ display: "grid", gap: 12 }}>
        <ApprovalCard phone name="Kabir" seat={4} buyIn={200} onCollapse={() => {}} onEdit={() => {}} />
        <PausedCard phone ago="2:14" byYou canResume />
        <HighHandCard phone holder="Theo" hand="Four nines" />
      </div>
    ),
  },
  {
    id: "seat-request",
    title: "Seat request",
    spec: "seat-request.md",
    refs: [
      { file: "S2SeatRequestDesktop", crop: [100, 150, 560, 560] },
      { file: "S2SeatRequestPhone", crop: [0, 380, 390, 464] },
    ],
    desktop: () => <SeatRequestDemo />,
    phone: () => <SeatRequestDemo phone />,
  },
  {
    id: "reactions",
    title: "Reactions and emoji",
    spec: "reactions.md",
    refs: [{ file: "P12ReactionsDesktop", crop: [860, 50, 480, 260] }],
    gaps: ["Reaction rate limit is a product decision (spec SPEC-GAP): the existing 2 s cooldown is kept"],
    desktop: () => (
      <>
        <ReactionTray />
        <h4 className="g-h4">Emoji (Fluent Flat, MIT) · tray 30 / bubble 28 / inline 18</h4>
        <div className="g-row">
          {(Object.keys(EMOJI) as EmojiName[]).map((e) => (
            <figure key={e} className="g-fig">
              <Emoji name={e} size={30} />
              <figcaption>{EMOJI[e]}</figcaption>
            </figure>
          ))}
        </div>
        <p className="g-p">
          Inline in chat: pizza <Emoji name="pizza" size={18} inline /> tonight?
        </p>
      </>
    ),
    phone: () => <ReactionTray />,
  },
  {
    id: "ledger",
    title: "Ledger: stat tiles, table, timeline, settle rows",
    spec: "ledger-table.md",
    refs: [
      { file: "P7LedgerDesktop", crop: [1000, 60, 440, 700], caption: "players" },
      { file: "P8LedgerTimelineDesktop", crop: [1000, 60, 440, 700], caption: "timeline" },
      { file: "P9SettleUpDesktop", crop: [1000, 60, 440, 700], caption: "settle up" },
    ],
    gaps: ["Settle-up says 'greedy'; ours finds the exact minimum for up to 12 players (never more transfers)"],
    desktop: () => <LedgerDemo />,
    phone: () => <LedgerDemo />,
  },
  {
    id: "log",
    title: "Hand log entries",
    spec: "log.md",
    refs: [
      { file: "P10HandLogOffDesktop", crop: [1010, 66, 420, 560], caption: "off" },
      { file: "P10HandLogOnDesktop", crop: [1540, 60, 380, 1020], caption: "on" },
    ],
    desktop: () => <LogDemo />,
    phone: () => <LogDemo />,
  },
  {
    id: "chat",
    title: "Chat",
    spec: "chat.md",
    refs: [
      { file: "P11ChatDesktop", crop: [1000, 60, 440, 580] },
      { file: "P11dChatWatchingDesktop", crop: [1000, 520, 440, 120], caption: "read-only" },
    ],
    gaps: ["Mine bubble tint and border: derived token in tokens.json, pending designer confirmation"],
    desktop: () => <ChatDemo />,
    phone: () => <ChatDemo />,
  },
  {
    id: "theme-card",
    title: "Theme card and variant card",
    spec: "theme-card.md",
    refs: [
      { file: "P4SettingsPrefsDesktop", crop: [1000, 180, 440, 140], caption: "theme cards" },
      { file: "E2CreateTableDesktop", crop: [100, 200, 760, 300], caption: "variant cards" },
    ],
    gaps: ["Variant card selected tint: derived token in tokens.json, pending designer confirmation"],
    desktop: () => <ThemeCardsDemo />,
    phone: () => <ThemeCardsDemo phone />,
  },
  {
    id: "empty",
    title: "Empty and error states",
    spec: "empty-state.md",
    refs: [
      { file: "E5LinkInvalidDesktop", caption: "link doesn't work" },
      { file: "P10HandLogOffDesktop", crop: [1030, 130, 380, 240], caption: "live log off" },
    ],
    desktop: () => (
      <div className="g-row g-row--start g-row--wrap">
        <div style={{ width: 520 }}>
          <EmptyState page icon="link" title="This invite link doesn't work" body="The table may have ended, or the link was copied wrong. Ask the host for a new one.">
            <Button variant="primary" size="l">
              Create your own table
            </Button>
          </EmptyState>
        </div>
        <div style={{ width: 366 }}>
          <EmptyState dashed icon="log" title="The host has turned off the live log" body="Finished hands stay listed below. Shuffles become verifiable when the session ends.">
            <Button icon="settings">Turn on in settings</Button>
          </EmptyState>
        </div>
        <div style={{ width: 360 }}>
          <EmptyState icon="user" title="This table is full" body="A seat button appears here when one opens.">
            <Button icon="chat">Open chat</Button>
          </EmptyState>
        </div>
      </div>
    ),
    phone: "same",
  },
  {
    id: "prize",
    title: "Prize moments",
    spec: "prize.md",
    refs: [
      { file: "H8BountyDesktop", crop: [470, 470, 500, 90], caption: "bounty pill" },
      { file: "H9JackpotDesktop", caption: "jackpot" },
      { file: "H10HighHandDesktop", crop: [0, 0, 1440, 60], caption: "high hand pill" },
    ],
    desktop: () => (
      <div style={{ display: "grid", gap: 16, justifyItems: "start" }}>
        <BountyPill payers={7} each={5} total={35} />
        <Header tableName="Friday Night" game="NLH 1/2" pills={[{ kind: "high-hand", text: "High hand: Theo · Four nines" }, { kind: "jackpot", text: <>Jackpot <span className="num">0</span></> }]} tools={[]} />
        <p className="g-note">Jackpot dialog: see Dialog → prize. High-hand notice: see Notice cards.</p>
      </div>
    ),
    phone: () => <BountyPill payers={7} each={5} total={35} />,
  },
  {
    id: "verify",
    title: "Verify shuffle (ships later)",
    spec: "verify.md",
    refs: [{ file: "E8VerifyShuffleDesktop" }],
    gaps: ["Ships with the provably fair shuffle (RQ-64): during the session only the disabled 'Verifiable when the session ends' links appear"],
    desktop: () => <VerifyDemo />,
    phone: () => <VerifyDemo phone />,
  },
  {
    id: "not-in-design",
    title: "Built but not in the design",
    spec: null,
    notInDesign: true,
    refs: [],
    gaps: [
      "Settings the design does not draw (RQ-75): built from the closest component in the matching section",
      "Preferences 'Larger cards' and 'Keyboard shortcuts' (RQ-76)",
      "Added-chips approval card (RQ-69)",
      "Shortcut sheet ('?'): not designed; built from Dialog and key labels, desktop only",
    ],
    desktop: () => (
      <>
        <NotInDesignDemo />
        <h4 className="g-h4">
          Keyboard shortcut sheet (?) <span className="g-gap">SPEC-GAP</span>
        </h4>
        <div className="g-frame" style={{ width: 620, height: 640 }}>
          <ShortcutSheet contained onClose={() => {}} />
        </div>
      </>
    ),
    phone: "same",
  },
];

function Row4({ variant }: { readonly variant: ButtonVariant }) {
  const label = variant === "primary" ? "Approve" : variant === "danger" ? "End session" : "Deny";
  return (
    <>
      <span className="g-cell__label">{variant}</span>
      {STATES.map(([l, s]) => (
        <Button key={l} variant={variant} force={s === "hover" || s === "pressed" || s === "focus" ? s : undefined} disabled={s === "disabled"} loading={s === "loading"}>
          {label}
        </Button>
      ))}
    </>
  );
}

function AnimatedTrail() {
  const [k, setK] = useState(0);
  return (
    <div>
      <div className="g-felt-box" style={{ width: 280, height: 160 }} key={k}>
        <ChipTrail animate from={[40, 140]} to={[240, 20]} />
      </div>
      <Button size="s" onClick={() => setK((x) => x + 1)}>
        Replay
      </Button>
    </div>
  );
}

function SeatRequestDemo({ phone }: { readonly phone?: boolean }) {
  const [name, setName] = useState("");
  const [buyIn, setBuyIn] = useState("200");
  const n = Number(buyIn);
  const err = buyIn !== "" && (!Number.isInteger(n) || n < 100) ? "Minimum buy-in is 100" : null;
  return (
    <div style={{ paddingLeft: phone ? 0 : 12 }}>
      <SeatRequestFrame contained seat={4} note="Maya, the host, approves seats." onClose={() => {}} phone={phone} arrow={phone ? undefined : { side: "left", top: 56 }}>
        <Field label="Your name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Kabir" />
        <Field label="Buy-in" labelMeta="Min 100 · no maximum" size="large" numeric value={buyIn} onChange={(e) => setBuyIn(e.target.value)} error={err} />
        <div className="c-seatreq__presets">
          {["100", "200", "500"].map((v) => (
            <Button key={v} size="m" selected={buyIn === v} onClick={() => setBuyIn(v)}>
              {v === "100" ? "Min 100" : v}
            </Button>
          ))}
        </div>
      </SeatRequestFrame>
    </div>
  );
}

function LedgerDemo() {
  const [paid, setPaid] = useState<Record<number, boolean>>({ 1: true });
  const [filter, setFilter] = useState("All");
  return (
    <div style={{ maxWidth: 392 }}>
      <StatTiles
        tiles={[
          { label: "Buy-ins", value: "2,400" },
          { label: "In play", value: "2,400" },
          { label: "Hands", value: 48 },
        ]}
      />
      <BalancedLine>Balanced: nets add up to 0</BalancedLine>
      <LedgerTable
        caption="Session ledger"
        rows={[
          { name: "Maya", buyIn: 200, stack: 356, net: 156 },
          { name: "Leo", buyIn: 300, stack: 265, net: -35 },
          { name: "Raj", buyIn: 200, stack: 200, net: 0 },
          { name: "Priya", buyIn: 200, stack: 79, net: -121 },
        ]}
      />
      <SectionHeader>Timeline</SectionHeader>
      <div className="g-row">
        {["All", "Chips", "Hands", "Seats"].map((f) => (
          <Chip key={f} kind="radio" on={filter === f} onClick={() => setFilter(f)}>
            {f}
          </Chip>
        ))}
      </div>
      <ul className="g-ul">
        <TimelineRow time="22:41" icon="plus" text="Leo added chips" amount="+100" />
        <TimelineRow time="22:30" icon="edit" text="Ana edited Priya's stack: Correction" amount={signed(-20)} />
        <TimelineRow time="22:02" icon="user" text="Raj took seat 5" amount="200" />
      </ul>
      <SectionHeader>Settle up</SectionHeader>
      <ul className="g-ul">
        <SettleRow from="Priya" to="Maya" amount={121} status={paid[0] ? "paid" : "outstanding"} onRecord={() => setPaid((p) => ({ ...p, 0: true }))} />
        <SettleRow from="Leo" to="Maya" amount={35} sub="20 paid · 15 left" status={paid[1] ? "paid" : "partly"} onRecord={() => setPaid((p) => ({ ...p, 1: true }))} />
        <SettleRow from="Nina" to="Sam" amount={56} sub="30 paid · 26 left" status="partly" />
        <SettleRow from="Ollie" to="Raj" amount={302} status="paid" />
      </ul>
    </div>
  );
}

function LogDemo() {
  return (
    <div style={{ maxWidth: 366, display: "grid", gap: 12 }}>
      <EmptyState dashed icon="log" title="The host has turned off the live log" body="Finished hands stay listed below. Shuffles become verifiable when the session ends." />
      <LiveLogNote>The live log is on: everyone at this table can read it.</LiveLogNote>
      <LiveHandCard
        live
        hand={48}
        meta="NLH 2/4 · Ollie dealer"
        streets={[
          { name: "Preflop", lines: ["Nina posts 2 · Theo posts 4", "Leo raises to 12", "You call 12 · Maya calls 12"] },
          { name: "Flop", cards: ["Kh", "9s", "4d"], pot: 60, lines: ["Leo checks · you check", "Maya to act"] },
        ]}
      />
      <FinishedHandCard hand={47} time="22:41" result="Maya won 240 with three kings" board={["Kh", "9s", "4d", "7h", "2c"]} verifiable="later" />
      <p className="g-p">
        Inline log cards: <LogCard card="Ah" /> <LogCard card="Ks" />
      </p>
    </div>
  );
}

function ChatDemo() {
  const [v, setV] = useState("");
  return (
    <div style={{ maxWidth: 366 }}>
      <ul className="g-ul">
        <SystemLine>Ana muted Sam in chat</SystemLine>
        <ChatBubble name="Leo" text="nice river" time="22:41" />
        <ChatBubble name="Ana" text={<>pizza <Emoji name="pizza" size={18} inline /> after?</>} time="22:42" mine />
      </ul>
      <div className="g-composer-row">
        <Composer value={v} onChange={setV} />
      </div>
      <div className="g-composer-row">
        <Composer value="" disabled placeholder="You're muted" />
      </div>
      <div className="g-composer-row">
        <ChatReadOnly />
      </div>
    </div>
  );
}

function ThemeCardsDemo({ phone }: { readonly phone?: boolean }) {
  const [sel, setSel] = useState<ThemeName>("jade");
  const [variant, setVariant] = useState("NLHE");
  return (
    <>
      <div className="g-theme-cards" role="radiogroup" aria-label="Table theme">
        {THEMES.map((t) => (
          <ThemeCard key={t} theme={t} name={THEME_LABEL[t]} selected={sel === t} onSelect={() => setSel(t)} phone={phone} />
        ))}
      </div>
      <div className="g-variant-cards" role="radiogroup" aria-label="Game">
        {[
          ["NLHE", "No-limit Hold'em", "2 cards. Bet any amount."],
          ["PLO4", "Pot-limit Omaha", "4 cards, use exactly 2. Bets up to the pot."],
          ["PIN", "Pineapple", "3 cards, discard one after preflop."],
          ["DBO", "Double board PLO", "Two boards, each wins half the pot."],
        ].map(([id, name, desc]) => (
          <VariantCard key={id} name={name!} description={desc!} selected={variant === id} onSelect={() => setVariant(id!)} />
        ))}
      </div>
    </>
  );
}

function VerifyDemo({ phone }: { readonly phone?: boolean }) {
  const deck = ["Ah", "Kc", "7d", "2s", "Qh", "9c", "Td", "3h", "Js", "5c", "8d", "4h", "6s", "Ac", "Kd", "7s", "2h", "Qc", "9d", "Th", "Jc", "5d", "8s", "4c", "6h", "As", "Kh", "7c", "2d", "Qs", "9h", "Tc", "Jd", "5s", "8h", "4d", "6c", "Ad", "Ks", "7h", "2c", "Qd", "9s", "Ts", "Jh", "5h", "8c", "4s", "6d", "3c", "3d", "3s"];
  return (
    <div style={{ maxWidth: phone ? 358 : 700, display: "grid", gap: 8 }}>
      <VerifyStatus ok title="Shuffle verified" body="Hand #47: the deck matches the commitment published before the deal." />
      <HexLine label="Commitment" value="9f2c4e1a7b3d5f60c8e2a4b6d8f0123456789abcdef0123456789abcdef01" />
      <HexLine label="Server seed" value="3b7d9f1e5a2c4e6f8a0b2d4f6e8a0c2e4f6a8b0d2c4e6f8a0b2d4f6e8a0c2e" />
      <FoldedNote>The deck order includes folded and mucked cards, so it is revealed only after the session and only to its players.</FoldedNote>
      <DeckGrid cards={deck} dealt={new Set([0, 1, 2, 3, 5, 6, 7, 9, 10])} burns={new Set([4, 8])} phone={phone} />
    </div>
  );
}

function NotInDesignDemo() {
  const [larger, setLarger] = useState(false);
  const [shortcuts, setShortcuts] = useState(true);
  const [ante, setAnte] = useState("0");
  return (
    <div style={{ maxWidth: 392 }}>
      <p className="g-note">Each row reuses a specified component unchanged; marked // SPEC-GAP at the call site in the screens.</p>
      <SectionHeader>Game</SectionHeader>
      <Row label={<>Ante <span className="g-gap">SPEC-GAP</span></>} control={<Field label="Ante" hideLabel size="compact" numeric value={ante} onChange={(e) => setAnte(e.target.value)} width={96} />} />
      <Row label={<>Show my hand strength <span className="g-gap">SPEC-GAP</span></>} sub="Each player sees their own made hand" control={<Switch checked label="Show my hand strength" />} />
      <Row label={<>Deal to away players <span className="g-gap">SPEC-GAP</span></>} sub="Away players post blinds and check or fold" control={<Switch checked={false} label="Deal to away players" />} />
      <Row label={<>Bomb pot next hand <span className="g-gap">SPEC-GAP</span></>} control={<Button size="s">Call bomb pot</Button>} />
      <SectionHeader>Preferences</SectionHeader>
      <Row label={<>Larger cards <span className="g-gap">SPEC-GAP</span></>} control={<Switch checked={larger} onChange={setLarger} label="Larger cards" />} />
      <Row label={<>Keyboard shortcuts <span className="g-gap">SPEC-GAP</span></>} sub="F K C R, Enter, Esc" control={<Switch checked={shortcuts} onChange={setShortcuts} label="Keyboard shortcuts" />} />
      <SectionHeader>Seats</SectionHeader>
      <Row label="Approve added chips" sub="You or a co-host approves" control={<Switch checked={false} label="Approve added chips" />} />
      <Row label="Table size" sub="Set when the table is created" locked="9 seats" />
    </div>
  );
}

// ---------------------------------------------------------------- page

export function Gallery() {
  const [theme, setTheme] = useState<ThemeName>("jade");
  const [deck, setDeck] = useState<"two-colour" | "four-colour">("two-colour");
  const [view, setView] = useState<View>("both");
  const [largeIndex, setLargeIndex] = useState(false);
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.dataset.deck = deck;
    root.dataset.largeIndex = String(largeIndex);
  }, [theme, deck, largeIndex]);
  const gapCount = SECTIONS.reduce((n, s) => n + (s.gaps?.length ?? 0), 0);
  return (
    <div className="g-page">
      <header className="g-toolbar">
        <div className="g-toolbar__title">
          <img src="/icons/topbar-mark-dark.svg" width="24" height="24" alt="" />
          <strong>Counter component gallery</strong>
          <span className="g-dev">dev only</span>
        </div>
        <div className="g-toolbar__controls">
          <Segmented size="compact" inline label="Theme" value={theme} onChange={setTheme} options={THEMES.map((t) => ({ value: t, label: THEME_LABEL[t] }))} />
          <Segmented size="compact" inline label="Deck" value={deck} onChange={setDeck} options={[{ value: "two-colour", label: "Two-colour" }, { value: "four-colour", label: "Four-colour" }]} />
          <Segmented size="compact" inline label="View" value={view} onChange={setView} options={[{ value: "desktop", label: "Desktop" }, { value: "phone", label: "Phone 390" }, { value: "both", label: "Both" }]} />
          <label className="g-toggle">
            <Switch checked={largeIndex} onChange={setLargeIndex} label="Large card index" /> Large index
          </label>
        </div>
      </header>
      <div className="g-layout">
        <nav className="g-nav" aria-label="Components">
          {SECTIONS.map((s) => (
            <a key={s.id} href={`#${s.id}`}>
              {s.title}
              {s.gaps?.length ? <span className="g-gap g-gap--dot" title={`${s.gaps.length} SPEC-GAP`}>{s.gaps.length}</span> : null}
            </a>
          ))}
          <p className="g-nav__note">{gapCount} SPEC-GAP notes in total. Badged sections list them.</p>
        </nav>
        <main className="g-main">
          {SECTIONS.map((s) => (
            <section key={s.id} id={s.id} className={s.notInDesign ? "g-section is-not-in-design" : "g-section"}>
              <header className="g-section__head">
                <h2>
                  {s.title} {s.notInDesign && <span className="g-gap">NOT IN THE DESIGN · SPEC-GAP</span>}
                </h2>
                {s.spec ? <SpecText file={s.spec} /> : <span className="g-note">{s.notInDesign ? "No spec file: built from the closest specified components." : "Spec: docs/design-system/foundations.md"}</span>}
              </header>
              {s.gaps?.length ? (
                <ul className="g-gaps">
                  {s.gaps.map((g) => (
                    <li key={g}>
                      <span className="g-gap">SPEC-GAP</span> {g}
                    </li>
                  ))}
                </ul>
              ) : null}
              <div className={`g-section__body g-view--${view}`}>
                {view !== "phone" && (
                  <div className="g-col g-col--desktop">
                    <span className="g-col__label">Desktop</span>
                    {s.desktop()}
                  </div>
                )}
                {view !== "desktop" && (
                  <div className="g-col g-col--phone">
                    <span className="g-col__label">Phone · 390 px</span>
                    <div className="g-phone">{s.phone === "same" ? s.desktop() : s.phone ? s.phone() : <p className="g-note">Desktop only.</p>}</div>
                  </div>
                )}
              </div>
              {s.refs.length > 0 && (
                <div className="g-refs">
                  <span className="g-col__label">Reference</span>
                  <div className="g-refs__list">
                    {s.refs.map((r, i) => (
                      <RefImage key={i} spec={r} maxWidth={r.crop && r.crop[2] < 600 ? r.crop[2] : 860} />
                    ))}
                  </div>
                </div>
              )}
            </section>
          ))}
        </main>
      </div>
    </div>
  );
}
