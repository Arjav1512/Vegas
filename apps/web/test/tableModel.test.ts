// Seat placement and what the Counter table shows (game/seating.ts, game/tableModel.ts), checked against the reference
// screens S6 and S6b (docs/design-system/screens/S6PreActions.md, S6bPreActionsBet.md).
import { describe, expect, it } from "vitest";
import { anchorSeat, betPositions, betSpot, frameSize, ownBetSpot, seatSlots, shownSeat, shownWidth, slotCenter, SLOT_SETS, stagePercentPositions } from "../src/game/seating";
import { bets, bombIntro, discardProgress, phoneGameLine, jackpotRows, jackpotShare, seatKicker, newHighHand, bountyModel, consoleMode, facingLine, handPhrase, heroWon, orderLine, potModel, boardModel, heroCards, heroRunHands, presetLabel, rabbitWords, resultText, boardRule, ritSummary, ritVotes, runRows, runSummary, seatModel, shownByOthers, toCall, toCome } from "../src/game/tableModel";
import { sitOutText } from "../src/game/tableModel";
import { NOW, SCREENS, baseView } from "../src/dev/fixtures";
import { LAYOUT } from "../src/styles/tokens";

const s6 = SCREENS.S6PreActions!.view;
const s6b = SCREENS.S6bPreActionsBet!.view;

describe("seat placement", () => {
  it("puts you at the console and the others clockwise through slots 2-9", () => {
    const slots = seatSlots(9, 1);
    expect([...slots]).toEqual([
      [2, 2],
      [3, 3],
      [4, 4],
      [5, 5],
      [6, 6],
      [7, 7],
      [8, 8],
      [9, 9],
    ]);
    expect(seatSlots(9, 4).get(5)).toBe(2);
    expect(seatSlots(9, 4).get(3)).toBe(9);
  });

  it("matches the S6 seat boxes (centre - 64, centre - 28)", () => {
    const maya = slotCenter("desktop", 6);
    expect([maya.x - 64, maya.y - 28]).toEqual([779, 81]);
    const sam = slotCenter("phone", 2);
    expect([sam.x - 40, sam.y - 36]).toEqual([10, 274]);
  });

  // Larger bets (option B, owner 2026-12-20): the seats beside the top ones give each other room.
  it("bets beside each other on desktop stand clear of one another", () => {
    const pill = 34;
    expect(betSpot("desktop", 3).y - betSpot("desktop", 4).y).toBeGreaterThan(pill);
    expect(betSpot("desktop", 8).y - betSpot("desktop", 7).y).toBeGreaterThan(pill);
  });

  it("places the S6b bet 120 px below a top seat on desktop and 58 px on phone", () => {
    expect(betSpot("desktop", 6)).toEqual({ x: 843, y: 229, anchor: "center" });
    expect(betSpot("phone", 6)).toEqual({ x: 242, y: 184, anchor: "center" });
  });

  // Pilot feedback, 2026-12-17 (the whole layout is measured in e2e/card-layout.spec.ts).
  it("a seat showing cards keeps them on the stage, and its bet clear of them", () => {
    for (const slot of [2, 3, 4, 5, 6, 7, 8, 9, "T"] as const) {
      for (const cards of [1, 2, 3, 4]) {
        const s = shownSeat("desktop", slot, cards);
        const [left, right] = [s.x + s.shift - shownWidth(cards) / 2, s.x + s.shift + shownWidth(cards) / 2];
        expect(left).toBeGreaterThanOrEqual(8);
        expect(right).toBeLessThanOrEqual(1432);
        const bet = betSpot("desktop", slot, cards);
        if (bet.anchor === "left") expect(bet.x).toBeGreaterThan(right);
        if (bet.anchor === "right") expect(bet.x).toBeLessThan(left);
      }
    }
  });

  it("phone side bets stand beside their plate; a corner seat's hangs from its own plate, or stands in it", () => {
    expect(betSpot("phone", 8)).toEqual({ x: 290, y: 228, anchor: "right" });
    expect(betSpot("phone", 4)).toEqual({ x: 50, y: 168, anchor: "center" });
    expect(betSpot("phone", 4, 2)).toMatchObject({ anchor: "plate" });
  });

  it("your own bet has a place on the table, in front of your console, and your chips fly there", () => {
    for (const frame of ["desktop", "phone"] as const) {
      const { h } = frameSize(frame);
      const edge = LAYOUT[frame].console.top;
      for (const rows of [1, 2] as const) {
        const own = ownBetSpot(frame, rows);
        expect(own.y).toBeGreaterThan(0.5 * h);
        expect(own.y).toBeLessThan(edge);
        for (let n = 2; n <= 9; n++) {
          const spot = betPositions(frame, n, 3, new Map(), rows).bets.get(3);
          expect(spot!.y, `${frame}, ${n} seats`).toBeCloseTo((own.y / h) * 100, 5);
        }
      }
    }
  });

  it("covers every table size, and anchors watchers on the first open seat", () => {
    for (let n = 2; n <= 9; n++) expect(SLOT_SETS[n]).toHaveLength(n - 1);
    const view = baseView({ you: { ...baseView().you, seat: null }, seats: baseView().seats.map((s) => (s.seat === 4 ? { ...s, player: null } : s)) });
    expect(anchorSeat(view)).toBe(4);
    expect(stagePercentPositions("desktop", 9, 1).get(1)!.y).toBeGreaterThan(70);
  });
});

