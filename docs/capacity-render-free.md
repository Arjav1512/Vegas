# Capacity on Render's free instance (measured 2026-12-14)

**Question:** Render's free web service has 0.1 CPU and 512 MB; P5 planned 25 open tables (the cap is now 20, see
below). Does the game server hold?

**Answer:** yes for CPU and memory, with some headroom; the median action stays under 10 ms at 25 full tables, but
the slowest 1% of actions reaches about 1 s from 10 tables up. **Bandwidth, not CPU, is the binding limit:** 25 full
tables would use Render's 5 GB month in about 3 hours; the bandwidth guard (P5, PR #32) stops new tables at 4 GB.

## Method

- **Server:** `main` at 2026-12-14, started the way Render starts it (`node --import tsx src/main.ts`), in a Linux
  container limited with `docker update --cpus 0.1 --memory 512m --memory-swap 512m`. Postgres 17 alongside, not
  limited, as Supabase is a separate machine. Durable storage on (the outbox writes every event).
- **Load:** `scripts/capacity/load.mts` (driven by `scripts/capacity/run.sh`), from the host, outside the limits.
  Steps of 1, 5, 10, 15, 20 and 25 tables; each table 9 seated players (NLH 1/2, 9 seats, the 30 s action timer)
  plus 2 spectators. Players act like people: 1–4 s to think, mostly check or call, some folds, a few bets and
  raises. Each step adds tables, warms up 30 s, then measures 60 s.
