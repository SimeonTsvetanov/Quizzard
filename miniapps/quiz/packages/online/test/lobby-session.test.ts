// The room told of the host's choices in the lobby (online SPEC O2, B7): a renamed team's seat gets its new name, a
// removed one is taken out of the room (its phone hears `bye removed` from the room) and is not taken out twice; Back
// from the lobby without a page to ask in is the player's own.
import type { GameState } from "@simeonts/quizzard-quiz-player";
import { step } from "@simeonts/quizzard-quiz-player";
import { type ChangeListener, type ExtensionHost, screenKinds } from "@simeonts/quizzard-quiz-player/kit";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type OnlineAction, onlineExtension, onlineOf } from "../src/host/index.ts";
import { FakeRoom } from "./fake-room.ts";
import { gameOf, quizOf } from "./quiz.ts";
import { FILE, LABELS, indexOf } from "./two-questions.ts";
import { tableOf } from "./walk.ts";

const QUIZ = quizOf(FILE);
const TABLE = tableOf(FILE);

/** A room opened from a game on its teams screen, with Owls (seat 1) and Cats (seat 2) in its lobby. */
async function lobby() {
  const room = new FakeRoom();
  const extension = onlineExtension({
    quiz: QUIZ, rooms: "https://rooms.test", site: "https://quizmage.test", lang: "en", labels: LABELS,
    holdUpdates: () => () => undefined, createSocket: room.createSocket, fetch: room.fetch, random: () => 0,
  });
  const wrapped = extension.step(step);
  const listeners = new Set<ChangeListener>();
  const fresh = gameOf(FILE, 2);
  let state: GameState = step(fresh, { type: "jump", index: indexOf(fresh, "teams") }, screenKinds, QUIZ);
  const player: ExtensionHost = {
    getState: () => state,
    adopt: (next) => {
      const before = state;
      state = next;
      for (const listener of listeners) listener(state, before);
    },
    dispatch: (action) => { player.adopt(wrapped(state, action, screenKinds, QUIZ)); },
    onChange: (listener) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
  extension.attach(player);
  await extension.open();
  room.settle();
  room.phone("p1", { t: "join", name: "Owls", hero: "banana-nerd" });
  room.phone("p2", { t: "join", name: "Cats", hero: "cactus-cool" });
  room.settle();
  /** The host's choice made as the lobby's view makes it. */
  const act = (action: OnlineAction): void => {
    player.adopt(TABLE.apply(player.getState(), action));
    room.settle();
  };
  return { room, player, act };
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("the host's choices in the lobby, told to the room", () => {
  it("renames a seat once", async () => {
    const { room, player, act } = await lobby();
    act({ type: "lobbyName", seat: 2, name: "Lions" });
    act({ type: "lobbyName", seat: 2, name: "Lions" });
    expect(room.sent("seat")).toEqual([expect.objectContaining({ seat: 2, name: "Lions" })]);
    expect(room.room.stored.seats[2]?.name).toBe("Lions");
    expect(onlineOf(player.getState())?.lobby.map((entry) => entry.name)).toEqual(["Owls", "Lions"]);
  });

  it("removes a seat once, and the room's word of it leaves the lobby as it is", async () => {
    const { room, player, act } = await lobby();
    act({ type: "lobbyRemove", seat: 1 });
    expect(room.sent("seat")).toEqual([expect.objectContaining({ seat: 1, remove: true })]);
    expect(room.room.stored.seats[1]?.gone).toBe(true);
    expect(onlineOf(player.getState())?.lobby.map((entry) => entry.name)).toEqual(["Cats"]);
    player.dispatch({ type: "setSound", value: true });
    room.settle();
    expect(room.sent("seat")).toHaveLength(1);
  });

  it("lets Back through when there is no page to ask in", async () => {
    const { player } = await lobby();
    const before = player.getState();
    player.dispatch({ type: "back" });
    expect(player.getState().index).toBe(Math.max(0, before.index - 1));
  });
});
