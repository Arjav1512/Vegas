// Create a table (docs/design-system/screens/E2CreateTable.md): name, quick presets, the game as cards, blinds, minimum
// buy-in (no maximum), seats, action timer, rising blinds, house-rule chips and your name. Desktop: a summary card with
// "Create table"; phone: a sticky button. House rules go to the server with the table (CreateTableRequest.settings).
import { playsBounty, playsRunItTwice, SETTINGS_KEYS, type SettingsPatch, type TableView, type VariantKind } from "@vegas/protocol";
import { useState, type FormEvent } from "react";
import { useAccount } from "../account/auth";
import { requestSignIn } from "../account/SignInHost";
import { ApiError, api, hostNeedsAccount } from "../lib/api";
import { navigate } from "../lib/router";
import { useNarrow } from "../lib/useNarrow";
import { saveInvitePath, saveSeatToken } from "../lib/session";
import { validateTableForm, type TableField, type TableForm } from "../lib/validate";
import { Button, Chip, Field, Segmented, Switch } from "../ui/controls";
import { VariantCard } from "../ui/content";
import { EntryHeader } from "./EntryHeader";
import "./entry.css";

const INITIAL: TableForm = {
  tableName: "Friday Night",
  hostNickname: "",
  smallBlind: "1",
  bigBlind: "2",
  maxSeats: "9",
  minBuyIn: "100",
  actionTimeoutSec: "20",
};

const VARIANTS: {
  kind: VariantKind;
  name: string;
  description: string;
  short: string;
}[] = [
  {
    kind: "NLHE",
    name: "No-limit Hold'em",
    description: "2 cards. Bet any amount.",
    short: "NLH",
  },
  {
    kind: "PLO4",
    name: "Pot-limit Omaha",
    description: "4 cards, use exactly 2. Max bet is the pot.",
    short: "PLO",
  },
  {
    kind: "PIN",
    name: "Pineapple",
    description: "3 cards, discard 1 before the flop.",
    short: "Pineapple",
  },
  {
    kind: "DBO",
    name: "Double board PLO",
    description: "4 cards, two boards, each wins half.",
    short: "Double board PLO",
  },
];

type Rule = "runItTwice" | "rabbitHunt" | "bounty" | "bombPots" | "jackpot" | "highHand";
const RULES: { id: Rule; label: string }[] = [
  { id: "runItTwice", label: "Run it twice" },
  { id: "rabbitHunt", label: "Rabbit hunt" },
  { id: "bounty", label: "7-2 bounty" },
  { id: "bombPots", label: "Bomb pots" },
  { id: "jackpot", label: "Bad beat jackpot" },
  { id: "highHand", label: "High hand" },
];

/**
 * The house-rule chips as table settings (E2). The bounty is 2 big blinds and bomb pots come every 10 hands to start;
 * `base` (the settings carried over from a finished session, E7) keeps its own amounts for rules left on.
 */
export function ruleSettings(on: ReadonlySet<Rule>, bigBlind: number, rising: boolean, base: SettingsPatch = {}, variant: VariantKind = "NLHE"): SettingsPatch {
  return {
    ...base,
    // Only the rules the chosen game plays (owner, 2026-12-21): a chip left on from another game is not sent.
    runItTwice: on.has("runItTwice") && playsRunItTwice(variant),
    rabbitHunt: on.has("rabbitHunt"),
    bounty72: on.has("bounty") && playsBounty(variant) ? (base.bounty72 || bigBlind * 2) : 0,
    bombPotEvery: on.has("bombPots") ? (base.bombPotEvery || 10) : 0,
    jackpot: on.has("jackpot"),
    highHand: on.has("highHand"),
    blindLevels: rising,
  };
}

/** The request's own fields win over carried-over settings, so they are left out of them. */
function withoutRequestFields(s: SettingsPatch): SettingsPatch {
  const { variant: _v, smallBlind: _sb, bigBlind: _bb, minBuyIn: _min, actionTimeoutSec: _t, ...rest } = s as Record<string, unknown>;
  return rest as SettingsPatch;
}

const SEED_KEY = "vegas.newtable.v1";

/** E7 "New table, same settings": what the next Create table starts from (this tab only). */
interface NewTableSeed {
  readonly form: Omit<TableForm, "hostNickname">;
  readonly hostNickname: string;
  readonly variant: VariantKind;
  readonly settings: SettingsPatch;
}

export function saveNewTableSeed(view: TableView): void {
  const c = view.config;
  const settings: Record<string, unknown> = {};
  for (const k of SETTINGS_KEYS) settings[k] = c[k];
  const seed: NewTableSeed = {
    form: { tableName: view.name, smallBlind: String(c.smallBlind), bigBlind: String(c.bigBlind), maxSeats: String(c.maxSeats), minBuyIn: String(c.minBuyIn), actionTimeoutSec: String(c.actionTimeoutSec) },
    hostNickname: view.you.nickname,
    variant: c.variant,
    settings: settings as SettingsPatch,
  };
  sessionStorage.setItem(SEED_KEY, JSON.stringify(seed));
}