describe("table model on S6", () => {
  it("shows Maya acting with 18 of 30 seconds, Sam away, the folded seats and Ollie's dealer button", () => {
    expect(seatModel(s6, 6, NOW)).toMatchObject({ state: "acting", secondsLeft: 18, totalSeconds: 30, backs: 2 });
    expect(seatModel(s6, 4, NOW).state).toBe("away");
    expect(seatModel(s6, 5, NOW).state).toBe("folded");
    expect(seatModel(s6, 8, NOW)).toMatchObject({ state: "in", backs: 2 });
    expect(seatModel(s6, 9, NOW)).toMatchObject({ state: "folded", dealer: true });
  });

  it("reads the pot, the flop and the console", () => {
    expect(potModel(s6)).toMatchObject({ label: "Pot", amount: "60", tone: "pot" });
    expect(boardModel(s6)).toEqual([{ cards: ["Kh", "9s", "4d"], states: { 0: "best" }, label: undefined, tag: undefined, winner: undefined }]);
    expect(consoleMode(s6)).toBe("pre-actions");
    expect(orderLine(s6)).toBe("Then Leo, then you.");
    expect(toCall(s6)).toBe(0);
  });

  it("on S6b: Maya's bet of 20 faces you, and the pot excludes it", () => {
    expect(bets(s6b)).toEqual([{ seat: 6, amount: 20 }]);
    expect(potModel(s6b)!.amount).toBe("60");
    expect(facingLine(s6b)).toBe("Maya bet 20.");
    expect(orderLine(s6b)).toBe("Then you.");
    expect(toCall(s6b)).toBe(20);
  });
});

describe("the last action at a seat (owner, 2026-12-20)", () => {
  const v = SCREENS.B2Bets!.view;
  const label = (seat: number, over: Partial<(typeof v)["hand"] & object> = {}) => seatModel({ ...v, hand: { ...v.hand!, ...over } }, seat, NOW).pill;

  it("stays written until the street ends; a check too; the acting player shows their timer instead", () => {
    expect(label(6)).toEqual({ text: "Raise", variant: "label" });
    expect(label(2)).toEqual({ text: "Call", variant: "label" });
    expect(seatModel(v, 8, NOW)).toMatchObject({ state: "acting", pill: undefined });
    const seats = (lastAction: string | null) => ({ seats: v.hand!.seats.map((s) => (s.seat === 6 ? { ...s, lastAction } : s)) });
    expect(label(6, seats("CHECK"))).toEqual({ text: "Check", variant: "label" });
    expect(label(6, seats("BET"))).toEqual({ text: "Bet", variant: "label" });
    expect(label(6, seats(null))).toBeUndefined(); // the next street
  });

  it("all in, a fold and a dropped connection keep their own words", () => {
    const seats = { seats: v.hand!.seats.map((s) => (s.seat === 6 ? { ...s, lastAction: "ALL_IN", allIn: true } : s)) };
    expect(label(6, seats)).toEqual({ text: "All in", variant: "label" });
    expect(label(3)).toBeUndefined();
    expect(seatModel({ ...v, seats: v.seats.map((s) => (s.seat === 6 ? { ...s, player: { ...s.player!, connected: false } } : s)) }, 6, NOW).pill).toEqual({ text: "Disconnected", variant: "label" });
  });
});

