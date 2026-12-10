/** Players tab helpers: status words and what the viewer may do to each participant. Pure; the server decides. */
import type { ParticipantView, TableView } from "@vegas/protocol";

export const STATUS_LABEL: Record<ParticipantView["status"], string> = {
  PLAYING: "Playing",
  AWAY: "Away",
  BUSTED: "Out of chips",
  REQUESTED: "Asked for a seat",
  WATCHING: "Watching",
};

export interface PlayerActions {
  readonly editStack: boolean;
  readonly cohost: boolean;
  readonly mute: boolean;
  readonly remove: boolean;
  /** Mark away (P5, NEW): a seated player who is not already away. */
  readonly markAway: boolean;
  /** Make host (HOST-008, QA-06): the host hands the table to a signed-in player with a nickname. */
  readonly makeHost: boolean;
}

/** Mirrors the server's rules (HOST-005…007, HOST-011) so buttons only show when they would work. */
export function actionsFor(view: TableView, p: ParticipantView): PlayerActions {
  const me = view.you;
  const self = p.alias === me.alias;
  const manage = me.canManage && !view.ended;
  return {
    editStack: manage && p.seat !== null,
    cohost: me.isHost && !self && !p.isHost && p.nickname !== "",
    mute: manage && !self && !p.isHost,
    remove: manage && !self && !p.isHost,
    markAway: manage && !self && !p.isHost && p.seat !== null && p.status === "PLAYING",
    makeHost: me.isHost && !view.ended && !self && p.account === true && p.nickname !== "",
  };
}

export function displayName(p: Pick<ParticipantView, "nickname">): string {
  return p.nickname || "Guest (no name yet)";
}

/** Error for the stack editor, or null when the input can be sent. */
export function adjustError(stackText: string, reason: string, current: number): string | null {
  if (!/^\d+$/.test(stackText)) return "Enter a whole number of chips (0 or more).";
  if (Number(stackText) === current) return "That is already the stack.";
  const r = reason.trim();
  if (r.length < 3) return "Give a reason (at least 3 characters).";
  if (r.length > 80) return "Keep the reason under 80 characters.";
  return null;
}

/** P5 roster order: you, then the host and co-hosts, then everyone else by stack (largest first). */
export function rosterOrder(view: TableView): ParticipantView[] {
  const rank = (p: ParticipantView) => (p.alias === view.you.alias ? 0 : p.isHost ? 1 : p.isCohost ? 2 : 3);
  return view.players.filter((p) => p.seat !== null).sort((a, b) => rank(a) - rank(b) || b.stack - a.stack || a.nickname.localeCompare(b.nickname));
}
