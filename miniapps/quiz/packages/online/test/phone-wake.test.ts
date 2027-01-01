// @vitest-environment jsdom
// The phone page waking up (a team locks its phone between questions; SPEC O8): shown again, out of the back/forward
// cache or back online, the page checks its socket at once — a socket that died quietly is replaced within
// WAKE_WAIT_MS, not at the next keep-alive — and the countdown takes the time the phone's clock did not count asleep.
import { KEEPALIVE_EVERY_MS, KEEPALIVE_WAIT_MS } from "@simeonts/quizzard-quiz-online-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reconnectDelay } from "../src/link/index.ts";
import { WAKE_WAIT_MS } from "../src/link/transport.ts";
import { AWAKE_IDLE_MS } from "../src/phone/awake.ts";
import { closePages, openPage, press, settle, titleOf, typeInto } from "./phone-page.ts";
import { PhoneRoom, ROOM_PIN } from "./phone-room.ts";

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(() => {
  closePages();
  vi.useRealTimers();
});

const QUESTION = { id: "q1", no: 1, of: 10, text: "What is the capital of Bulgaria?", type: "open" } as const;

/** A page whose team "Owls" joined the room. */
async function joined(room: PhoneRoom): Promise<ReturnType<typeof openPage>> {
  const opened = openPage(room, { hash: `#${ROOM_PIN}` });
  await settle(room);
  typeInto(opened.root.querySelector<HTMLInputElement>("input[name=team]"), "Owls");
  press(opened.root, "Join the game");
  await settle(room);
  return opened;
}

/** The phone is locked (`false`) or unlocked (`true`): the document's visibility changes, as a browser tells it. */
function show(root: HTMLElement, shown: boolean): void {
  const document = root.ownerDocument;
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (shown ? "visible" : "hidden") });
  Object.defineProperty(document, "hidden", { configurable: true, get: () => !shown });
  document.dispatchEvent(new Event("visibilitychange"));
}

const seconds = (root: HTMLElement): string => root.querySelector(".join-clock")?.textContent ?? "";

describe("a phone that wakes", () => {
  it("replaces a socket that died quietly while it slept, and shows the question opened meanwhile", async () => {
    const room = new PhoneRoom();
    const { root } = await joined(room);
    show(root, false);
    room.silence(0);
    room.show({ at: "question", q: QUESTION, clock: null });
    await settle(room);
    show(root, true);
    await vi.advanceTimersByTimeAsync(WAKE_WAIT_MS);
    await settle(room);
    expect(titleOf(root)).toBe(QUESTION.text);
    expect(room.sent("back")).toHaveLength(1);
    expect(room.seats()).toHaveLength(1);
  });

  it("keeps a socket that answers, with no second socket and no banner", async () => {
    const room = new PhoneRoom();
    const { root } = await joined(room);
    show(root, false);
    show(root, true);
    await settle(room);
    await vi.advanceTimersByTimeAsync(WAKE_WAIT_MS * 2);
    await settle(room);
    expect(room.sockets).toHaveLength(1);
    expect(root.querySelector<HTMLElement>(".join-banner")?.hidden).toBe(true);
  });

  it("opens a lost socket at once when shown, instead of waiting out the backoff", async () => {
    const room = new PhoneRoom();
    const { root } = await joined(room);
    show(root, false);
    room.drop(0);
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await vi.advanceTimersByTimeAsync(reconnectDelay(attempt, 0));
      room.sockets.at(-1)?.drop(1006);
    }
    const tries = room.sockets.length;
    room.show({ at: "question", q: QUESTION, clock: null });
    show(root, true);
    expect(room.sockets).toHaveLength(tries + 1);
    await settle(room);
    expect(titleOf(root)).toBe(QUESTION.text);
  });

  it("checks the socket when the page comes back from the back/forward cache or the network is back", async () => {
    const room = new PhoneRoom();
    const { root } = await joined(room);
    const window = root.ownerDocument.defaultView ?? globalThis.window;
    room.silence(0);
    window.dispatchEvent(new Event("online"));
    await vi.advanceTimersByTimeAsync(WAKE_WAIT_MS);
    expect(room.sockets).toHaveLength(2);
    room.silence(1);
    window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
    await vi.advanceTimersByTimeAsync(WAKE_WAIT_MS);
    expect(room.sockets).toHaveLength(3);
    // A first load (not from the cache) checks nothing.
    room.silence(2);
    window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: false }));
    await vi.advanceTimersByTimeAsync(WAKE_WAIT_MS);
    expect(room.sockets).toHaveLength(3);
  });

  it("a quiet socket is noticed only by the keep-alive while the page stays hidden", async () => {
    const room = new PhoneRoom();
    const { root } = await joined(room);
    show(root, false);
    room.silence(0);
    await vi.advanceTimersByTimeAsync(WAKE_WAIT_MS * 2);
    expect(room.sockets).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(KEEPALIVE_EVERY_MS + KEEPALIVE_WAIT_MS);
    expect(root.querySelector<HTMLElement>(".join-banner")?.hidden).toBe(false);
  });
});

