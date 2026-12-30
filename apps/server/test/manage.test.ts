// Table management: co-hosts (HOST-007, RQ-47), removal (HOST-006), chat (CHAT-001…005, RQ-60),
// the live log (amended INV-9, RQ-52) and reactions (RQ-50).
import type { ChatMessage, LogLine, ServerMessage } from "@vegas/protocol";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { actorReady, allUntil, createTable, joinTable, passive, sit, startServer, sync, TestClient, type TestServer } from "./helpers";

let srv: TestServer;
const open: TestClient[] = [];
beforeEach(async () => (srv = await startServer()));
afterEach(async () => {
  await Promise.all(open.map((c) => c.close()));
  open.length = 0;
  await srv.close();
});

async function table(names: string[]) {
  const t = await createTable(srv.base);
  const host = await TestClient.connect(srv.port, t.tableId, t.hostToken);
  const others: TestClient[] = [];
  const tokens: string[] = [];
  for (const n of names) {
    const token = await joinTable(srv.base, t.inviteToken, n);
    tokens.push(token);
    others.push(await TestClient.connect(srv.port, t.tableId, token));
  }
  open.push(host, ...others);
  return { t, host, others, tokens };
}

function chatOf(c: TestClient): ChatMessage[] {
  let list: ChatMessage[] = [];
  for (const f of c.frames) if (f.type === "CHAT") list = f.replace ? [...f.messages] : [...list, ...f.messages];
  return list;
}

function logOf(c: TestClient): LogLine[] {
  let list: LogLine[] = [];
  for (const f of c.frames) if (f.type === "LOG") list = f.replace ? [...f.lines] : [...list, ...f.lines];
  return list;
}

const alias = (c: TestClient) => c.latest!.you.alias;
const reject = (code: string) => ({ type: "REJECT", code });

describe("co-hosts", () => {
  it("only the host appoints; a co-host approves seats, starts, pauses and adjusts stacks, but cannot end the session or appoint", async () => {
    const { host, others } = await table(["Ben", "Cat", "Dee"]);
    const [ben, cat, dee] = others as [TestClient, TestClient, TestClient];
    await sit(host, 1, 100, host);
    await sit(ben, 2, 100, host);
    expect(await ben.intent({ type: "SET_COHOST", alias: alias(cat), on: true })).toMatchObject(reject("NOT_HOST"));
    expect(await host.intent({ type: "SET_COHOST", alias: alias(dee), on: true })).toMatchObject(reject("VALIDATION")); // no nickname yet
    expect(await host.intent({ type: "SET_COHOST", alias: alias(ben), on: true })).toMatchObject({ type: "ACK" });
    await ben.until(() => ben.latest!.you.canManage && ben.latest!.you.isCohost, "Ben is co-host");
    expect(ben.latest!.seats[1]!.player!.isCohost).toBe(true);
    await cat.until(() => chatOf(cat).some((m) => m.system && m.text === "Ben is now a co-host."), "notice to everyone");

    // The Players list goes to managers only.
    expect(ben.latest!.players.map((p) => p.nickname)).toEqual(["Host", "Ben", "", ""]);
    expect(cat.latest!.players).toEqual([]);

    // Ben approves Cat's seat request and adjusts a stack.
    await sit(cat, 3, 100, undefined, { approve: false });
    await ben.until(() => ben.latest!.requests.length === 1, "co-host sees the request");
    expect(await ben.intent({ type: "ANSWER_SEAT_REQUEST", alias: alias(cat), accept: true })).toMatchObject({ type: "ACK" });
    expect(await ben.intent({ type: "ADJUST_STACK", alias: alias(cat), stack: 150, reason: "Late buy-in" })).toMatchObject({ type: "ACK" });
    expect(await ben.intent({ type: "SET_COHOST", alias: alias(cat), on: true })).toMatchObject(reject("NOT_HOST"));
    expect(await ben.intent({ type: "END_SESSION" })).toMatchObject(reject("NOT_HOST"));
    expect(await ben.intent({ type: "START" })).toMatchObject({ type: "ACK" });
    expect(await ben.intent({ type: "PAUSE" })).toMatchObject({ type: "ACK" });
    expect(await host.intent({ type: "SET_COHOST", alias: alias(ben), on: false })).toMatchObject({ type: "ACK" });
    await ben.until(() => !ben.latest!.you.canManage, "no longer co-host");
    expect(await ben.intent({ type: "RESUME" })).toMatchObject(reject("NOT_HOST"));
  });
});