- **Measured:** in the server (an `--import` probe, not part of the app), CPU as a share of one core, RSS and heap,
  and event-loop delay (Node's `monitorEventLoopDelay`, 10 ms sampling, so an idle loop reads about 12 ms); at the
  clients, each action's round trip (intent to ACK); in the database, the time since the newest stored event
  (persistence lag; an upper bound at low load, when events are seconds apart); errors and disconnects.

## Results (9 players + 2 spectators per table)

| Tables | Sockets | Actions/min | Action round trip p50 / p99 | CPU avg / max (of 1 core; limit 0.10) | RSS / heap | Loop delay p50 / p99 | DB lag p50 / max | Errors / disconnects |
|---|---|---|---|---|---|---|---|---|
| 1 | 11 | 20 | 8 / 133 ms | 0.010 / 0.029 | 108 / 16 MB | 12 / 99 ms | 1.5 / 5.1 s* | 0 / 0 |
| 5 | 55 | 102 | 7 / 384 ms | 0.023 / 0.036 | 124 / 18 MB | 12 / 92 ms | 0.6 / 1.4 s* | 2 / 0 |
| 10 | 110 | 209 | 7 / 673 ms | 0.042 / 0.052 | 143 / 20 MB | 12 / 99 ms | 0.4 / 1.1 s | 1 / 0 |
| 15 | 165 | 312 | 7 / 524 ms | 0.055 / 0.063 | 169 / 22 MB | 12 / 103 ms | 0.3 / 0.8 s | 0 / 0 |
| 20 | 220 | — | — | — | — | — | — | (invalid, see below) |
| 25 | 275 | 517 | 7 / 979 ms | 0.066 / 0.078 | 200 / 26 MB | 13 / 198 ms | 0.14 / 0.7 s | 0 / 0 |

\* At low load events are seconds apart, so "time since the newest stored event" is mostly the gap between events.

- **The 20-table step is invalid:** the container's clock jumped about 18 minutes during it (a clock correction in
  Docker's VM on this Mac), which fired every table's turn timer at once and lost that step's server samples. Steps
  15 and 25 bracket it. A run with 6 seated players per table (by mistake, the test helper's default table size)
  showed the same shape: at 25 tables CPU 0.070 average, RSS 206 MB, p99 1.1 s.
- **Errors** are actions refused because the turn had moved on (a player's delayed action racing the timer), not
  server faults. No socket dropped at any step.

## What it means

- **CPU:** at 25 full tables the server uses about two thirds of its 0.1 CPU on average and 78% at its busiest
  5 seconds. It isn't saturated, but there is little room for more players per table, chat bursts or reactions.
- **Latency:** the median doesn't move. The tail does: with 0.1 CPU, Linux gives the process 10 ms of CPU every
  100 ms; a burst of work (a hand starting at several tables at once, each sending every player their own snapshot)
  runs out of quota and waits for the next period. That's the p99 of 0.5–1 s from 10 tables up. One second at the
  worst moment of a hand is noticeable but playable.
- **Memory:** 200 MB of 512 at 25 tables, growing about 4 MB per table. Not a constraint.
- **Persistence:** the outbox keeps up at every step (lag under a second at 25 tables).
- **Bandwidth (the real limit):** before snapshot deltas production sent about 6.95 MiB per player-hour; 25 full
  tables (225 players) ≈ 1.5 GB an hour, the month's 5 GB in about 3 hours. **With deltas (D6, 2026-12-15): 1.18 MiB
  per player-hour**, so 25 full tables ≈ 0.27 GB an hour, about 18 hours of a full house per month; a typical night
  (2–3 tables) about 0.03 GB an hour. The bandwidth guard still stops new tables at 4 GB.

## Recommendation

1. **Cap open tables at 20** (`MAX_OPEN_TABLES`, default 20 in PR #32 since the owner's D5), not 25: about 60% of the
   0.1 CPU on average, keeping room for bursts, at no cost to a home-game group. Revisit if real traffic ever gets
   near it.
2. **Rely on the bandwidth guard** for the month: it is what stops a burst of strangers' tables from billing.
3. **Cheap optimizations, not done here (each needs care, and the hot path is the approved table protocol):**
   - Send spectators and seated players without a pending action a snapshot only when something they see changed
     (today every action re-sends the whole table to everyone): the biggest win for both CPU and bandwidth.
   - Compress inside our own messages, since Render's edge doesn't negotiate WebSocket compression (SEC-03, the
     owner's decision pending since 2026-12-09): about 4× less bandwidth.
   - Stagger the next hand's start across tables by a few hundred ms so hand starts don't land in the same 100 ms
     CPU period.

## Rerunning it

See the header of `scripts/capacity/run.sh` for the one-time container setup; then `scripts/capacity/run.sh`.
Results go to `apps/server/capacity-results.json` (git-ignored).

## After snapshot deltas (2026-12-15)

The 25-table step again, on the deltas branch, same setup (all 25 tables started together, so the warm-up is busier
than the ladder's):

| | CPU avg / max (limit 0.10) | RSS | Action round trip p50 / p99 | Loop delay p99 | Bytes per player-hour (uncompressed) |
|---|---|---|---|---|---|
| Before deltas (ladder, 2026-12-14) | 0.066 / 0.078 | 200 MB | 7 / 979 ms | 198 ms | 7,117 KiB |
| **With deltas** | 0.072 / 0.084 | 198 MB | 17 / 1,066 ms | 306 ms | **1,213 KiB (−83%)** |
| **Deltas + D7, as behind Render's edge** (`EDGE=1`) | 0.062 / 0.074 | 134 MB | 6 / 514 ms | 195 ms | **522 KiB (−93%)** |

Deltas cost a little CPU (about 9% more: each send compares the new view with a copy of the last one; the copy has
to stay, since parts of the view are shared with the server's live state) and save five sixths of the bandwidth,
which is the limit that matters. The cap of 20 open tables (D5) keeps CPU at about 60–70% of the quota.

With D7 (`EDGE=1 STEPS=25 bash scripts/capacity/run.sh`: the server without WebSocket compression, as Render's edge
leaves it, and clients asking for D7's), CPU went down, not up: the earlier rows had WebSocket compression negotiated
for every message over 1 KiB, while D7 deflates only messages without cards. Bandwidth with deltas and D7: 0.51 MiB per
player-hour, so 25 full tables (225 players) ≈ 0.11 GB an hour, about 43 hours of a full house in the free 5 GB.
