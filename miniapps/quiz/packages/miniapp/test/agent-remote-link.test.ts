// The wire of door B (agent/remote-link.ts; agents PLAN AG-07) against a fake socket and a faked clock: the hello,
// every frame of the relay — the question about a sign-in and the list of the allowed ones too —, the person's
// answers as frames, the keep-alive, the quiet reconnect with its backoff, what stops it, and an answer that
// never leaves as an oversized frame.
import { APP_FRAME_MAX_BYTES, KEEPALIVE, PROTOCOL, RESULT_TEXT_MAX, readFrame, wrapFrame } from "@simeonts/quizzard-quiz-agent-link";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type LinkHandlers, PING_EVERY_MS, PING_WAIT_MS, RECONNECT_BASE_MS, RECONNECT_CAP_MS, STABLE_MS, TEXT_CUT, WAKE_WAIT_MS, answerFrame, linkAddress, openLink, reconnectDelay, resultFrame } from "../src/agent/remote-link.ts";
import { DATA_LEFT_OUT } from "../src/agent/webmcp.ts";
import { type FakeRelay, fakeRelay } from "./agent-relay.ts";

const ADDRESS = "wss://relay.test/link?device=x";
const HELLO = wrapFrame({ t: "hello", key: "A".repeat(22), tools: [] });

/** A link over the fake relay, with everything it told its owner. */
function linked(relay: FakeRelay = fakeRelay()) {
  const told: string[] = [];
  const handlers: LinkHandlers = {
    onWelcome: () => told.push("welcome"),
    onAsking: (ask) => told.push(`asking ${JSON.stringify(ask)}`),
    onLinks: (links) => told.push(`links ${JSON.stringify(links)}`),
    onLinked: (host) => told.push(`linked ${host}`),
    onCall: (id, name, input) => told.push(`call ${id} ${name} ${JSON.stringify(input)}`),
    onCancel: (id) => told.push(`cancel ${id}`),
    onInbox: (items) => told.push(`inbox ${items.map((item) => item.id).join(",")}`),
    onAway: (why) => told.push(`away ${why}`),
    onBye: (why) => told.push(`bye ${why}`),
  };
  const link = openLink(ADDRESS, () => HELLO, handlers, { createSocket: relay.createSocket, random: () => 0, now: () => Date.now(), isOnline: () => relay.online, isVisible: () => relay.visible });
  return { relay, link, told };
}