describe("raise preset labels", () => {
  it("use the design's words, and call the pot-limit ceiling Pot", () => {
    expect(["Min", "½ Pot", "¾ Pot", "Max", "All-in"].map((l) => presetLabel(l, true))).toEqual(["Min", "½ pot", "¾ pot", "Pot", "All-in"]);
    expect(presetLabel("Max", false)).toBe("Max");
  });
});

describe("after the hand (H1, H2)", () => {
  it("H1: someone else wins at showdown", () => {
    const v = SCREENS.H1Showdown!.view;
    expect(consoleMode(v)).toBe("after-hand");
    expect(resultText(v)).toEqual({ kicker: "Showdown", title: "Maya wins 240", line: "Flush, ace high beats your pair of kings." });
    expect(heroWon(v)).toBe(0);
  });

  it("H2: a split pot names everyone who tied; desktop adds the hand", () => {
    const v = SCREENS.H2SplitPot!.view;
    expect(resultText(v)).toEqual({
      kicker: "Showdown",
      title: "Split pot",
      line: "You and Raj tie. 300 splits two ways, 150 each.",
      longLine: "You and Raj both have a queen-high straight. 300 splits two ways, 150 each.",
    });
    expect(heroWon(v)).toBe(150);
  });

  it("with more than two winners the pot shows its total; each seat shows its own share", () => {
    const v = SCREENS.H2SplitPot!.view;
    const hand = v.hand!;
    const r = hand.result!;
    const share = (seat: number) => ({ seat, amount: 100 });
    const three = { ...v, hand: { ...hand, result: { ...r, pots: [{ ...r.pots[0]!, portions: [{ ...r.pots[0]!.portions[0]!, winners: [1, 2, 7], shares: [1, 2, 7].map(share) }] }] } } };
    expect(potModel(v)!.amount).toBe("150 / 150");
    expect(potModel(three)).toMatchObject({ label: "Split pot · 3 ways", amount: "300" });
  });

  it("hand phrases read naturally", () => {
    expect(handPhrase("Straight, queen high")).toBe("a queen-high straight");
    expect(handPhrase("Flush, ace high")).toBe("an ace-high flush");
    expect(handPhrase("Full house, kings full of nines")).toBeNull();
  });
});

describe("run it twice vote (H3)", () => {
  it("takes over the console; votes listed with you last; the phone summary", () => {
    const v = SCREENS.H3RunItTwiceVote!.view;
    expect(consoleMode(v)).toBe("rit-vote");
    expect(toCome(v)).toBe("River to come");
    expect(ritVotes(v).map((r) => [r.name, r.vote])).toEqual([
      ["Maya", true],
      ["You", null],
    ]);
    expect(ritSummary(v)).toBe("Maya voted twice. Both must agree.");
    // Maya's seat is tagged All in (not Shown) while the vote runs.
    expect(seatModel(v, 6, NOW).pill).toEqual({ text: "All in", variant: "label" });
  });

  it("three players: everyone must agree; a folded player still sees the vote", () => {
    const base = SCREENS.H3RunItTwiceVote!.view;
    const v = { ...base, rit: { ...base.rit!, votes: [{ seat: 6, vote: false }, { seat: 3, vote: null }, { seat: 1, vote: true }] } };
    expect(ritSummary(v)).toBe("Maya voted once. Everyone must agree.");
    const folded = { ...base, you: { ...base.you, seat: 2, ritPending: false } };
    expect(consoleMode(folded)).toBe("rit-vote");
  });
});

