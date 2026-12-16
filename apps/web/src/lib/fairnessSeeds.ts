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

/**
 * One opening of a hand's round, as this browser saw it. A hand normally has one. A second means the server started the
 * shuffle again with a new commitment: a restart does that, and so would a server that had seen the seeds and wanted
 * another deck (verifiable-shuffle.md §7.3), so every opening is kept.
 */
export interface SeedRound {
  readonly serverCommit: string;
  /** This browser's seed for it, and the commitment it sent. */
  readonly seed?: string;
  readonly commit?: string;
  /** The seed left this browser (SEED_REVEAL was sent). */
  readonly sent?: true;
  /** Every commitment shown once commits closed. */
  readonly commits?: readonly { readonly seat: number; readonly commit: string }[];
}

const key = (tableId: string) => `vegas.fairseed.${tableId}`;

export function loadRounds(tableId: string): Record<number, SeedRound[]> {
  try {
    return JSON.parse(localStorage.getItem(key(tableId)) ?? "{}") as Record<number, SeedRound[]>;
  } catch {
    return {};
  }
}

const roundOf = (tableId: string, hand: number, serverCommit: string) => loadRounds(tableId)[hand]?.find((r) => r.serverCommit === serverCommit);

/** Adds to what is kept about one opening. Reads and writes in one go, so tabs sharing the storage don't interleave. */
function keep(tableId: string, hand: number, serverCommit: string, patch: Partial<SeedRound>): boolean {
  const all = loadRounds(tableId);
  const rounds = all[hand] ?? [];
  const i = rounds.findIndex((r) => r.serverCommit === serverCommit);
  if (i < 0) rounds.push({ serverCommit, ...patch });
  else rounds[i] = { ...rounds[i]!, ...patch };
  all[hand] = rounds;
  try {
    localStorage.setItem(key(tableId), JSON.stringify(all));
    return true;
  } catch {
    return false;
  }
}

export const canSeed = typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function" && typeof crypto.subtle !== "undefined";

/** The seeds this tab committed to: another tab of the same seat may overwrite the stored one. */
const made = new Map<string, { readonly seed: string; readonly commit: string }>();

/**
 * What this browser sends for the open round, at most once per connection and step (`sent` is per connection): the
 * commitment while commits are open, the seed once they're closed. Nothing when not seated, or when the seed can't be
 * kept (then it would be lost on a reload, and a commit without its seed only shows as "seed missing").
 */
export async function seedStep(tableId: string, view: TableView, sent: Set<string>): Promise<ClientMessage | null> {
  const next = view.fairnessNext;
  if (!next) return null;
  const tag = `${next.hand}:${next.serverCommit}`;
  // Every opening is kept, seated or not, with every commitment ever shown for it (a list that shrinks stays whole).
  const shown = `n:${tag}:${next.commits.map((c) => c.commit).join()}`;
  if (!sent.has(shown)) {
    sent.add(shown);
    const before = (roundOf(tableId, next.hand, next.serverCommit)?.commits ?? []).filter((c) => !next.commits.some((n) => n.commit === c.commit));
    keep(tableId, next.hand, next.serverCommit, next.reveal ? { commits: [...before, ...next.commits] } : {});
  }
  if (!canSeed || view.you.seat === null) return null;
  const mine = `${tableId}:${tag}`;
  if (!next.reveal) {
    if (sent.has(`c:${tag}`)) return null;
    sent.add(`c:${tag}`);
    // Find or make the seed and store it without a pause in between: the same seat's other tab then finds it (A4).
    let seed = roundOf(tableId, next.hand, next.serverCommit)?.seed;
    if (!seed) {
      seed = hex(crypto.getRandomValues(new Uint8Array(32)));
      if (!keep(tableId, next.hand, next.serverCommit, { seed })) return null;
    }
    const commit = await clientCommitOf(tableId, next.hand, view.you.alias, unhex(seed));
    made.set(mine, { seed, commit });
    keep(tableId, next.hand, next.serverCommit, { seed, commit });
    return { type: "SEED_COMMIT", hand: next.hand, commit };
  }
  if (sent.has(`r:${tag}`)) return null;
  // The seed whose commitment the server took: the stored one, or this tab's own if another tab overwrote it.
  const taken = next.commits.find((c) => c.seat === view.you.seat)?.commit;
  const own = [roundOf(tableId, next.hand, next.serverCommit), made.get(mine)].find((r) => r?.seed && r.commit === taken);
  if (!own?.seed || !own.commit) return null;
  sent.add(`r:${tag}`);
  keep(tableId, next.hand, next.serverCommit, { seed: own.seed, commit: own.commit });
  return { type: "SEED_REVEAL", hand: next.hand, seed: own.seed };
}

/** Call once a SEED_REVEAL has gone out: from here on, a deck without this seed is worth a warning (A6). */
export function seedSent(tableId: string, hand: number, seed: string): void {
  const round = loadRounds(tableId)[hand]?.find((r) => r.seed === seed);
  if (round) keep(tableId, hand, round.serverCommit, { sent: true });
}

/** E8's player-seeds row: "4eeac0e7… + 5 more · yours ends …faf3" (approved frame), or null for server seed only. */
export function playerSeedsLine(r: { readonly commits: readonly string[]; readonly myCommit?: string | undefined; readonly mineUnused?: string | null | undefined }): string | null {
  if (r.commits.length === 0) return null;
  const more = r.commits.length > 1 ? ` + ${r.commits.length - 1} more` : "";
  const mine = r.myCommit && r.commits.includes(r.myCommit) ? ` · yours ends …${r.myCommit.slice(-4)}` : r.mineUnused ? " · yours not used" : "";
  return `${r.commits[0]!.slice(0, 8)}…${more}${mine}`;
}
