// @vitest-environment jsdom
// Door B, assistants outside the browser through the relay (agent/remote.ts, agent/remote-row.ts; agents PLAN AG-07),
// against a fake relay: the key, the code and its three steps, every frame, a call through to the creator's session,
// the states of the row, what the device remembers, what "Stop", "Disconnect" and the beta switch going off end at
// the relay — also with no network — and the two doors holding one session. The person's yes to each sign-in (the
// question, the row while it waits, the list of the assistants let in) is agent-remote-allow.test.ts.
import { PROTOCOL, isDeviceKey } from "@simeonts/quizzard-quiz-agent-link";
import { TOOLS } from "@simeonts/quizzard-quiz-agent-tools";
import { afterEach, describe, expect, it, vi } from "vitest";
import beforeClear, { FORGET_PATH, LINK_VERSION, REMOTE_KEY, forgetAtRelay, keysToForget } from "../src/before-clear.ts";
import { forgetDevice } from "../src/agent/remote-desk.ts";
import { connectRemoteDoor, flushForgets, forgetRemoteDoor, resumeRemoteDoor } from "../src/agent/remote.ts";
import { createAgentState, startAgentSession } from "../src/agent/session.ts";
import { type ModelContext, connectBrowserDoor } from "../src/agent/webmcp.ts";
import { freeName } from "../src/app/library-load.ts";
import { AGENT_WORDS } from "../src/i18n/agent.ts";
import { FORGET_MAX, NO_REMOTE_DOOR, endedRemoteDoor, readBrowserDoor, readRemoteDoor, writeRemoteDoor } from "../src/storage/agent-door.ts";
import { AGENT_REMOTE_KEY } from "../src/storage/agent-switch.ts";
import { takeGame } from "../src/storage/game.ts";
import { fakeApp, pubNight } from "./agent-app.ts";
import { fakeRelay } from "./agent-relay.ts";
import { connected, letIn, row, settle, setup, sockets, stubDialogs } from "./agent-remote-door.ts";

const DRAFT = { name: "Capitals", rounds: [{ name: "Europe", questions: [{ q: "The capital of France?", a: "Paris" }, { q: "The capital of Italy?", a: "Rome" }] }] };
const KEY = /^[A-Za-z0-9_-]{22}$/;

/** A browser with WebMCP that takes every tool. */
function browserHost(): { readonly modelContext: ModelContext } {
  return { modelContext: { registerTool: () => Promise.resolve() } };
}

const en = AGENT_WORDS.en;

stubDialogs();
afterEach(() => { vi.useRealTimers(); });

describe("what the device keeps", () => {
  it("is nothing until the door is used, and anything that is not its own shape reads as nothing", () => {
    const { prefs } = setup();
    expect(readRemoteDoor(prefs)).toEqual(NO_REMOTE_DOOR);
    for (const kept of [true, "key", 7, [], { key: "short", isOn: true }, { key: 5, isOn: true, host: "claude.ai" }]) {
      prefs.set(AGENT_REMOTE_KEY, kept);
      expect(readRemoteDoor(prefs), JSON.stringify(kept)).toEqual(NO_REMOTE_DOOR);
    }
    prefs.set(AGENT_REMOTE_KEY, { key: "A".repeat(22), isOn: "yes", host: "", forget: ["B".repeat(22), "bad", 4] });
    expect(readRemoteDoor(prefs)).toEqual({ key: "A".repeat(22), isOn: false, host: null, forget: ["B".repeat(22)] });
  });

  it("takes the entry away when there is no key and nothing left to forget", () => {
    const { prefs } = setup();
    writeRemoteDoor(prefs, { key: "A".repeat(22), isOn: true, host: "claude.ai", forget: [] });
    expect(prefs.get<unknown>(AGENT_REMOTE_KEY, null)).not.toBeNull();
    writeRemoteDoor(prefs, NO_REMOTE_DOOR);
    expect(prefs.get<unknown>(AGENT_REMOTE_KEY, "nothing")).toBe("nothing");
  });

  it("an ended connection has no key in use; its key waits to be forgotten, the oldest giving way past a few", () => {
    const keys = Array.from({ length: FORGET_MAX + 2 }, (_, index) => String(index).repeat(22));
    let memory = NO_REMOTE_DOOR;
    for (const key of keys) memory = endedRemoteDoor({ ...memory, key, isOn: true, host: "claude.ai" });
    expect(memory).toEqual({ key: null, isOn: false, host: null, forget: keys.slice(-FORGET_MAX) });
    expect(endedRemoteDoor(memory)).toEqual(memory);
  });
});