/** A link the relay has welcomed. */
function welcomed(relay: FakeRelay = fakeRelay()) {
  const made = linked(relay);
  relay.last().open();
  relay.last().say({ t: "welcome" });
  return made;
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("opening the link", () => {
  it("says hello first, and is usable only once the relay welcomed it", () => {
    const { relay, link, told } = linked();
    const socket = relay.last();
    expect([socket.url, socket.sent]).toEqual([ADDRESS, []]);
    socket.open();
    expect(socket.sent).toEqual([HELLO]);
    expect(link.send("early")).toBe(false);
    // Nothing but the welcome counts before the welcome.
    socket.say({ t: "call", id: "c1", name: "list_quizzes", input: {} });
    socket.say({ t: "linked", host: "claude.ai" });
    expect(told).toEqual([]);
    socket.say({ t: "welcome" });
    socket.say({ t: "welcome" });
    expect(told).toEqual(["welcome"]);
    expect(link.send("a frame")).toBe(true);
    expect(socket.sent.at(-1)).toBe("a frame");
  });

  it("puts the hash of the key in the address, never the key, over the relay's WebSocket twin", async () => {
    vi.useRealTimers();
    const key = "Zm9vYmFyYmF6cXV4cXV1eA";
    const address = await linkAddress("https://agents.example", key);
    expect(address).toMatch(/^wss:\/\/agents\.example\/link\?device=[A-Za-z0-9_-]{43}$/);
    expect(address).not.toContain(key);
    expect(await linkAddress("http://localhost:8789", key)).toMatch(/^ws:\/\/localhost:8789\/link\?device=/);
    expect(await linkAddress("https://agents.example", key)).toBe(address);
  });
});

describe("the relay's frames", () => {
  it("each reaches the owner: asking, links, linked, call, cancel", () => {
    const { relay, told } = welcomed();
    const ask = { link: "L".repeat(22), host: "claude.ai", name: "Claude", verified: false };
    relay.last().say({ t: "asking", ...ask });
    relay.last().say({ t: "links", links: [{ ...ask, since: 5 }] });
    expect(told.splice(1)).toEqual([`asking ${JSON.stringify(ask)}`, `links ${JSON.stringify([{ ...ask, since: 5 }])}`]);
    relay.last().say({ t: "linked", host: "claude.ai" });
    relay.last().say({ t: "call", id: "c1", name: "get_quiz", input: { quizId: "q" } });
    relay.last().say({ t: "cancel", id: "c1" });
    expect(told).toEqual(["welcome", "linked claude.ai", 'call c1 get_quiz {"quizId":"q"}', "cancel c1"]);
  });

  it("nothing but the welcome is heard before the welcome: a question that comes first is dropped", () => {
    const { relay, told } = linked();
    relay.last().open();
    relay.last().say({ t: "asking", link: "L".repeat(22), host: "claude.ai", name: "", verified: false });
    relay.last().say({ t: "links", links: [] });
    expect(told).toEqual([]);
  });

  it("a question whose name could mislead the eye is no frame of the relay's: it is dropped whole", () => {
    const { relay, told } = welcomed();
    for (const name of ["Claude\u202Eia.edualc", "x".repeat(200), "a\u200Bb", " padded "]) relay.last().text(wrapFrame({ t: "asking", link: "L".repeat(22), host: "claude.ai", name, verified: false }));
    relay.last().text(wrapFrame({ t: "asking", link: "L".repeat(22), host: "Claude.ai/<b>", name: "", verified: false }));
    expect(told).toEqual(["welcome"]);
  });

  it("the person's answers are frames the relay reads: allow, refuse, drop, each with the sign-in's id", () => {
    for (const t of ["allow", "refuse", "drop"] as const) expect(readFrame(answerFrame(t, "L".repeat(22)), "appUp", APP_FRAME_MAX_BYTES)?.message).toEqual({ t, link: "L".repeat(22) });
  });

  it("drops what is not a frame of the relay's: other JSON, an unknown message, an app's own frame, bytes", () => {
    const { relay, told } = welcomed();
    const socket = relay.last();
    socket.text("not json");
    socket.text(JSON.stringify({ t: "call", id: "c1", name: "get_quiz", input: {} }));
    socket.text(wrapFrame({ t: "bye" }));
    socket.text(JSON.stringify({ mark: "quizmage-agent", v: PROTOCOL, t: "call", id: "c1", name: "get_quiz", input: {}, extra: 1 }));
    socket.onmessage?.(new MessageEvent("message", { data: new ArrayBuffer(4) }));
    expect(told).toEqual(["welcome"]);
    expect(socket.closedWith).toBeNull();
  });

  it.each(["version", "replaced", "disconnected", "budget", "silent"] as const)("bye %s ends the link for good: told once, the socket closed, nothing tried again", (why) => {
    const { relay, link, told } = welcomed();
    relay.last().say({ t: "bye", why });
    expect(told).toEqual(["welcome", `bye ${why}`]);
    expect(relay.last().closedWith).toBe(1000);
    vi.advanceTimersByTime(10 * RECONNECT_CAP_MS);
    link.wake();
    expect(relay.sockets).toHaveLength(1);
    expect(link.send("late")).toBe(false);
  });

  it("a budget bye in place of the welcome ends it too", () => {
    const { relay, told } = linked();
    relay.last().open();
    relay.last().say({ t: "bye", why: "budget" });
    expect(told).toEqual(["bye budget"]);
  });

  it("a frame in a version this app does not read means the app must update", () => {
    const { relay, told } = linked();
    relay.last().open();
    relay.last().say({ t: "welcome" }, PROTOCOL + 1);
    expect(told).toEqual(["bye version"]);
    vi.advanceTimersByTime(10 * RECONNECT_CAP_MS);
    expect(relay.sockets).toHaveLength(1);
  });
});

describe("a lost link", () => {
  it("is tried again quietly, each wait twice the last up to the cap", () => {
    const { relay, told } = linked();
    const waits = [0, 1, 2, 3, 4, 5, 6, 7].map((attempt) => reconnectDelay(attempt, 0));
    expect(waits).toEqual([500, 1_000, 2_000, 4_000, 8_000, 16_000, 30_000, 30_000]);
    // The jitter keeps a random half: never more than the whole wait, never less than half of it.
    expect(reconnectDelay(0, 0.999)).toBeLessThanOrEqual(RECONNECT_BASE_MS);
    expect(reconnectDelay(40, 0.999)).toBeLessThanOrEqual(RECONNECT_CAP_MS);
    expect(reconnectDelay(40, 0.999)).toBeGreaterThan(RECONNECT_CAP_MS * 0.99);
    for (const [index, wait] of waits.entries()) {
      relay.last().lose();
      expect(relay.sockets).toHaveLength(index + 1);
      vi.advanceTimersByTime(wait - 1);
      expect(relay.sockets).toHaveLength(index + 1);
      vi.advanceTimersByTime(1);
      expect(relay.sockets).toHaveLength(index + 2);
    }
    expect(told.every((line) => line === "away lost")).toBe(true);
  });

  it("starts the backoff again only after the link was up for a while", () => {
    const { relay } = welcomed();
    // Up, then lost at once, three times: the waits grow though each try was welcomed.
    for (const wait of [500, 1_000, 2_000]) {
      relay.last().lose();
      vi.advanceTimersByTime(wait);
      relay.last().open();
      relay.last().say({ t: "welcome" });
    }
    expect(relay.sockets).toHaveLength(4);
    vi.advanceTimersByTime(STABLE_MS);
    relay.last().say({ t: "linked", host: "claude.ai" });
    relay.last().lose();
    vi.advanceTimersByTime(500);
    expect(relay.sockets).toHaveLength(5);
  });

  it("waits for the network when the device is offline, and comes back when woken", () => {
    const { relay, link, told } = welcomed();
    relay.online = false;
    relay.last().lose();
    expect(told.at(-1)).toBe("away offline");
    vi.advanceTimersByTime(10 * RECONNECT_CAP_MS);
    link.wake();
    expect(relay.sockets).toHaveLength(1);
    relay.online = true;
    link.wake();
    expect(relay.sockets).toHaveLength(2);
    relay.last().open();
    relay.last().say({ t: "welcome" });
    expect(told.filter((line) => line === "welcome")).toHaveLength(2);
  });

  it("is not tried again by a hidden page until the page is back", () => {
    const { relay, link } = welcomed();
    relay.visible = false;
    relay.last().lose();
    vi.advanceTimersByTime(10 * RECONNECT_CAP_MS);
    expect(relay.sockets).toHaveLength(1);
    relay.visible = true;
    link.wake();
    expect(relay.sockets).toHaveLength(2);
  });

  it("a wake during the wait tries at once, and the wait's own try does not come on top", () => {
    const { relay, link } = welcomed();
    relay.last().lose();
    link.wake();
    expect(relay.sockets).toHaveLength(2);
    vi.advanceTimersByTime(RECONNECT_CAP_MS);
    expect(relay.sockets).toHaveLength(2);
  });

  it("a browser that refuses to make the socket counts as lost", () => {
    const relay = fakeRelay();
    let refuse = true;
    const told: string[] = [];
    const nothing = (): void => undefined;
    openLink(ADDRESS, () => HELLO, { onWelcome: nothing, onAsking: nothing, onLinks: nothing, onLinked: nothing, onCall: nothing, onCancel: nothing, onInbox: nothing, onBye: nothing, onAway: (why) => told.push(why) }, {
      createSocket: (url) => {
        if (refuse) throw new DOMException("blocked", "SecurityError");
        return relay.createSocket(url);
      },
      random: () => 0, isOnline: () => true, isVisible: () => true,
    });
    expect(told).toEqual(["lost"]);
    refuse = false;
    vi.advanceTimersByTime(500);
    expect(relay.sockets).toHaveLength(1);
  });
});

describe("the keep-alive", () => {
  it("pings while the link is up; an answer keeps it, silence loses it", () => {
    const { relay, told } = welcomed();
    const socket = relay.last();
    vi.advanceTimersByTime(PING_EVERY_MS);
    expect(socket.sent.at(-1)).toBe(KEEPALIVE.ping);
    socket.text(KEEPALIVE.pong);
    vi.advanceTimersByTime(PING_WAIT_MS);
    expect(told).toEqual(["welcome"]);
    vi.advanceTimersByTime(PING_EVERY_MS - PING_WAIT_MS);
    expect(socket.sent.filter((text) => text === KEEPALIVE.ping)).toHaveLength(2);
    vi.advanceTimersByTime(PING_WAIT_MS);
    expect(told).toEqual(["welcome", "away lost"]);
    expect(socket.closedWith).toBe(1000);
  });

  it("a page that came back checks an open link at once", () => {
    const { relay, link, told } = welcomed();
    link.wake();
    expect(relay.last().sent.at(-1)).toBe(KEEPALIVE.ping);
    // Any frame is an answer.
    relay.last().say({ t: "linked", host: "chatgpt.com" });
    vi.advanceTimersByTime(WAKE_WAIT_MS);
    expect(told).toEqual(["welcome", "linked chatgpt.com"]);
    link.wake();
    vi.advanceTimersByTime(WAKE_WAIT_MS);
    expect(told.at(-1)).toBe("away lost");
  });
});

describe("closing from this end", () => {
  it("says bye, closes the socket and is silent from then on", () => {
    const { relay, link, told } = welcomed();
    const socket = relay.last();
    link.close();
    expect(socket.framesOf("bye")).toHaveLength(1);
    expect(socket.closedWith).toBe(1000);
    socket.lose();
    link.wake();
    vi.advanceTimersByTime(10 * RECONNECT_CAP_MS);
    expect([relay.sockets.length, told, link.send("late")]).toEqual([1, ["welcome"], false]);
  });

  it("during a wait, takes the wait back", () => {
    const { relay, link } = welcomed();
    relay.last().lose();
    link.close();
    vi.advanceTimersByTime(10 * RECONNECT_CAP_MS);
    expect(relay.sockets).toHaveLength(1);
  });
});

describe("an answer as a frame", () => {
  const read = (frame: string) => readFrame(frame, "appUp", APP_FRAME_MAX_BYTES)?.message;

  it("carries the call's id, the sentence and the data", () => {
    expect(read(resultFrame("c1", { ok: true, text: "Made.", data: { quizId: "q1" } }))).toEqual({ t: "result", id: "c1", ok: true, text: "Made.", data: { quizId: "q1" } });
    expect(read(resultFrame("c2", { ok: true, text: "Done." }))).toEqual({ t: "result", id: "c2", ok: true, text: "Done." });
    expect(read(resultFrame("c3", { ok: false, text: "Nothing was changed: no such quiz." }))).toEqual({ t: "result", id: "c3", ok: false, text: "Nothing was changed: no such quiz." });
  });

  it("cuts a sentence longer than a frame takes, and says so", () => {
    const frame = read(resultFrame("c1", { ok: false, text: "x".repeat(RESULT_TEXT_MAX + 500) }));
    expect(frame?.t === "result" && frame.text.length).toBe(RESULT_TEXT_MAX);
    expect(frame?.t === "result" && frame.text.endsWith(`\n${TEXT_CUT}`)).toBe(true);
  });

  it("leaves out data that would make the frame too large, and says so: never an oversized frame", () => {
    const huge = { rows: Array.from({ length: 2_000 }, (_, index) => `${String(index)} ${"ж".repeat(60)}`) };
    for (const text of ["Here is the round.", "y".repeat(RESULT_TEXT_MAX)]) {
      const written = resultFrame("c1", { ok: true, text, data: huge });
      expect(new TextEncoder().encode(written).length).toBeLessThanOrEqual(APP_FRAME_MAX_BYTES);
      const frame = read(written);
      expect(frame?.t === "result" && frame.ok && frame.data === undefined && frame.text.endsWith(`\n${DATA_LEFT_OUT}`) && frame.text.length <= RESULT_TEXT_MAX).toBe(true);
    }
    expect(read(resultFrame("c1", { ok: true, text: "Here is the round.", data: huge }))).toMatchObject({ text: `Here is the round.\n${DATA_LEFT_OUT}` });
  });

  it("leaves out data that is not plain JSON instead of failing", () => {
    const loop: Record<string, unknown> = {};
    loop["self"] = loop;
    // A catalogue's tool never answers so; a frame must still leave.
    const frame = read(resultFrame("c1", { ok: true, text: "Done.", data: loop as never }));
    expect(frame).toEqual({ t: "result", id: "c1", ok: true, text: `Done.\n${DATA_LEFT_OUT}` });
  });
});