describe("run it twice result (H4)", () => {
  const v = SCREENS.H4RunItTwiceResult!.view;
  it("a row per run: who, their hand, amount", () => {
    expect(runRows(v).map((r) => [r.tag, r.who, r.hand, r.amount, r.youWon])).toEqual([
      ["R1", "Maya", "Pair of kings", 356, false],
      ["R2", "You", "Straight, king high", 356, true],
    ]);
    expect(runSummary(v)).toBe("You split the pot");
    expect(heroRunHands(v)).toEqual([
      { name: "Run 1", hand: "High card, king" },
      { name: "Run 2", hand: "Straight, king high" },
    ]);
  });

  it("console words, board labels and per-run winning cards; your cards do not lift", () => {
    expect(resultText(v)).toEqual({
      kicker: "Ran it twice",
      title: "Pot split by run",
      line: "Run 1 goes to Maya with a pair of kings. Run 2 goes to you with a king-high straight. 356 each.",
    });
    const rows = boardModel(v);
    expect(rows.map((r) => r.winner)).toEqual(["Maya · Pair of kings", "You · Straight, king high"]);
    // Run 1: K 9 7 used (Maya), 4 2 not; run 2: K 9 Q used (you), 4 2 not.
    expect(rows[0]!.states).toEqual({ 0: "lifted", 1: "lifted", 2: "unused", 3: "unused", 4: "lifted" });
    expect(rows[1]!.states).toEqual({ 0: "lifted", 1: "lifted", 2: "unused", 3: "unused", 4: "lifted" });
    expect([...heroCards(v).lifted]).toEqual([]);
    expect(potModel(v)).toMatchObject({ label: "Pot · 356 per run", amount: "712" });
  });
});

describe("rabbit hunt and show cards (H5, H6)", () => {
  it("H5: uncontested win with the rabbit shown", () => {
    const v = SCREENS.H5RabbitHunt!.view;
    expect(potModel(v)).toMatchObject({ label: "You win", amount: "36", hand: "Uncontested" });
    expect(rabbitWords(v)).toBe("The rabbit: turn and river, shown for fun. They don't change the result.");
    expect(resultText(v)).toEqual({
      kicker: "Uncontested",
      title: "You win 36",
      line: "Everyone folded. The rabbit is shown for fun; it doesn't change the result.",
      longLine: "Everyone folded on the flop. The rabbit: turn and river, shown for fun. They don't change the result.",
    });
    expect(boardModel(v)[0]!.states).toEqual({ 3: "rabbit", 4: "rabbit" });
  });

  it("H6: another player's shown cards, in words without pronouns", () => {
    const v = SCREENS.H6ShowCards!.view;
    expect(shownByOthers(v)).toBe("Leo showed Q♣ Q♠.");
    expect(resultText(v)).toEqual({ kicker: "Uncontested", title: "You win 52", line: "Everyone folded on the turn." });
  });
});

describe("bomb pot (H7)", () => {
  it("the first flop decision explains the bomb pot; it stops once anyone bets", () => {
    const v = SCREENS.H7BombPot!.view;
    expect(consoleMode(v)).toBe("pre-actions");
    expect(bombIntro(v)).toEqual({ ante: 10, double: true });
    expect(potModel(v)).toMatchObject({ label: "Bomb pot", amount: "80" });
    expect(boardModel(v).map((r) => r.label)).toEqual(["Board 1", "Board 2"]);
    const bet = { ...v, hand: { ...v.hand!, currentBet: 20, seats: v.hand!.seats.map((x) => (x.seat === 2 ? { ...x, streetContribution: 20, lastAction: "BET" as const } : x)) } };
    expect(bombIntro(bet)).toBeNull();
  });
});