describe("Connect", () => {
  it("makes the device's key once, opens the link with the hash in the address and the key and every tool in the hello", async () => {
    const { door, relay, memory, state } = setup();
    expect([door.status, door.address, state.session]).toEqual(["off", "https://relay.test/mcp", null]);
    door.connect();
    expect(door.status).toBe("connecting");
    const { key } = memory();
    expect(key).toMatch(KEY);
    expect(memory()).toEqual({ key, isOn: true, host: null, forget: [] });
    await sockets(relay, 1);
    const socket = relay.last();
    expect(socket.url).toMatch(/^wss:\/\/relay\.test\/link\?device=[A-Za-z0-9_-]{43}$/);
    expect(socket.url).not.toContain(key ?? "none");
    socket.open();
    const [hello] = socket.framesOf("hello");
    expect(hello?.key).toBe(key);
    expect(hello?.tools.map((tool) => tool.name)).toEqual(TOOLS.map((tool) => tool.name));
    for (const tool of TOOLS) expect(hello?.tools.find((one) => one.name === tool.name), tool.name).toEqual({ name: tool.name, title: tool.title, description: tool.description, inputSchema: tool.inputSchema, hints: tool.hints });
    // Nothing runs before the relay's welcome; a second press opens no second link.
    door.connect();
    await settle();
    expect([relay.sockets.length, state.session, relay.posts.length]).toEqual([1, null, 0]);
  });

  it("the welcome starts the session and asks for a code: the row shows it large, grouped 4-4, with the three steps and its time", async () => {
    const { door, relay, state, memory } = await connected();
    expect([door.status, state.session?.isActive, [...state.doors]]).toEqual(["on", true, ["remote"]]);
    expect(relay.postsTo("/link/code").map((post) => post.body)).toEqual([{ v: 1, key: memory().key }]);
    // The key travels in the body: a "simple" request, without credentials, never kept by a cache.
    expect(relay.posts[0]?.init).toMatchObject({ method: "POST", credentials: "omit", cache: "no-store" });
    expect(relay.posts[0]?.init.headers).toBeUndefined();
    const shown = row(state);
    expect([shown.status, shown.code, shown.address, shown.time]).toEqual(["on", "ABCD-EFGH", "https://relay.test/mcp", "Good for 10 more minutes"]);
    expect(shown.steps).toEqual([en.remoteStep1, en.remoteStep2, en.remoteStep3]);
    expect(shown.buttons).toEqual(["Copy", "Copy", "Stop"]);
    expect([...shown.body.querySelectorAll("button[aria-label]")].map((button) => button.getAttribute("aria-label"))).toEqual(["Copy the address", "Copy the code"]);
    // The key is never on the screen.
    expect(shown.body.textContent).not.toContain(memory().key ?? "none");
  });

  it("the time under the code is the real time left, and the code ends when it is up", async () => {
    const { door, relay, state } = await connected();
    relay.now += 8 * 60_000 + 1;
    expect(row(state).time).toBe("Good for 2 more minutes");
    relay.now += 60_000;
    expect(row(state).time).toBe("Good for less than a minute");
    expect(door.code).toMatchObject({ kind: "shown", code: "ABCDEFGH", until: 1_000_000 + 600_000 });
  });

  it("an expired code says so and offers a new one", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
    const made = setup();
    made.door.connect();
    await vi.waitFor(() => { expect(made.relay.sockets).toHaveLength(1); });
    made.relay.last().open();
    made.relay.last().say({ t: "welcome" });
    await vi.waitFor(() => { expect(made.door.code.kind).toBe("shown"); });
    // The relay answers the keep-alive all the while.
    const socket = made.relay.last();
    const send = socket.send.bind(socket);
    socket.send = (data) => {
      send(data);
      if (data === "ping") socket.text("pong");
    };
    vi.advanceTimersByTime(600_000);
    expect(made.door.code).toEqual({ kind: "expired" });
    const shown = row(made.state);
    expect([shown.code, shown.buttons]).toEqual([null, ["Copy", "New code", "Stop"]]);
    expect(shown.body.textContent).toContain("The code has expired.");
    shown.press("New code");
    await vi.waitFor(() => { expect(made.door.code).toMatchObject({ kind: "shown", code: "JKLMNPQR" }); });
    expect(row(made.state).code).toBe("JKLM-NPQR");
  });

  it("a relay's time that cannot be right is not believed: the code is good for its ten minutes from now", async () => {
    const relay = fakeRelay();
    const real = relay.fetch;
    Object.assign(relay, { fetch: async (input: string, init: RequestInit) => (input.endsWith("/link/code") ? Response.json({ code: "ABCDEFGH", until: 5 }, { status: 201 }) : real(input, init)) });
    const { door } = await connected({ relay });
    expect(door.code).toEqual({ kind: "shown", code: "ABCDEFGH", until: relay.now + 600_000 });
  });

  it.each([
    [429, en.remoteCodeBusy],
    [503, en.remoteBudget],
    [500, en.remoteCodeFailed],
  ] as const)("a code refused with %i says why and offers another try", async (status, sentence) => {
    const made = setup();
    made.relay.code = status;
    made.door.connect();
    await sockets(made.relay, 1);
    made.relay.last().open();
    made.relay.last().say({ t: "welcome" });
    await vi.waitFor(() => { expect(made.door.code.kind).toBe("failed"); });
    const shown = row(made.state);
    expect([shown.alert, shown.code, shown.buttons]).toEqual([sentence, null, ["Copy", "New code", "Stop"]]);
    made.relay.code = "ok";
    shown.press("New code");
    await vi.waitFor(() => { expect(made.door.code.kind).toBe("shown"); });
  });

  it.each([{ code: "abc", until: 5 }, { code: "ABCDEFGH", until: "soon" }, { code: "ABCDEFG0", until: 5 }, "a page", null])("an answer that is not a code and a time (%j) is not shown as one", async (body) => {
    const relay = fakeRelay();
    Object.assign(relay, { fetch: () => Promise.resolve(typeof body === "string" ? new Response(body, { status: 201 }) : Response.json(body, { status: 201 })) });
    const made = setup({ relay });
    made.door.connect();
    await sockets(relay, 1);
    relay.last().open();
    relay.last().say({ t: "welcome" });
    await vi.waitFor(() => { expect(made.door.code).toEqual({ kind: "failed", why: "error" }); });
    expect(row(made.state).code).toBeNull();
  });

  it("with no answer at all the code did not come; the link itself is not given up", async () => {
    const made = setup();
    made.door.connect();
    await sockets(made.relay, 1);
    made.relay.online = false;
    made.relay.last().open();
    made.relay.last().say({ t: "welcome" });
    await vi.waitFor(() => { expect(made.door.code).toEqual({ kind: "failed", why: "offline" }); });
    expect([made.door.status, row(made.state).alert]).toEqual(["on", en.remoteCodeFailed]);
  });
});

