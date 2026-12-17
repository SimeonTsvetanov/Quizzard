// The host's session against a room run by online-core's own `roomStep`: opening a room, phones joining, a question
// shown once, the frozen answers releasing the held move, a room reset (1006, no `bye`) and a reload taking the room
// back, and "by hand" letting it go.
import type { GameState } from "@simeonts/quizzard-quiz-player";
import { step } from "@simeonts/quizzard-quiz-player";
import { type ChangeListener, type ExtensionHost, screenKinds } from "@simeonts/quizzard-quiz-player/kit";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type OnlineExtension, onlineExtension, onlineOf } from "../src/host/index.ts";
import { reconnectDelay } from "../src/link/index.ts";
import { FakeRoom, KEY, PIN } from "./fake-room.ts";
import { gameOf, quizOf } from "./quiz.ts";
import { FILE, LABELS, indexOf } from "./two-questions.ts";
import { tableOf } from "./walk.ts";

const QUIZ = quizOf(FILE);

/** A running player as the session sees it: the extension's step around the player's, and its listeners. */
function playerOf(extension: OnlineExtension, initial: GameState): ExtensionHost {
  const wrapped = extension.step(step);
  const listeners = new Set<ChangeListener>();
  let state = initial;
  const host: ExtensionHost = {
    getState: () => state,
    adopt: (next) => {
      const before = state;
      state = next;
      for (const listener of listeners) listener(state, before);
    },
    dispatch: (action) => { host.adopt(wrapped(state, action, screenKinds, QUIZ)); },
    onChange: (listener) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
  return host;
}

/** A session on the fake room, with the update hold counted. */
function sessionOf(room: FakeRoom) {
  const holds = { held: 0, released: 0 };
  const extension = onlineExtension({
    quiz: QUIZ, rooms: "https://rooms.test", site: "https://quizmage.test", lang: "en", labels: LABELS,
    holdUpdates: () => {
      holds.held += 1;
      return () => { holds.released += 1; };
    },
    createSocket: room.createSocket, fetch: room.fetch, random: () => 0,
  });
  return { extension, holds };
}

/** A new game of two default teams on its teams screen. */
function onTeams(): GameState {
  const game = gameOf(FILE, 2);
  return step(game, { type: "jump", index: indexOf(game, "teams") }, screenKinds, QUIZ);
}

/** A room opened from a game on its teams screen, and two phones joined. */
async function openedWithPhones() {
  const room = new FakeRoom();
  const { extension, holds } = sessionOf(room);
  const player = playerOf(extension, onTeams());
  const detach = extension.attach(player);
  await expect(extension.open()).resolves.toBe("ok");
  room.settle();
  room.phone("p1", { t: "join", name: "Owls", hero: "banana-nerd" });
  room.phone("p2", { t: "join", name: "Cats", hero: "cactus-cool" });
  room.settle();
  return { room, extension, holds, player, detach };
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("the host's session", () => {
  it("opens a room: the game is online with its PIN and join address, the socket says its key, the link comes on", async () => {
    const { room, player, holds } = await openedWithPhones();
    expect(room.creates).toBe(1);
    expect(room.sockets[0]?.url).toBe(`wss://rooms.test/rooms/${PIN}/socket`);
    expect(room.fromHost[0]).toEqual({ t: "host", key: KEY });
    expect(onlineOf(player.getState())).toMatchObject({ pin: PIN, joinUrl: `https://quizmage.test/join#${PIN}`, link: "on", phase: "lobby" });
    expect(onlineOf(player.getState())?.lobby.map((seat) => seat.name)).toEqual(["Owls", "Cats"]);
    // A new room shows the lobby already: its picture says so, so no `show` is needed.
    expect(room.sent("show")).toEqual([]);
    expect(holds).toEqual({ held: 1, released: 0 });
  });

  it("is already open on a second tap, and detached when no player is attached", async () => {
    const { room, extension, detach } = await openedWithPhones();
    await expect(extension.open()).resolves.toBe("ok");
    detach();
    await expect(extension.open()).resolves.toBe("detached");
    expect(room.creates).toBe(1);
  });

  it("shows a question once, freezes its answers on a move off it, and runs the held move then", async () => {
    const { room, player } = await openedWithPhones();
    player.dispatch({ type: "next" });
    room.settle();
    player.dispatch({ type: "jump", index: indexOf(player.getState(), "question", "q1") });
    room.settle();
    const shows = room.sent("show").length;
    expect(room.sent("show").at(-1)?.show).toMatchObject({ at: "question", q: { id: "q1" } });
    player.dispatch({ type: "setSound", value: true });
    room.settle();
    expect(room.sent("show")).toHaveLength(shows);
    room.phone("p1", { t: "answer", q: "q1", n: 1, given: { type: "open", text: "Paris" } });
    room.settle();
    const owls = Object.entries(onlineOf(player.getState())?.seats ?? {}).find(([, seat]) => seat === 1)?.[0] ?? "";
    expect(onlineOf(player.getState())?.open?.answered).toEqual([owls]);
    player.dispatch({ type: "next" });
    expect(onlineOf(player.getState())?.phase).toBe("locking");
    room.settle();
    expect(room.sent("lock")).toEqual([expect.objectContaining({ q: "q1" })]);
    const state = player.getState();
    expect(state.screens[state.index]?.questionId).toBe("q2");
    expect(onlineOf(state)?.sheets[owls]?.answers["q1"]).toEqual({ type: "open", text: "Paris" });
  });

  it("tells each seat its result once the stage revealed it, and only once", async () => {
    const { room, player } = await openedWithPhones();
    player.dispatch({ type: "next" });
    player.dispatch({ type: "jump", index: indexOf(player.getState(), "question", "q1") });
    room.settle();
    room.phone("p1", { t: "answer", q: "q1", n: 1, given: { type: "open", text: "Paris" } });
    player.dispatch({ type: "next" }); // q1 frozen, on to q2
    room.settle();
    player.dispatch({ type: "next" }); // q2 frozen, on to the answers
    room.settle();
    expect(room.sent("result")).toEqual([]);
    player.dispatch({ type: "jump", index: indexOf(player.getState(), "answer", "q1") });
    player.dispatch({ type: "setSound", value: true });
    room.settle();
    // "Paris" is a perfect match: right with its points at once, with no tap of the host's (Moni 2026-12-17).
    expect(room.sent("result").map((frame) => frame.to)).toEqual([{
      1: { q: "q1", no: 1, text: "?", right: "Paris", own: { type: "open", text: "Paris" }, mark: "right", points: 1 },
      2: { q: "q1", no: 1, text: "?", right: "Paris", own: null, mark: "wrong", points: 0 },
    }]);
  });

  it("after a room reset (1006, no bye) is away, reconnects with its key and takes the room's picture without resending", async () => {
    const { room, player } = await openedWithPhones();
    const shows = room.sent("show").length;
    room.reset();
    expect(onlineOf(player.getState())?.link).toBe("away");
    vi.advanceTimersByTime(reconnectDelay(0, 0));
    room.settle();
    expect(room.sockets).toHaveLength(2);
    expect(room.sent("host")).toEqual([{ t: "host", key: KEY }, { t: "host", key: KEY }]);
    expect(onlineOf(player.getState())?.link).toBe("on");
    expect(room.sent("show")).toHaveLength(shows);
  });

  it("takes its room back after a reload, with the key from the saved game", async () => {
    const { room, extension, player, detach } = await openedWithPhones();
    const saved: unknown = JSON.parse(JSON.stringify({ ...extension.saved.write(player.getState()) }));
    detach();
    const reloaded = sessionOf(room).extension;
    const restored = reloaded.saved.read(onTeams(), saved);
    expect(onlineOf(restored)).toMatchObject({ pin: PIN, link: "away" });
    const again = playerOf(reloaded, restored);
    reloaded.attach(again);
    room.settle();
    expect(room.sent("host").at(-1)).toEqual({ t: "host", key: KEY });
    expect(onlineOf(again.getState())).toMatchObject({ pin: PIN, link: "on" });
    expect(onlineOf(again.getState())?.lobby).toHaveLength(2);
  });

  it("lets the room go when the game goes on by hand: close, socket shut, update hold ended", async () => {
    const { room, player, holds } = await openedWithPhones();
    player.adopt(tableOf(FILE).apply(player.getState(), { type: "byHand" }));
    expect(onlineOf(player.getState())).toBeUndefined();
    expect(room.sent("close")).toHaveLength(1);
    expect(room.sockets[0]?.closedWith).toBe(1000);
    expect(holds).toEqual({ held: 1, released: 1 });
  });
});