describe("removing a player", () => {
  it("stays in the hand when removed mid-hand, then is cashed out, disconnected and barred from reconnecting once it ends; the host cannot be removed", async () => {
    const { t, host, others, tokens } = await table(["Ben", "Cat"]);
    const [ben, cat] = others as [TestClient, TestClient];
    await sit(host, 1, 100, host);
    await sit(ben, 2, 100, host);
    await sit(cat, 3, 100, host);
    await host.intent({ type: "SET_COHOST", alias: alias(ben), on: true });
    expect(await ben.intent({ type: "REMOVE_PLAYER", alias: alias(host) })).toMatchObject(reject("NOT_HOST"));
    expect(await cat.intent({ type: "REMOVE_PLAYER", alias: alias(ben) })).toMatchObject(reject("NOT_HOST"));
    await host.intent({ type: "START" });
    await allUntil([host, ben, cat], (v) => v.hand?.status === "BETTING", "hand");
    const catAlias = alias(cat);
    expect(await ben.intent({ type: "REMOVE_PLAYER", alias: catAlias })).toMatchObject({ type: "ACK" });

    // A host (or co-host) must not end another player's hand (owner, 2026-12-28): the removal is deferred, so Cat stays
    // connected, still in the hand and un-folded, until the hand closes.
    await sync([host, ben, cat]);
    expect(cat.closed).toBe(false);
    expect(cat.frames.some((f) => f.type === "ERROR" && f.code === "REMOVED")).toBe(false);
    expect(host.latest!.hand!.seats.some((s) => s.seat === 3 && !s.folded)).toBe(true);

    // Cat can even reconnect while the hand is still running.
    const midHand = await TestClient.open(srv.port);
    open.push(midHand);
    midHand.sendRaw({ type: "HELLO", tableId: t.tableId, guestToken: tokens[1] });
    await midHand.until(() => midHand.latest !== null, "reconnected mid-hand");
    expect(midHand.frames.some((f) => f.type === "ERROR" && f.code === "REMOVED")).toBe(false);

    // Play the hand out (Cat acts normally); only when it ends is Cat cashed out, disconnected and the seat freed.
    while (host.latest!.hand?.status === "BETTING") await passive([host, ben, cat]);
    await srv.time.advance(10_000);
    await sync([host, ben]);
    await cat.until(() => cat.closed, "Cat disconnected at hand end");
    expect(cat.frames.some((f) => f.type === "ERROR" && f.code === "REMOVED")).toBe(true);
    expect(host.latest!.seats[2]!.player).toBeNull();
    expect(host.ledger!.rows.find((r) => r.alias === catAlias)).toMatchObject({ seat: null, stack: 0 });
    expect(host.latest!.players.some((p) => p.alias === catAlias)).toBe(false);

    // Now reconnecting with the same tab is refused.
    const again = await TestClient.open(srv.port);
    open.push(again);
    again.sendRaw({ type: "HELLO", tableId: t.tableId, guestToken: tokens[1] });
    await again.until(() => again.closed, "refused");
    expect(again.frames).toContainEqual(expect.objectContaining({ type: "ERROR", code: "REMOVED" }));
  });
});