describe("an assistant signs in", () => {
  it("once the person let it in, the code is gone and the row lists where the assistant came from; the device remembers that there is one", async () => {
    const made = await connected();
    letIn(made);
    expect([made.memory().host, made.door.code.kind]).toEqual(["claude.ai", "none"]);
    const shown = row(made.state);
    expect([shown.assistants, shown.code, shown.steps, shown.buttons]).toEqual([["claude.ai"], null, [], ["Disconnect", "Add another assistant", "Stop"]]);
  });

  it("one more assistant gets a code of its own while the first stays let in", async () => {
    const made = await connected();
    letIn(made);
    row(made.state).press("Add another assistant");
    await vi.waitFor(() => { expect(made.door.code).toMatchObject({ kind: "shown", code: "JKLMNPQR" }); });
    const shown = row(made.state);
    expect([shown.assistants, shown.code, shown.buttons]).toEqual([["claude.ai"], "JKLM-NPQR", ["Disconnect", "Copy", "Copy", "Stop"]]);
  });
});

describe("a call from the relay", () => {
  it("runs in the creator's session and goes back as the result of the same id", async () => {
    const { relay, fake, state } = await connected();
    relay.last().say({ t: "call", id: "call-1", name: "create_quiz", input: { quiz: DRAFT } });
    await vi.waitFor(() => { expect(relay.last().framesOf("result")).toHaveLength(1); });
    const [result] = relay.last().framesOf("result");
    expect(result).toMatchObject({ id: "call-1", ok: true });
    expect((await fake.store.list()).map((quiz) => quiz.name)).toEqual(["Capitals"]);
    expect(state.log.map((entry) => [entry.tool, entry.outcome])).toEqual([["create_quiz", "done"]]);
    // A refusal goes back in words too.
    relay.last().say({ t: "call", id: "call-2", name: "get_quiz", input: { quizId: "nope" } });
    await vi.waitFor(() => { expect(relay.last().framesOf("result")).toHaveLength(2); });
    expect(relay.last().framesOf("result")[1]).toMatchObject({ id: "call-2", ok: false });
  });

  it("a cancel reaches the call: one that waits for the person stops waiting, and no answer is sent for it", async () => {
    const { relay, fake } = await connected();
    await fake.store.put(pubNight(fake.env), []);
    const [quiz] = await fake.store.list();
    fake.answer = "later";
    relay.last().say({ t: "call", id: "call-1", name: "remove_item", input: { quizId: quiz?.id ?? "", what: "quiz" } });
    await vi.waitFor(() => { expect(fake.asked).toHaveLength(1); });
    expect(fake.asked[0]?.signal?.aborted).toBe(false);
    relay.last().say({ t: "cancel", id: "call-1" });
    expect(fake.asked[0]?.signal?.aborted).toBe(true);
    await settle();
    expect(relay.last().framesOf("result")).toEqual([]);
    expect(await fake.store.list()).toHaveLength(1);
  });

  it("a link lost while a call waits for the person closes the question: the relay has already answered for it", async () => {
    const { relay, fake, door, state } = await connected();
    await fake.store.put(pubNight(fake.env), []);
    const [quiz] = await fake.store.list();
    fake.answer = "later";
    relay.last().say({ t: "call", id: "call-1", name: "remove_item", input: { quizId: quiz?.id ?? "", what: "quiz" } });
    await vi.waitFor(() => { expect(fake.asked).toHaveLength(1); });
    relay.last().lose();
    expect([fake.asked[0]?.signal?.aborted, door.status, state.session?.isActive]).toEqual([true, "away", true]);
    expect(row(state).line).toBe("Reconnecting…");
  });
});

