/**
 * Chat and live-log feeds: merge server frames (replace or append) into the list the panels show. Pure.
 */
import type { ChatMessage, LogLine } from "@vegas/protocol";

export const CHAT_KEEP = 100;
export const LOG_KEEP = 400;

export function mergeFeed<T>(list: readonly T[], incoming: readonly T[], replace: boolean, keep: number): T[] {
  const next = replace ? [...incoming] : [...list, ...incoming];
  return next.length > keep ? next.slice(next.length - keep) : next;
}

/** Player messages that arrived after the last one the viewer has seen (system notices do not count). */
export function unreadCount(messages: readonly ChatMessage[], seenId: string | null, myAlias: string | null): number {
  const from = seenId === null ? 0 : messages.findIndex((m) => m.id === seenId) + 1;
  return messages.slice(from).filter((m) => !m.system && m.alias !== myAlias).length;
}

/** Live-log lines grouped by hand, newest hand first. */
export function groupByHand(lines: readonly LogLine[]): { handNumber: number; lines: LogLine[] }[] {
  const groups: { handNumber: number; lines: LogLine[] }[] = [];
  for (const l of lines) {
    const last = groups[groups.length - 1];
    if (last && last.handNumber === l.handNumber) last.lines.push(l);
    else groups.push({ handNumber: l.handNumber, lines: [l] });
  }
  return groups.reverse();
}