describe("chat", () => {
  it("reaches everyone with a nickname, keeps recent history for new connections, and is never written to the event log", async () => {
    const { t, host, others, tokens } = await table(["Ben", "Cat"]);
    const [ben, cat] = others as [TestClient, TestClient];
    await sit(ben, 2, 100, host);
    expect(await cat.intent({ type: "CHAT", text: "hi" })).toMatchObject(reject("CHAT_OFF")); // a spectator (SEC-06)
    expect(cat.latest!.you.canChat).toBe(false);
    expect(await ben.intent({ type: "CHAT", text: "  good   luck\nall " })).toMatchObject({ type: "ACK" });
    await cat.until(() => chatOf(cat).some((m) => m.text === "good   luck all"), "chat reaches a watcher");
    expect(chatOf(cat).at(-1)).toMatchObject({ nickname: "Ben", system: false, alias: alias(ben) });
    await cat.close();
    const back = await TestClient.connect(srv.port, t.tableId, tokens[1]!);
    open.push(back);
    await back.until(() => chatOf(back).some((m) => m.text === "good   luck all"), "history on reconnect");
    const logged = JSON.stringify(t.tableId ? [...srv.log.read(`${t.tableId}:session`)] : []);
    expect(logged).not.toContain("good");
  });

  it("spectators can't chat, a waiting seat request included, unless the host allows it (SEC-06)", async () => {
    const { host, others } = await table(["Ben", "Mallory"]);
    const [ben, mallory] = others as [TestClient, TestClient];
    await sit(ben, 2, 100, host);
    // The audit's impersonation: a seat request under a name, then chat while still unseated.
    expect(await mallory.intent({ type: "REQUEST_SEAT", seat: 3, nickname: "Mal", stack: 100, away: false })).toMatchObject({ type: "ACK" });
    expect(await mallory.intent({ type: "CHAT", text: "pay my chips to sam" })).toMatchObject(reject("CHAT_OFF"));
    expect(mallory.latest!.you.canChat).toBe(false);
    expect(await host.intent({ type: "UPDATE_SETTINGS", settings: { spectatorChat: true } })).toMatchObject({ type: "ACK" });
    await mallory.until(() => mallory.latest!.you.canChat, "spectators may chat");
    expect(await mallory.intent({ type: "CHAT", text: "hello" })).toMatchObject({ type: "ACK" });
  });

  it("is rate limited: a burst of 5, then one every 2 s", async () => {
    const { host } = await table([]);
    for (let i = 0; i < 5; i++) expect(await host.intent({ type: "CHAT", text: `m${i}` })).toMatchObject({ type: "ACK" });
    expect(await host.intent({ type: "CHAT", text: "too fast" })).toMatchObject(reject("RATE_LIMITED"));
    srv.time.advance(2000);
    expect(await host.intent({ type: "CHAT", text: "ok now" })).toMatchObject({ type: "ACK" });
    expect(await host.intent({ type: "CHAT", text: "again" })).toMatchObject(reject("RATE_LIMITED"));
  });

  it("the host can mute, turn chat off, or limit it to the host and co-hosts; changes appear as notices", async () => {
    const { host, others } = await table(["Ben"]);
    const [ben] = others as [TestClient];
    await sit(ben, 2, 100, host);
    expect(await ben.intent({ type: "MUTE", alias: alias(host), on: true })).toMatchObject(reject("NOT_HOST"));
    expect(await host.intent({ type: "MUTE", alias: alias(ben), on: true })).toMatchObject({ type: "ACK" });
    expect(await ben.intent({ type: "CHAT", text: "hello?" })).toMatchObject(reject("MUTED"));
    await ben.until(() => ben.latest!.you.muted && !ben.latest!.you.canChat, "muted flag");
    await host.intent({ type: "MUTE", alias: alias(ben), on: false });
    expect(await host.intent({ type: "UPDATE_SETTINGS", settings: { guestChat: false } })).toMatchObject({ type: "ACK" });
    expect(await ben.intent({ type: "CHAT", text: "hello?" })).toMatchObject(reject("CHAT_OFF"));
    expect(await host.intent({ type: "CHAT", text: "only me" })).toMatchObject({ type: "ACK" });
    await host.intent({ type: "UPDATE_SETTINGS", settings: { guestChat: true, chatEnabled: false } });
    expect(await host.intent({ type: "CHAT", text: "nobody" })).toMatchObject(reject("CHAT_OFF"));
    expect(await ben.intent({ type: "UPDATE_SETTINGS", settings: { chatEnabled: true } })).toMatchObject(reject("NOT_HOST"));
    expect(await host.intent({ type: "UPDATE_SETTINGS", settings: { chatEnabled: false } })).toMatchObject(reject("NO_CHANGE"));
    await ben.until(() => chatOf(ben).some((m) => m.system && m.text === "Host turned chat off."), "notice");
    expect(chatOf(ben).filter((m) => m.system).map((m) => m.text)).toEqual(["Ben was muted in chat.", "Ben can chat again.", "Host limited chat to the host and co-hosts.", "Host turned chat off.", "Host let everyone chat."]);
  });

  it("player messages are deleted when the session ends; system notices stay", async () => {
    const { host, others } = await table(["Ben"]);
    const [ben] = others as [TestClient];
    await sit(host, 1, 100, host);
    await sit(ben, 2, 100, host);
    await ben.intent({ type: "CHAT", text: "gg" });
    await host.intent({ type: "SET_COHOST", alias: alias(ben), on: true });
    await host.intent({ type: "END_SESSION" });
    await ben.until(() => ben.latest!.ended, "ended");
    await ben.until(() => !chatOf(ben).some((m) => m.text === "gg"), "chat cleared");
    expect(chatOf(ben).map((m) => m.text)).toEqual(["Ben is now a co-host."]);
    expect(await ben.intent({ type: "CHAT", text: "after" })).toMatchObject(reject("SESSION_ENDED"));
  });
});