describe("the link comes and goes", () => {
  it("lost: the row says it reconnects, the session stays; back: on again, with no new code and the same key", async () => {
    const made = await connected();
    const { relay, state, door, memory } = made;
    const links = letIn(made);
    const { key } = memory();
    relay.last().lose();
    expect([door.status, state.session?.isActive, row(state).buttons]).toEqual(["away", true, ["Disconnect", "Stop"]]);
    await sockets(relay, 2);
    relay.last().open();
    expect(relay.last().framesOf("hello")[0]?.key).toBe(key);
    relay.last().say({ t: "welcome" });
    relay.last().say({ t: "links", links });
    await settle();
    expect([door.status, relay.postsTo("/link/code").length, row(state).assistants]).toEqual(["on", 1, ["claude.ai"]]);
  });

  it("offline: the row says it waits for the internet, and keeps the code on show", async () => {
    const { relay, state, door } = await connected();
    relay.online = false;
    relay.last().lose();
    const shown = row(state);
    expect([door.status, shown.line, shown.code]).toEqual(["offline", en.remoteOffline, "ABCD-EFGH"]);
    relay.online = true;
    window.dispatchEvent(new Event("online"));
    await sockets(relay, 2);
  });

  it("the page coming back checks the link", async () => {
    const { relay } = await connected();
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
    document.dispatchEvent(new Event("visibilitychange"));
    expect(relay.last().sent.at(-1)).toBe("ping");
  });
});

describe("the relay ends the link", () => {
  it("replaced: connected in another tab — this one stops, its session ends, and nothing is forgotten: the other tab uses the key", async () => {
    const { relay, state, door, memory } = await connected();
    const before = memory();
    relay.last().say({ t: "bye", why: "replaced" });
    expect([door.status, state.session, memory(), relay.postsTo("/link/forget")]).toEqual(["replaced", null, before, []]);
    const shown = row(state);
    expect([shown.alert, shown.buttons]).toEqual(["Connected in another tab or window. This one has stopped.", ["Connect here"]]);
    await settle();
    expect(relay.sockets).toHaveLength(1);
    // "Connect here" takes it back with the same key.
    shown.press("Connect here");
    await sockets(relay, 2);
    relay.last().open();
    expect(relay.last().framesOf("hello")[0]?.key).toBe(before.key);
  });

  it("version: the app must update — said in words, with Reload; nothing is tried again", async () => {
    const { relay, state, door, memory } = await connected();
    relay.last().say({ t: "bye", why: "version" });
    const shown = row(state);
    expect([door.status, state.session, memory().isOn]).toEqual(["version", null, true]);
    expect([shown.alert, shown.buttons]).toEqual(["This Quizmage is out of date. Reload it to connect an assistant.", ["Reload", "Stop"]]);
    await settle();
    expect(relay.sockets).toHaveLength(1);
  });

  it("budget: today's free limit is reached — an honest line, and a way to try again", async () => {
    const made = setup();
    made.door.connect();
    await sockets(made.relay, 1);
    made.relay.last().open();
    made.relay.last().say({ t: "bye", why: "budget" });
    const shown = row(made.state);
    expect([made.door.status, made.state.session, shown.alert, shown.buttons]).toEqual(["budget", null, "Today's free limit for assistants is reached. It works again tomorrow.", ["Try again", "Stop"]]);
    shown.press("Try again");
    await sockets(made.relay, 2);
  });

  it("disconnected (forgotten from another tab): the door is off and the key is dropped without asking the relay again", async () => {
    const { relay, state, door, memory } = await connected();
    relay.last().say({ t: "bye", why: "disconnected" });
    await settle();
    expect([door.status, state.session, memory(), relay.postsTo("/link/forget")]).toEqual(["off", null, NO_REMOTE_DOOR, []]);
  });
});

