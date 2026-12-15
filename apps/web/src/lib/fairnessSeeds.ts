/**
 * Shuffle phase 2 (docs/verifiable-shuffle.md §7): this browser's seed for each hand. While the next hand's round is
 * open, a seated player's browser draws 32 random bytes, keeps them here *before* sending anything, and commits to
 * them; once commits are closed it sends the seed. Kept until the session's reveal, so the device can check its own
 * seed was mixed in. Small and engine-free: it loads with the table.
 */
import type { ClientMessage, TableView } from "@vegas/protocol";

const enc = new TextEncoder();
export const u32 = (n: number) => {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, n >>> 0);
  return b;
};
/** Length-prefixed fields: each a big-endian u32 length, then the bytes. */
export function lp(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((a, p) => a + 4 + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(u32(p.length), o);
    out.set(p, o + 4);
    o += 4 + p.length;
  }
  return out;
}
export const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
export const unhex = (s: string) => new Uint8Array((s.match(/../g) ?? []).map((h) => parseInt(h, 16)));
export const sha256 = async (b: Uint8Array) => new Uint8Array(await crypto.subtle.digest("SHA-256", b as BufferSource));

/** A player's commitment: SHA-256(lp("vegas/client/v1") lp(table) lp(u32 hand) lp(alias) lp(seed)), hex. */
export async function clientCommitOf(tableId: string, hand: number, alias: string, seed: Uint8Array): Promise<string> {
  return hex(await sha256(lp(enc.encode("vegas/client/v1"), enc.encode(tableId), u32(hand), enc.encode(alias), seed)));
}

/** A kept seed: for which hand and which server commitment (a server restart opens the round again with a new one). */
export interface KeptSeed {
  readonly serverCommit: string;
  readonly seed: string;
  readonly commit: string;
}

const key = (tableId: string) => `vegas.fairseed.${tableId}`;

export function loadSeeds(tableId: string): Record<number, KeptSeed> {
  try {
    return JSON.parse(localStorage.getItem(key(tableId)) ?? "{}") as Record<number, KeptSeed>;
  } catch {
    return {};
  }
}

function keep(tableId: string, hand: number, s: KeptSeed): boolean {
  const all = loadSeeds(tableId);
  all[hand] = s;
  try {
    localStorage.setItem(key(tableId), JSON.stringify(all));
    return true;
  } catch {
    return false;
  }
}

/** This browser's seed for a hand, if it committed to one against that server commitment. */
export function seedFor(tableId: string, hand: number, serverCommit: string): KeptSeed | null {
  const s = loadSeeds(tableId)[hand];
  return s && s.serverCommit === serverCommit ? s : null;
}

export const canSeed = typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function" && typeof crypto.subtle !== "undefined";

/**
 * What this browser sends for the open round, at most once per connection and step (`sent` is per connection): the
 * commitment while commits are open, the seed once they're closed. Nothing when not seated, or when the seed can't be
 * kept (then it would be lost on a reload, and a commit without its seed only shows as "seed missing").
 */
export async function seedStep(tableId: string, view: TableView, sent: Set<string>): Promise<ClientMessage | null> {
  const next = view.fairnessNext;
  if (!next || !canSeed || view.you.seat === null) return null;
  const tag = `${next.hand}:${next.serverCommit}`;
  if (!next.reveal) {
    if (sent.has(`c:${tag}`)) return null;
    sent.add(`c:${tag}`);
    let kept = seedFor(tableId, next.hand, next.serverCommit);
    if (!kept) {
      const seed = crypto.getRandomValues(new Uint8Array(32));
      kept = { serverCommit: next.serverCommit, seed: hex(seed), commit: await clientCommitOf(tableId, next.hand, view.you.alias, seed) };
      if (!keep(tableId, next.hand, kept)) return null;
    }
    return { type: "SEED_COMMIT", hand: next.hand, commit: kept.commit };
  }
  const kept = seedFor(tableId, next.hand, next.serverCommit);
  if (!kept || sent.has(`r:${tag}`) || !next.commits.some((c) => c.seat === view.you.seat && c.commit === kept.commit)) return null;
  sent.add(`r:${tag}`);
  return { type: "SEED_REVEAL", hand: next.hand, seed: kept.seed };
}

/** E8's player-seeds row: "4eeac0e7… + 5 more · yours ends …faf3" (approved frame), or null for server seed only. */
export function playerSeedsLine(r: { readonly commits: readonly string[]; readonly myCommit?: string }): string | null {
  if (r.commits.length === 0) return null;
  const more = r.commits.length > 1 ? ` + ${r.commits.length - 1} more` : "";
  const mine = r.myCommit && r.commits.includes(r.myCommit) ? ` · yours ends …${r.myCommit.slice(-4)}` : "";
  return `${r.commits[0]!.slice(0, 8)}…${more}${mine}`;
}