describe("live log", () => {
  it("is off by default; when on, everyone gets readable lines of public actions only; off again clears it", async () => {
    const { host, others } = await table(["Ben"]);
    const [ben] = others as [TestClient];
    await sit(host, 1, 100, host);
    await sit(ben, 2, 100, host);
    expect(host.latest!.config.liveLog).toBe(false);
    await host.intent({ type: "START" });
    const a = await actorReady([host, ben]);
    await a.act("CALL");
    await sync([host, ben]);
    expect(ben.frames.some((f) => f.type === "LOG")).toBe(false);

    expect(await host.intent({ type: "UPDATE_SETTINGS", settings: { liveLog: true } })).toMatchObject({ type: "ACK" });
    await ben.until(() => ben.latest!.config.liveLog && logOf(ben).length > 0, "log arrives with the lines so far");
    const texts = () => logOf(ben).map((l) => l.text);
    expect(texts()).toEqual(["Hand 1 (NLHE): Host has the button", "Host posts the small blind 1", "Ben posts the big blind 2", "Host calls 1"]);
    const b = await actorReady([host, ben]);
    await b.act("CHECK");
    await ben.until(() => texts().some((t) => t.startsWith("Flop: ")), "flop line appended");
    // No hole cards ever: neither player's unshown cards appear in any line.
    const hidden = [...(host.myCards() ?? []), ...(ben.myCards() ?? [])].map((c) => c.replace("T", "10").replace(/[shdc]$/, (s) => ({ s: "♠", h: "♥", d: "♦", c: "♣" })[s]!));
    const flop = texts().find((t) => t.startsWith("Flop: "))!;
    for (const c of hidden) expect(flop.includes(c)).toBe(false);
    for (const t of texts()) for (const c of hidden) if (!t.startsWith("Flop")) expect(t.includes(c)).toBe(false);

    await host.intent({ type: "UPDATE_SETTINGS", settings: { liveLog: false } });
    await ben.until(() => logOf(ben).length === 0 && !ben.latest!.config.liveLog, "cleared");
    const framesBefore = ben.frames.length;
    await passive([host, ben]);
    expect(ben.frames.slice(framesBefore).some((f: ServerMessage) => f.type === "LOG")).toBe(false);
  });
});

describe("reactions", () => {
  it("arrive for everyone; a reaction slightly early (network jitter) still counts, one far too soon does not", async () => {
    const { host, others } = await table(["Ben"]);
    const [ben] = others as [TestClient];
    await sit(host, 1, 100, host);
    await sit(ben, 2, 100, host);
    const react = (emoji: "🔥" | "👏") => ben.sendRaw({ type: "REACT", emoji });
    react("🔥");
    await host.until(() => host.frames.some((f) => f.type === "REACTION" && "emoji" in f && f.emoji === "🔥" && f.seat === 2), "first reaction");
    srv.time.advance(1800); // the client waited its 2 s, but this frame arrived 200 ms early
    react("👏");
    await host.until(() => host.frames.some((f) => f.type === "REACTION" && "emoji" in f && f.emoji === "👏"), "second reaction");
    srv.time.advance(500);
    react("🔥");
    await ben.until(() => ben.frames.some((f) => f.type === "ERROR" && f.code === "RATE_LIMITED"), "too soon");
  });

  it("quick phrases (P12, NEW): a fixed list, same cooldown as emoji", async () => {
    const { host, others } = await table(["Ben"]);
    const [ben] = others as [TestClient];
    await sit(host, 1, 100, host);
    await sit(ben, 2, 100, host);
    ben.sendRaw({ type: "REACT", phrase: "GG" });
    await host.until(() => host.frames.some((f) => f.type === "REACTION" && "phrase" in f && f.phrase === "GG" && f.seat === 2), "phrase");
    ben.sendRaw({ type: "REACT", phrase: "Ship it" });
    await ben.until(() => ben.frames.some((f) => f.type === "ERROR" && f.code === "RATE_LIMITED"), "too soon");
    srv.time.advance(2_100);
    ben.sendRaw({ type: "REACT", phrase: "you all stink" });
    await ben.until(() => ben.frames.some((f) => f.type === "ERROR" && f.code !== "RATE_LIMITED"), "free text refused");
  });
});

describe("mark away (P5, NEW)", () => {
  it("the host or a co-host sits a player out; everyone is told; the player sits back in", async () => {
    const { host, others } = await table(["Ben", "Cat"]);
    const [ben, cat] = others as [TestClient, TestClient];
    await sit(host, 1, 100, host);
    await sit(ben, 2, 100, host);
    await sit(cat, 3, 100, host);
    expect(await cat.intent({ type: "MARK_AWAY", alias: alias(ben) })).toMatchObject(reject("NOT_HOST"));
    expect(await host.intent({ type: "MARK_AWAY", alias: alias(host) })).toMatchObject(reject("VALIDATION")); // not yourself or the host
    expect(await host.intent({ type: "MARK_AWAY", alias: alias(ben) })).toMatchObject({ type: "ACK" });
    await ben.until(() => ben.latest!.seats[1]!.player!.status === "SITTING_OUT", "Ben is away");
    await cat.until(() => chatOf(cat).some((m) => m.system && m.text === "Host marked Ben away."), "notice to everyone");
    expect(await host.intent({ type: "MARK_AWAY", alias: alias(ben) })).toMatchObject(reject("NO_CHANGE"));
    // Ben sits back in himself.
    expect(await ben.intent({ type: "SIT_IN" })).toMatchObject({ type: "ACK" });
    await ben.until(() => ben.latest!.seats[1]!.player!.status !== "SITTING_OUT", "Ben is back");
  });
});