describe("Stop and Disconnect", () => {
  it("Stop closes the socket, discards the key and tells the relay to forget it; the session ends with its last door", async () => {
    const { relay, state, door, memory, prefs } = await connected();
    const { key } = memory();
    const socket = relay.last();
    row(state).press("Stop");
    expect([door.status, state.session, socket.closedWith, socket.framesOf("bye").length]).toEqual(["off", null, 1000, 1]);
    expect(memory().key).toBeNull();
    await vi.waitFor(() => { expect(relay.postsTo("/link/forget").map((post) => post.body)).toEqual([{ v: 1, key }]); });
    await vi.waitFor(() => { expect(prefs.get<unknown>(AGENT_REMOTE_KEY, "nothing")).toBe("nothing"); });
    expect(row(state).buttons).toEqual(["Connect"]);
  });

  it("Disconnect (the session's stop) does the same", async () => {
    const made = await connected();
    const { relay, state, door, memory } = made;
    letIn(made);
    const { key } = memory();
    state.session?.stop();
    expect([door.status, relay.last().closedWith, memory().key]).toEqual(["off", 1000, null]);
    await vi.waitFor(() => { expect(relay.postsTo("/link/forget").map((post) => post.body)).toEqual([{ v: 1, key }]); });
  });

  it("ALWAYS discards the key, also when the relay cannot be reached: the old key is forgotten later, and the next Connect draws a new one", async () => {
    const made = await connected();
    const { relay, state, door, memory, prefs, env } = made;
    letIn(made);
    const old = memory().key ?? "";
    relay.online = false;
    state.session?.stop();
    await settle();
    // No network: nothing reached the relay, and still the key is not the device's any more.
    expect(relay.postsTo("/link/forget")).toEqual([]);
    expect(memory()).toEqual({ key: null, isOn: false, host: null, forget: [old] });
    // Connect again, still before the relay heard of it: a new key, never the old one.
    relay.online = true;
    door.connect();
    const fresh = memory().key ?? "";
    expect(fresh).toMatch(KEY);
    expect(fresh).not.toBe(old);
    expect(memory()).toEqual({ key: fresh, isOn: true, host: null, forget: [old] });
    await sockets(relay, 2);
    relay.last().open();
    expect(relay.last().framesOf("hello")[0]?.key).toBe(fresh);
    // The next start tells the relay about the OLD key, and only then is it off the list.
    await flushForgets(prefs, relay.origin, env.fetch ?? fetch);
    expect(relay.postsTo("/link/forget").map((post) => post.body)).toEqual([{ v: 1, key: old }]);
    expect(memory()).toEqual({ key: fresh, isOn: true, host: null, forget: [] });
  });

  it("a relay that answers but cannot forget just now keeps the key on the list; one that refuses its shape for good does not", async () => {
    const { relay, state, memory, prefs, env } = await connected();
    const old = memory().key ?? "";
    relay.forget = 503;
    state.session?.stop();
    await vi.waitFor(() => { expect(relay.postsTo("/link/forget")).toHaveLength(1); });
    await settle();
    expect(memory().forget).toEqual([old]);
    relay.forget = 400;
    await flushForgets(prefs, relay.origin, env.fetch ?? fetch);
    expect(prefs.get<unknown>(AGENT_REMOTE_KEY, "nothing")).toBe("nothing");
  });

  it("the network coming back tells the relay what it could not be told", async () => {
    const { relay, state, memory } = await connected();
    relay.online = false;
    state.session?.stop();
    await settle();
    expect(memory().forget).toHaveLength(1);
    relay.online = true;
    window.dispatchEvent(new Event("online"));
    await vi.waitFor(() => { expect(memory()).toEqual(NO_REMOTE_DOOR); });
  });

  it("the creator's end closes the socket and forgets nothing: the device still remembers the door for the next visit", async () => {
    const { relay, fake, door, memory } = await connected();
    const before = memory();
    fake.close();
    await settle();
    expect([door.status, relay.last().closedWith, memory(), relay.postsTo("/link/forget")]).toEqual(["off", 1000, before, []]);
  });

  it("Stop while the first socket is still on its way leaves none behind", async () => {
    const { relay, door, memory } = setup();
    door.connect();
    door.stop();
    await settle();
    expect([door.status, relay.sockets.length, memory().key]).toEqual(["off", 0, null]);
  });
});