describe("7-2 bounty (H8)", () => {
  const v = SCREENS.H8Bounty!.view;
  it("the winner collects pot plus bounty; everyone else dealt in pays", () => {
    expect(bountyModel(v)).toEqual({ winner: 1, total: 35, each: 5, payers: [2, 3, 5, 6, 7, 8, 9] });
    expect(heroWon(v)).toBe(155);
    expect(potModel(v)).toMatchObject({ label: "You win", amount: "120" });
    expect(resultText(v)).toEqual({
      kicker: "7-2 bounty",
      title: "You win 155",
      line: "Pot 120 + bounty 35. Everyone dealt in pays 5 when 7-2 wins at showdown.",
      longLine: "Pot 120, plus the 7-2 bounty: everyone dealt in pays 5 when 7-2 wins at showdown.",
    });
    expect(seatModel(v, 5, NOW).pill).toEqual({ text: "−5", variant: "neutral" });
    expect(seatModel(v, 3, NOW)).toMatchObject({ result: "lose", pill: { text: "−5" } });
  });
});

describe("high hand (H10)", () => {
  it("names the new high hand for the hand it was made in only", () => {
    const v = SCREENS.H10HighHand!.view;
    expect(newHighHand(v)).toEqual({ holder: "Theo", hand: "Four of a kind, nines" });
    expect(resultText(v)).toEqual({
      kicker: "High hand",
      title: "Theo wins 180",
      line: "Four of a kind, nines. New high hand of the session.",
      longLine: "Four of a kind, nines is the new high hand of the session. It shows in the header until someone beats it.",
    });
    expect(newHighHand({ ...v, handNumber: v.handNumber + 1 })).toBeNull();
  });
});

describe("kickers after a showdown (owner request)", () => {
  it("same pair, decided by the kicker: both kickers in the sentence; yours under your hand", () => {
    const base = SCREENS.H1Showdown!.view;
    const r = base.hand!.result!;
    const v = {
      ...base,
      hand: {
        ...base.hand!,
        result: {
          ...r,
          pots: [{ ...r.pots[0]!, portions: [{ ...r.pots[0]!.portions[0]!, handName: "Pair of kings" }] }],
          reveals: [
            { seat: 6, cards: ["Kd", "As"], handNames: ["Pair of kings"], bestCards: [["Kh", "Kd", "As", "9s", "7h"]] },
            { seat: 1, cards: ["Kc", "Qd"], handNames: ["Pair of kings"], bestCards: [["Kh", "Kc", "Qd", "9s", "7h"]] },
          ],
        },
      },
    };
    expect(seatKicker(v, 1)).toBe("Queen kicker");
    expect(resultText(v)!.line).toBe("Pair of kings, ace kicker beats your pair of kings, queen kicker.");
    expect(seatKicker(SCREENS.H1Showdown!.view, 1)).toBe("Ace kicker");
    expect(seatKicker(SCREENS.H4RunItTwiceResult!.view, 1)).toBeNull(); // two runs: per-run hands instead
  });
});

describe("bad beat jackpot (H9)", () => {
  it("rows from the server's jackpotHit; your table share joins your +N", () => {
    const v = SCREENS.H9Jackpot!.view;
    expect(jackpotRows(v)).toEqual({
      total: 1200,
      rows: [
        { name: "Theo · Four of a kind, fours", role: "Lost the hand · 50%", amount: 600, cards: ["4c", "4h"] },
        { name: "Maya · Straight flush, king high", role: "Won the hand · 25%", amount: 300, cards: ["Qh", "Kh"] },
        { name: "Table share", role: "6 players dealt in · 50 each", amount: 300 },
      ],
    });
    expect(jackpotShare(v, 1)).toEqual({ amount: 50, as: "table" });
    expect(heroWon(v)).toBe(50);
    expect(jackpotRows({ ...v, jackpotHit: null })).toBeNull();
  });
});

