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