describe("both doors on one session", () => {
  /** Door A on in a fake browser, then door B connected. */
  async function both() {
    const made = setup();
    const browser = connectBrowserDoor(made.state, browserHost());
    await browser.turnOn();
    made.door.connect();
    await sockets(made.relay, 1);
    made.relay.last().open();
    made.relay.last().say({ t: "welcome" });
    await vi.waitFor(() => { expect(made.door.code.kind).toBe("shown"); });
    return { ...made, browser };
  }

  it("the second door joins the session the first one started", async () => {
    const { state, browser, door } = await both();
    expect([browser.status, door.status, [...state.doors].sort()]).toEqual(["on", "on", ["browser", "remote"]]);
  });

  it("Stop on the browser's row ends only that door: the session goes on for the relay's", async () => {
    const { state, browser, door, relay, fake } = await both();
    const session = state.session;
    browser.stop();
    expect([browser.status, door.status, state.session === session, session?.isActive, [...state.doors]]).toEqual(["off", "on", true, true, ["remote"]]);
    expect(readBrowserDoor(fake.app.context.storage.prefs)).toBe(false);
    relay.last().say({ t: "call", id: "call-1", name: "list_quizzes", input: {} });
    await vi.waitFor(() => { expect(relay.last().framesOf("result")).toHaveLength(1); });
    // The last door ends the session.
    door.stop();
    expect([state.session, session?.isActive]).toEqual([null, false]);
  });

  it("Stop on the relay's row ends only that door, and forgets it at the relay: the browser's goes on", async () => {
    const { state, browser, door, relay, memory } = await both();
    const session = state.session;
    door.stop();
    expect([browser.status, door.status, state.session === session, session?.isActive, [...state.doors], memory().key]).toEqual(["on", "off", true, true, ["browser"], null]);
    await vi.waitFor(() => { expect(relay.postsTo("/link/forget")).toHaveLength(1); });
    browser.stop();
    expect(state.session).toBeNull();
  });

  it("Disconnect ends both", async () => {
    const { state, browser, door, relay, memory } = await both();
    state.session?.stop();
    expect([browser.status, door.status, state.session, memory().key, relay.last().closedWith]).toEqual(["off", "off", null, null, 1000]);
    await vi.waitFor(() => { expect(relay.postsTo("/link/forget")).toHaveLength(1); });
  });

  it("Disconnect while the relay's door is still connecting ends it too", async () => {
    const made = setup();
    const browser = connectBrowserDoor(made.state, browserHost());
    await browser.turnOn();
    made.door.connect();
    await sockets(made.relay, 1);
    made.state.session?.stop();
    expect([made.door.status, made.memory().key, made.relay.last().closedWith]).toEqual(["off", null, 1000]);
  });

  it("the relay replacing this tab's link leaves the browser's door its session", async () => {
    const { state, browser, door, relay } = await both();
    relay.last().say({ t: "bye", why: "replaced" });
    expect([browser.status, door.status, state.session?.isActive, [...state.doors]]).toEqual(["on", "replaced", true, ["browser"]]);
    // Disconnect now ends the browser's door only: the other tab holds the relay's.
    state.session?.stop();
    await settle();
    expect(relay.postsTo("/link/forget")).toEqual([]);
  });

  it("a session somebody else started is not ended by a door that leaves", async () => {
    const made = setup();
    const session = startAgentSession(made.fake.app);
    made.door.connect();
    await sockets(made.relay, 1);
    made.relay.last().open();
    made.relay.last().say({ t: "welcome" });
    made.door.stop();
    expect([made.state.session === session, session.isActive]).toEqual([true, true]);
  });
});

describe("a device that remembers the door", () => {
  it("opens the link again without a tap, asks for no code, and the row says who is signed in", async () => {
    const first = await connected();
    const links = letIn(first);
    const kept = first.memory();
    // A reload: a new creator over the same preferences.
    const again = fakeApp();
    writeRemoteDoor(again.app.context.storage.prefs, kept);
    const made = setup({ fake: again });
    resumeRemoteDoor(made.state, made.env);
    await sockets(made.relay, 1);
    made.relay.last().open();
    expect(made.relay.last().framesOf("hello")[0]?.key).toBe(kept.key);
    made.relay.last().say({ t: "welcome" });
    // Until the relay has said who is let in, the row names nobody: never a host from the device's memory.
    expect(row(made.state).assistants).toEqual([]);
    made.relay.last().say({ t: "links", links });
    await settle();
    expect([made.door.status, made.state.session?.isActive, made.relay.posts.length]).toEqual(["on", true, 0]);
    expect(row(made.state).assistants).toEqual(["claude.ai"]);
  });

  it("with nobody signed in yet, offers a code on a press instead of drawing one at every reload", async () => {
    const again = fakeApp();
    writeRemoteDoor(again.app.context.storage.prefs, { key: "A".repeat(22), isOn: true, host: null, forget: [] });
    const made = setup({ fake: again });
    resumeRemoteDoor(made.state, made.env);
    await sockets(made.relay, 1);
    made.relay.last().open();
    made.relay.last().say({ t: "welcome" });
    await settle();
    expect(made.relay.posts).toEqual([]);
    const shown = row(made.state);
    expect([shown.steps.length, shown.code, shown.buttons]).toEqual([3, null, ["Copy", "Get a code", "Stop"]]);
    shown.press("Get a code");
    await vi.waitFor(() => { expect(made.door.code.kind).toBe("shown"); });
  });

  it("does nothing on a device that does not, and tells the relay what an earlier visit could not", async () => {
    const made = setup();
    writeRemoteDoor(made.prefs, { key: null, isOn: false, host: null, forget: ["B".repeat(22)] });
    resumeRemoteDoor(made.state, made.env);
    await vi.waitFor(() => { expect(made.relay.postsTo("/link/forget").map((post) => post.body)).toEqual([{ v: 1, key: "B".repeat(22) }]); });
    await settle();
    expect([made.relay.sockets.length, made.door.status, made.memory()]).toEqual([0, "off", NO_REMOTE_DOOR]);
  });
});