describe("variants (V1-V3)", () => {
  it("PLO: pot-limit presets; the phone header names the game", () => {
    const v = SCREENS.V1PLOTurn!.view;
    expect(consoleMode(v)).toBe("turn");
    expect(presetLabel("Max", true)).toBe("Pot");
    expect(phoneGameLine(v)).toBe("PLO 1/2 · pot limit");
    expect(phoneGameLine(SCREENS.S6PreActions!.view)).toBeNull();
  });
  it("PLO showdown reminds that exactly two hole cards play", () => {
    expect(resultText(SCREENS.V2PLOShowdown!.view)).toMatchObject({
      title: "Maya wins 240",
      line: "Three of a kind, kings beats your pair of aces. Exactly two hole cards play.",
      longLine: "Three of a kind, kings beats your pair of aces. Omaha hands use exactly two hole cards and three from the board.",
    });
  });
  it("Pineapple discard: its own console, others' progress, Choosing / Done on seats", () => {
    const v = SCREENS.V3PineappleDiscard!.view;
    expect(consoleMode(v)).toBe("discard");
    expect(discardProgress(v)).toEqual({ done: 4, total: 6 });
    expect(phoneGameLine(v)).toBe("Pineapple 1/2 · discard");
    expect(seatModel(v, 5, NOW).pill).toEqual({ text: "Choosing", variant: "label" });
    expect(seatModel(v, 6, NOW).pill).toEqual({ text: "Done", variant: "label" });
  });
});