describe("the countdown after a sleep", () => {
  it("takes the time the page's clock did not count while the phone slept", async () => {
    const room = new PhoneRoom();
    const { root, clock, wall } = await joined(room);
    room.show({ at: "question", q: QUESTION, clock: { run: true, leftMs: 30_000 } });
    await settle(room);
    clock.now += 1_000;
    wall.now += 1_000;
    await vi.advanceTimersByTimeAsync(250);
    expect(seconds(root)).toBe("29");
    show(root, false);
    // Asleep for 20 s: the wall clock counted them, the page's monotonic clock did not.
    wall.now += 20_000;
    show(root, true);
    await vi.advanceTimersByTimeAsync(250);
    expect(seconds(root)).toBe("9");
  });

  it("changes nothing when both clocks counted the time hidden (another tab, not asleep)", async () => {
    const room = new PhoneRoom();
    const { root, clock, wall } = await joined(room);
    room.show({ at: "question", q: QUESTION, clock: { run: true, leftMs: 30_000 } });
    await settle(room);
    show(root, false);
    clock.now += 5_000;
    wall.now += 5_000;
    show(root, true);
    await vi.advanceTimersByTimeAsync(250);
    expect(seconds(root)).toBe("25");
    // A wall clock set back meanwhile gives no time back either.
    show(root, false);
    wall.now -= 60_000;
    show(root, true);
    await vi.advanceTimersByTimeAsync(250);
    expect(seconds(root)).toBe("25");
  });
});

describe("a phone that plays", () => {
  it("keeps its screen awake from its place in the room to the end of the game, and not for a game nobody moves", async () => {
    const log = { asked: 0, held: 0 };
    const request = (): Promise<{ release: () => Promise<void> }> => { log.asked += 1; log.held += 1; return Promise.resolve({ release: () => { log.held -= 1; return Promise.resolve(); } }); };
    Object.defineProperty(navigator, "wakeLock", { configurable: true, value: { request } });
    try {
      const room = new PhoneRoom();
      const opened = openPage(room, { hash: `#${ROOM_PIN}` });
      await settle(room);
      expect(log.asked).toBe(0); // still picking a name
      typeInto(opened.root.querySelector<HTMLInputElement>("input[name=team]"), "Owls");
      press(opened.root, "Join the game");
      await settle(room);
      expect(log).toEqual({ asked: 1, held: 1 });
      await vi.advanceTimersByTimeAsync(AWAKE_IDLE_MS);
      expect(log.held).toBe(0);
      room.show({ at: "question", q: QUESTION, clock: null });
      await settle(room);
      expect(log.held).toBe(1);
      room.host({ t: "end" });
      await settle(room);
      expect(log.held).toBe(0);
    } finally {
      Reflect.deleteProperty(navigator, "wakeLock");
    }
  });
});