describe("the beta switch going off", () => {
  it("discards the key and ends the sign-in at the relay; nothing is left stored", async () => {
    const { prefs, relay, env } = setup();
    writeRemoteDoor(prefs, { key: "A".repeat(22), isOn: true, host: "claude.ai", forget: [] });
    await forgetRemoteDoor(prefs, env);
    expect(relay.postsTo("/link/forget").map((post) => post.body)).toEqual([{ v: 1, key: "A".repeat(22) }]);
    expect(prefs.get<unknown>(AGENT_REMOTE_KEY, "nothing")).toBe("nothing");
    expect(relay.sockets).toEqual([]);
  });

  it("without a network the key is discarded all the same and the relay is told at the next start", async () => {
    const { prefs, relay, env } = setup();
    writeRemoteDoor(prefs, { key: "A".repeat(22), isOn: true, host: "claude.ai", forget: [] });
    relay.online = false;
    await forgetRemoteDoor(prefs, env);
    expect(readRemoteDoor(prefs)).toEqual({ key: null, isOn: false, host: null, forget: ["A".repeat(22)] });
    relay.online = true;
    await forgetRemoteDoor(prefs, env);
    expect(prefs.get<unknown>(AGENT_REMOTE_KEY, "nothing")).toBe("nothing");
  });

  it("in a build without a relay keeps nothing", async () => {
    const { prefs } = setup();
    writeRemoteDoor(prefs, { key: "A".repeat(22), isOn: true, host: null, forget: ["B".repeat(22)] });
    await forgetRemoteDoor(prefs, { relay: null });
    expect(prefs.get<unknown>(AGENT_REMOTE_KEY, "nothing")).toBe("nothing");
  });
});