describe("Double Board Omaha (V4)", () => {
  it("boards split in words; board labels; your cards lift for the board you won", () => {
    const v = SCREENS.V4DoubleBoardOmaha!.view;
    expect(resultText(v)).toEqual({
      kicker: "Double board · showdown",
      title: "Boards split",
      line: "Board 1 goes to Maya with an ace-high flush. Board 2 goes to you with a queen-high straight. 180 each. Each board uses its own best two of your four hole cards.",
    });
    expect(boardModel(v).map((r) => r.winner)).toEqual(["Maya · Flush, ace high", "You · Straight, queen high"]);
    expect(runRows(v).map((r) => [r.tag, r.youWon])).toEqual([
      ["B1", false],
      ["B2", true],
    ]);
    expect([...heroCards(v).lifted].sort()).toEqual([2, 3]); // T♠ 9♥ played on board 2
    expect(potModel(v)).toMatchObject({ label: "Pot · 180 per board", amount: "360" });
  });

  it("says each board uses its own best two of four cards: to players dealt in, and to everyone else (2026-12-21)", () => {
    const v = SCREENS.V4DoubleBoardOmaha!.view;
    expect(resultText(v)!.line).toMatch(/ Each board uses its own best two of your four hole cards\.$/);
    expect(resultText({ ...v, you: { ...v.you, seat: null } })!.line).toMatch(/ Each board uses its own best two of each player's four hole cards\.$/);
    // Only at a showdown, and only in Double Board Omaha (a double-board bomb pot in Hold'em uses any five cards).
    expect(resultText({ ...v, hand: { ...v.hand!, result: { ...v.hand!.result!, endedBy: "FOLD" } } })?.line ?? "").not.toContain("Each board");
    expect(resultText({ ...v, hand: { ...v.hand!, variant: "NLHE" } })!.line).not.toContain("Each board");
    expect(boardRule(v)).toBe("Each board uses its own best two of your four hole cards.");
    expect(boardRule({ ...v, hand: { ...v.hand!, variant: "PLO4" } })).toBeNull();
  });
});

describe("sitting out (E4)", () => {
  it("says why: two timeouts, the host, or your own choice", () => {
    expect(sitOutText("timeouts", false)).toBe("You timed out twice in a row, so you were sat out. Your seat and stack are safe. You're not dealt in until you come back.");
    expect(sitOutText("timeouts", true)).toBe("You timed out twice in a row. Your seat and stack are safe.");
    expect(sitOutText("host", true)).toBe("The host marked you away. Your seat and stack are safe.");
    expect(sitOutText("self", false)).toBe("Your seat and stack are safe. You're not dealt in until you come back.");
    expect(sitOutText(undefined, true)).toBe("Your seat and stack are safe.");
  });
});

describe("paced runout", () => {
  it("the runoutPause token matches the server's pause between streets", async () => {
    const { TOKENS } = await import("../src/styles/tokens");
    const { RUNOUT_PAUSE_MS } = await import("@vegas/protocol");
    expect(TOKENS.motion.duration.runoutPause).toBe(RUNOUT_PAUSE_MS);
  });
});

describe("best hand during play (you.handBest, option B)", () => {
  const plo = SCREENS.V1PLOTurn!.view;
  const bomb = SCREENS.H7BombPot!.view;
  it("highlights your best five on the board and in your hand while the hand is live", async () => {
    const { bestCards, bestBadges } = await import("../src/game/tableModel");
    // Omaha pair of kings: only the pair is highlighted (your K and the board's K), never the kickers.
    expect([...heroCards(plo).best]).toEqual([1]);
    expect(boardModel(plo)[0]!.states).toEqual({ 0: "best" });
    expect([...bestCards(plo)![0]!]).toEqual(["Kc", "Kh"]);
    // Two boards: one set and one badge per board.
    expect(bestCards(bomb)).toHaveLength(2);
    expect(bestBadges(bomb.you.handLabel!)).toEqual([
      { tag: "B1", rank: "Pair of eights" },
      { tag: "B2", rank: "Pair of nines" },
    ]);
    expect(bestBadges("Two pair, kings and nines")).toEqual([{ rank: "Two pair, kings and nines" }]);
  });
  it("highlights the cards that make the ranking, not the kickers (owner, 2026-12-06)", async () => {
    const { rankingCards } = await import("../src/game/tableModel");
    expect(rankingCards(["Ah", "Kc", "Kh", "9s", "4d"])).toEqual(["Kc", "Kh"]); // pair
    expect(rankingCards(["Ks", "Kh", "9d", "9c", "4d"])).toEqual(["Ks", "Kh", "9d", "9c"]); // two pair
    expect(rankingCards(["Qd", "Qc", "Qh", "8s", "4d"])).toEqual(["Qd", "Qc", "Qh"]); // trips
    expect(rankingCards(["9c", "9d", "9h", "9s", "Ks"])).toEqual(["9c", "9d", "9h", "9s"]); // quads
    expect(rankingCards(["Qd", "Qc", "Qh", "8s", "8d"])).toHaveLength(5); // full house
    expect(rankingCards(["Ah", "Kh", "Th", "7h", "4h"])).toHaveLength(5); // flush
    expect(rankingCards(["5c", "4d", "3h", "2s", "Ac"])).toHaveLength(5); // wheel straight
    expect(rankingCards(["Kh", "Js", "Th", "9s", "4d"])).toEqual(["Kh"]); // high card: its top card
  });
  it("shows nothing after the hand (the showdown highlight takes over), when folded, or without handBest", async () => {
    const { bestCards } = await import("../src/game/tableModel");
    const done = SCREENS.H1Showdown!.view;
    expect(bestCards({ ...done, you: { ...done.you, handBest: [["Kh", "Kc", "Ah", "9s", "7h"]] } })).toBeNull();
    expect(bestCards({ ...plo, you: { ...plo.you, handBest: null } })).toBeNull();
    const folded = { ...plo, hand: { ...plo.hand!, seats: plo.hand!.seats.map((x) => (x.seat === 1 ? { ...x, folded: true } : x)) } };
    expect(heroCards(folded).best.size).toBe(0);
    expect(Object.values(boardModel(done)[0]!.states)).not.toContain("best");
  });
});

describe("disconnected players (QA-03)", () => {
  const drop = (view: typeof s6, seat: number) => ({ ...view, seats: view.seats.map((x) => (x.seat === seat && x.player ? { ...x, player: { ...x.player, connected: false } } : x)) });

  it("another player's dropped connection marks their seat offline; never your own", () => {
    const other = s6.seats.find((x) => x.player && x.seat !== s6.you.seat)!.seat;
    expect(seatModel(s6, other, NOW).offline).toBe(false);
    expect(seatModel(drop(s6, other), other, NOW).offline).toBe(true);
    expect(seatModel(drop(s6, other), other, NOW).pill).toEqual({ text: "Disconnected", variant: "label" }); // not "Away" (owner)
    expect(seatModel(drop(s6, s6.you.seat!), s6.you.seat!, NOW).offline).toBe(false);
  });
});