/** The seed, once: it is removed as it is read. */
function takeSeed(): NewTableSeed | null {
  try {
    const raw = sessionStorage.getItem(SEED_KEY);
    sessionStorage.removeItem(SEED_KEY);
    return raw ? (JSON.parse(raw) as NewTableSeed) : null;
  } catch {
    return null;
  }
}

/** The chips that are on in carried-over settings. */
function rulesOf(s: SettingsPatch): Set<Rule> {
  const on = new Set<Rule>();
  if (s.runItTwice) on.add("runItTwice");
  if (s.rabbitHunt) on.add("rabbitHunt");
  if (s.bounty72) on.add("bounty");
  if (s.bombPotEvery) on.add("bombPots");
  if (s.jackpot) on.add("jackpot");
  if (s.highHand) on.add("highHand");
  return on;
}

/** Quick presets on Create table (E2): a starting point, changed freely afterwards. */
const PRESETS: { name: string; variant: VariantKind }[] = [
  { name: "Classic NLH", variant: "NLHE" },
  { name: "Omaha night", variant: "PLO4" },
];

/** `fixture`: the dev screens draw A2 and A3 (accounts required, signed in or out) without a server or a session. */
export function CreateTable({ initialName = "", fixture }: { initialName?: string; fixture?: { needsAccount: boolean; email: string | null; error?: string } } = {}) {
  const narrow = useNarrow();
  const live = useAccount();
  const account = fixture ? { ...live, available: true, email: fixture.email } : live;
  const needsAccount = fixture ? fixture.needsAccount : hostNeedsAccount();
  const [seed] = useState(takeSeed);
  const [form, setForm] = useState<TableForm>(seed ? { ...seed.form, hostNickname: seed.hostNickname || initialName } : { ...INITIAL, hostNickname: initialName });
  const [touched, setTouched] = useState<Partial<Record<TableField, boolean>>>({});
  const [error, setError] = useState<string | null>(fixture?.error ?? null);
  const [busy, setBusy] = useState(false);
  const [variant, setVariant] = useState<VariantKind>(seed?.variant ?? "NLHE");
  const [rising, setRising] = useState(Boolean(seed?.settings.blindLevels));
  const [rules, setRules] = useState<Set<Rule>>(() => (seed ? rulesOf(seed.settings) : new Set<Rule>(["runItTwice", "rabbitHunt", "highHand"])));
  const { value, errors } = validateTableForm(form);
  const shown = (f: TableField) => (touched[f] || form[f] !== INITIAL[f] ? errors[f] : undefined);
  const field = (f: TableField) => ({
    value: form[f],
    error: shown(f) ?? null,
    onChange: (e: { target: { value: string } }) => setForm({ ...form, [f]: e.target.value }),
    onBlur: () => setTouched({ ...touched, [f]: true }),
  });
  const v = VARIANTS.find((x) => x.kind === variant)!;
  const gameLine = `${v.short} ${form.smallBlind}/${form.bigBlind}`;
  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    // Enter in a field while signed out where hosting needs an account: sign in first (A3).
    if (needsAccount && !account.email) return requestSignIn();
    if (!value)
      return setTouched({
        tableName: true,
        hostNickname: true,
        smallBlind: true,
        bigBlind: true,
        minBuyIn: true,
        maxSeats: true,
        actionTimeoutSec: true,
      });
    setError(null);
    setBusy(true);
    try {
      const r = await api.createTable({
        ...value,
        variant,
        settings: ruleSettings(rules, value.bigBlind, rising, seed ? withoutRequestFields(seed.settings) : {}, variant),
      });
      saveSeatToken(r.tableId, r.guestToken);
      saveInvitePath(r.tableId, r.invitePath);
      navigate(`/t/${r.tableId}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };
  const nameField = <Field label="Your name" maxLength={20} placeholder="What friends call you" autoComplete="nickname" {...field("hostNickname")} />;
  // Only signed-in accounts host where the server says so (RQ-83). Signed out, the form stays usable and the action
  // reads "Sign in to host" (A3); after signing in it becomes Create table in place, with the form untouched.
  const needsSignIn = needsAccount && !account.email;
  const create = (label: string) =>
    needsSignIn ? (
      <Button variant="primary" size="xl" block onClick={() => requestSignIn()} disabled={!account.available}>
        Sign in to host
      </Button>
    ) : (
      <Button variant="primary" size="xl" block type="submit" form="create-table" disabled={busy}>
        {label}
      </Button>
    );
  // The note under the action: signed in, "Hosting as <email>" (owner change 1); signed out where accounts are
  // required, why; where accounts are off (local development), the guest line as before.
  const hostLine = account.email
    ? `Hosting as ${account.email}.`
    : needsSignIn
      ? "Only signed-in players host. Your friends join from your link, no account needed."
      : null;
  const guestLine = hostLine ?? (form.hostNickname.trim() ? `Playing as ${form.hostNickname.trim()}, a guest` : "Playing as a guest");
  return (
    <div className="t-entry">
      <EntryHeader {...(fixture?.email ? { email: fixture.email } : {})} />
      <main className="t-create">
        <form id="create-table" className="t-create__form" onSubmit={(e) => void submit(e)} noValidate>
          <h1 className="t-create__title">Create a table</h1>
          <Field label="Table name" maxLength={40} {...field("tableName")} />
          <div className="t-create__game-head">
            <span className="t-create__label">Game</span>
            <span className="t-create__chips" role="group" aria-label="Quick presets">
              {PRESETS.map((p) => (
                <Chip
                  key={p.name}
                  kind="radio"
                  on={variant === p.variant && form.smallBlind === "1" && form.bigBlind === "2"}
                  onClick={() => (setVariant(p.variant), setForm({ ...form, smallBlind: "1", bigBlind: "2" }))}
                >
                  {p.name}
                </Chip>
              ))}
            </span>
          </div>
          <div className="t-create__variants" role="radiogroup" aria-label="Game">
            {VARIANTS.map((x) => (
              <VariantCard key={x.kind} name={x.name} description={x.description} selected={variant === x.kind} onSelect={() => setVariant(x.kind)} />
            ))}
          </div>
          <div className="t-create__numbers">
            <Field label="Small blind" numeric inputMode="numeric" {...field("smallBlind")} />
            <Field label="Big blind" numeric inputMode="numeric" {...field("bigBlind")} />
            <Field label="Minimum buy-in" numeric inputMode="numeric" {...field("minBuyIn")} />
            <Field label="Seats" numeric inputMode="numeric" {...field("maxSeats")} />
          </div>
          <p className="t-create__note">No maximum buy-in.</p>
          <div className="t-create__timing">
            <div className="t-create__group">
              <span className="t-create__label">Action timer</span>
              <Segmented
                label="Action timer"
                mono
                value={["15", "20", "30"].includes(form.actionTimeoutSec) ? form.actionTimeoutSec : null}
                options={["15", "20", "30"].map((s) => ({
                  value: s,
                  label: `${s}s`,
                }))}
                onChange={(s) => setForm({ ...form, actionTimeoutSec: s })}
              />
            </div>
            <div className="t-create__group">
              <span className="t-create__label">Rising blinds</span>
              <span className="t-create__switch">
                <Switch label="Rising blinds" checked={rising} onChange={setRising} />
                <span>{rising ? "On · every 20 min" : "Off · set levels later"}</span>
              </span>
            </div>
          </div>
          <div className="t-create__group">
            <span className="t-create__label">House rules</span>
            <span className="t-create__chips" role="group" aria-label="House rules">
              {RULES.filter((r) => (r.id !== "runItTwice" || playsRunItTwice(variant)) && (r.id !== "bounty" || playsBounty(variant))).map((r) => (
                <Chip
                  key={r.id}
                  rule
                  on={rules.has(r.id)}
                  onClick={() =>
                    setRules((cur) => {
                      const next = new Set(cur);
                      if (next.has(r.id)) next.delete(r.id);
                      else next.add(r.id);
                      return next;
                    })
                  }
                >
                  {r.label}
                </Chip>
              ))}
            </span>
          </div>
          {narrow && nameField}
          {error && (
            <p className="t-create__error" role="alert">
              {error}
            </p>
          )}
        </form>
        {!narrow && (
          <aside className="t-create__summary" aria-label="Summary">
            <p className="c-section">Summary</p>
            <h2 className="t-create__summary-title">{form.tableName.trim() || "Your table"}</h2>
            <dl className="t-create__rows">
              <div>
                <dt>Game</dt>
                <dd className="num">{gameLine}</dd>
              </div>
              <div>
                <dt>Buy-in</dt>
                <dd className="num">{form.minBuyIn}+</dd>
              </div>
              <div>
                <dt>Seats</dt>
                <dd className="num">{form.maxSeats}</dd>
              </div>
              <div>
                <dt>Action timer</dt>
                <dd className="num">{form.actionTimeoutSec}s</dd>
              </div>
              <div>
                <dt>House rules</dt>
                <dd>{rules.size} on</dd>
              </div>
            </dl>
            {nameField}
            {create("Create table")}
            <p className="t-create__fine">{needsSignIn ? hostLine : `You get a link to share and approve every seat. ${hostLine ?? "Playing as a guest."}`}</p>
          </aside>
        )}
        {narrow && (
          <div className="t-create__sticky">
            {create(`Create table · ${gameLine}`)}
            <p className="t-create__fine">{guestLine}</p>
          </div>
        )}
      </main>
    </div>
  );
}