describe("the creator's hook before a clear (contract `MiniAppEntry.beforeClear`, src/before-clear.ts)", () => {
  it("tells the relay to forget the key in use and every key that still waited, exactly as the door's own request does", async () => {
    const { prefs, relay } = setup();
    writeRemoteDoor(prefs, { key: "A".repeat(22), isOn: true, host: "claude.ai", forget: ["B".repeat(22)] });
    await forgetAtRelay(prefs, relay.origin, relay.fetch);
    const told = relay.postsTo("/link/forget");
    expect(told.map((post) => post.body)).toEqual([{ v: 1, key: "B".repeat(22) }, { v: 1, key: "A".repeat(22) }]);
    // The door's own request, for the same key: the same address, the same body.
    await forgetDevice(relay.origin, "A".repeat(22), relay.fetch);
    const [mine, doors] = relay.posts.filter((post) => JSON.stringify(post.body).includes("A".repeat(22))).map(({ url, body, init }) => ({ url, body, method: init.method, credentials: init.credentials, cache: init.cache, sent: init.body }));
    expect(doors).toBeDefined();
    expect(mine).toEqual(doors);
  });

  it("repeats the door's own names and shapes: the key in the preferences, the route, the link's version, a device key", () => {
    expect([REMOTE_KEY, LINK_VERSION]).toEqual([AGENT_REMOTE_KEY, PROTOCOL]);
    expect(`https://relay.test${FORGET_PATH}`).toBe("https://relay.test/link/forget");
    const shapes = ["A".repeat(22), `${"a-_0".repeat(5)}zz`, "A".repeat(21), "A".repeat(23), `${"A".repeat(21)}+`, "", `${"A".repeat(21)} `];
    for (const one of shapes) expect(keysToForget({ key: one, forget: [] }), one).toEqual(isDeviceKey(one) ? [one] : []);
  });

  it("writes nothing: the host deletes what the device keeps, and an answer that comes later finds nothing to change", async () => {
    const { prefs, relay } = setup();
    writeRemoteDoor(prefs, { key: "A".repeat(22), isOn: true, host: null, forget: [] });
    const before = prefs.get<unknown>(AGENT_REMOTE_KEY, null);
    const told = forgetAtRelay(prefs, relay.origin, relay.fetch);
    expect(prefs.get<unknown>(AGENT_REMOTE_KEY, null)).toEqual(before);
    prefs.remove(AGENT_REMOTE_KEY); // the host waited its two seconds and cleared the area
    await told;
    expect(prefs.get<unknown>(AGENT_REMOTE_KEY, "nothing")).toBe("nothing");
  });

  it("without a network, or with a relay that refuses, ends quietly", async () => {
    const { prefs, relay } = setup();
    writeRemoteDoor(prefs, { key: "A".repeat(22), isOn: true, host: "claude.ai", forget: [] });
    relay.online = false;
    await expect(forgetAtRelay(prefs, relay.origin, relay.fetch)).resolves.toBeUndefined();
    relay.online = true;
    relay.forget = 503;
    await expect(forgetAtRelay(prefs, relay.origin, relay.fetch)).resolves.toBeUndefined();
  });

  it("sends nothing from a device that never connected an assistant, from one whose memory is not the door's shape, or in a build without a relay", async () => {
    const { prefs, relay } = setup();
    await forgetAtRelay(prefs, relay.origin, relay.fetch);
    prefs.set(AGENT_REMOTE_KEY, { key: 7, forget: "x" });
    await forgetAtRelay(prefs, relay.origin, relay.fetch);
    writeRemoteDoor(prefs, { key: "A".repeat(22), isOn: true, host: null, forget: [] });
    await forgetAtRelay(prefs, null, relay.fetch);
    expect(relay.posts).toEqual([]);
    expect(keysToForget({ key: "A".repeat(22), forget: ["B".repeat(22), "A".repeat(22), "B".repeat(22), 3] })).toEqual(["B".repeat(22), "A".repeat(22)]);
  });

  it("the hook itself is the module's default export and, under test, has no relay to tell", async () => {
    const { prefs, relay } = setup();
    writeRemoteDoor(prefs, { key: "A".repeat(22), isOn: true, host: null, forget: [] });
    await expect(beforeClear(prefs)).resolves.toBeUndefined();
    expect(relay.posts).toEqual([]);
  });
});

describe("the row", () => {
  it("off: what the door is for, and Connect", () => {
    const { state } = setup();
    const shown = row(state);
    expect([shown.status, shown.line, shown.buttons, shown.alert]).toEqual(["off", en.remoteOff, ["Connect"], null]);
  });

  it("a build without a relay says the door is not available, with no button", () => {
    const fake = fakeApp();
    Object.assign(fake.app, { host: document.createElement("div") });
    const state = createAgentState(fake.app, { freeName, takeGame });
    const door = connectRemoteDoor(state, { relay: null });
    const shown = row(state);
    expect([door.status, door.address, shown.line, shown.buttons]).toEqual(["unavailable", null, "Not available in this version.", []]);
    door.connect();
    door.stop();
    expect(door.status).toBe("unavailable");
  });

  it("connecting: says so, with Stop", () => {
    const { state, door } = setup();
    door.connect();
    const shown = row(state);
    expect([shown.status, shown.line, shown.buttons]).toEqual(["connecting", "Connecting…", ["Stop"]]);
  });

  it("copies the address and the code, and says so", async () => {
    const copied: string[] = [];
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: (text: string) => { copied.push(text); return Promise.resolve(); } } });
    const { state, fake } = await connected();
    const shown = row(state);
    for (const button of shown.body.querySelectorAll<HTMLButtonElement>("[data-agent-remote-button^=copy]")) button.click();
    await settle();
    expect(copied).toEqual(["https://relay.test/mcp", "ABCD-EFGH"]);
    expect(fake.toasts.map((toast) => toast.message)).toEqual(["Copied", "Copied"]);
  });

  it("speaks the creator's language", async () => {
    const made = await connected();
    const { state, fake } = made;
    Object.assign(fake.app, { lang: "bg" });
    const shown = row(state);
    expect(shown.steps).toEqual([AGENT_WORDS.bg.remoteStep1, AGENT_WORDS.bg.remoteStep2, AGENT_WORDS.bg.remoteStep3]);
    expect([shown.time, shown.buttons]).toEqual(["Важи още 10 минути", ["Копирай", "Копирай", "Спри"]]);
    letIn(made);
    Object.assign(fake.app, { lang: "de" });
    expect(row(state).body.querySelector("#quiz-agent-links-title")?.textContent).toBe("Verbundene Assistenten");
    expect(row(state).buttons).toEqual(["Verbindung trennen", "Weiteren Assistenten hinzufügen", "Stoppen"]);
  });
});
