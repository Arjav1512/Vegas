/**
 * Settings window logic: the draft the host edits, what changed, the same cross-field checks the server makes, and
 * presets saved in the host's browser (RQ-54). Pure, except the small localStorage wrapper at the end.
 */
import { IMMEDIATE_SETTINGS, SETTINGS_KEYS, type SettingsPatch, type TableSettings, type TableView, type VariantKind } from "@vegas/protocol";

/** Game settings: edited as a draft and saved with "Update on next hand". */
export const GAME_KEYS = SETTINGS_KEYS.filter((k) => !IMMEDIATE_SETTINGS.includes(k));

export type GameDraft = Pick<TableSettings, (typeof GAME_KEYS)[number]>;

/** The settings the next hand will use: current ones with any pending change on top. */
export function effectiveSettings(view: TableView): TableSettings {
  const out: Record<string, unknown> = {};
  for (const k of SETTINGS_KEYS) out[k] = view.pendingSettings?.[k] ?? view.config[k];
  return out as unknown as TableSettings;
}

export function draftFrom(view: TableView): GameDraft {
  const s = effectiveSettings(view);
  return Object.fromEntries(GAME_KEYS.map((k) => [k, s[k]])) as GameDraft;
}

/** Only the game settings that differ from what the next hand would use. */
export function draftChanges(view: TableView, draft: GameDraft): SettingsPatch {
  const s = effectiveSettings(view);
  const out: Record<string, unknown> = {};
  for (const k of GAME_KEYS) if (draft[k] !== s[k]) out[k] = draft[k];
  return out as SettingsPatch;
}

/** Same rules as the server's crossCheck, so the button is disabled with a clear reason. */
export function draftProblem(d: GameDraft): string | null {
  if (d.bigBlind < d.smallBlind) return "The big blind must be at least the small blind.";
  if (d.ante > d.bigBlind) return "The ante cannot be more than the big blind.";
  if (d.minBuyIn < d.bigBlind) return "The minimum buy-in must be at least the big blind.";
  return null;
}

export const VARIANT_NAMES: Record<VariantKind, string> = {
  NLHE: "No-Limit Hold'em",
  PLO4: "Pot-Limit Omaha",
  PIN: "Pineapple",
  DBO: "Double Board Omaha",
};

export const VARIANT_SHORT: Record<VariantKind, string> = { NLHE: "NLHE", PLO4: "PLO", PIN: "Pineapple", DBO: "DBO" };

/** The 7-2 game applies to Hold'em and Pineapple only (§15.3). */
export const BOUNTY_VARIANTS: readonly VariantKind[] = ["NLHE", "PIN"];

// ---------------------------------------------------------------- presets (host's browser)

export interface Preset {
  readonly name: string;
  readonly settings: Partial<GameDraft>;
}

const KEY = "vegas.presets.v1";

export function parsePresets(raw: string | null): Preset[] {
  if (!raw) return [];
  try {
    const list = JSON.parse(raw) as unknown;
    if (!Array.isArray(list)) return [];
    return list
      .filter((p): p is Preset => typeof p === "object" && p !== null && typeof (p as Preset).name === "string" && typeof (p as Preset).settings === "object")
      .map((p) => ({ name: p.name.slice(0, 40), settings: Object.fromEntries(Object.entries(p.settings).filter(([k]) => (GAME_KEYS as readonly string[]).includes(k))) as Partial<GameDraft> }));
  } catch {
    return [];
  }
}

/** Adds or replaces a preset by name (case-insensitive); newest first. */
export function withPreset(list: readonly Preset[], preset: Preset): Preset[] {
  return [preset, ...list.filter((p) => p.name.toLowerCase() !== preset.name.toLowerCase())].slice(0, 20);
}

export function loadPresets(): Preset[] {
  return parsePresets(typeof localStorage === "undefined" ? null : localStorage.getItem(KEY));
}

export function savePresets(list: readonly Preset[]): void {
  localStorage.setItem(KEY, JSON.stringify(list));
}
