// The final screen and the room's end (code review of the host side, finding 2): the final screen ends the room at once
// (`show` end, then `end`); leaving it — "Back to where I was", Back, a jump — shows the room the screen the game is on
// again, and a room that opens again on that `show` (the room's rule once a host may leave its final screen) takes
// questions and locks as before; the final screen reached again ends it again. A room that is gone says `bye expired`,
// even before its picture: the game goes on alone.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { onlineOf } from "../src/host/index.ts";
import { FakeRoom } from "./fake-room.ts";
import { hosted, jumpTo, questionOnShow, startedRoom } from "./session-kit.ts";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

/** The `show` frames' places, in order. */
function shownPlaces(room: FakeRoom): readonly string[] {
  return room.sent("show").map((frame) => (frame.show.at === "question" ? `question:${frame.show.q.id}` : frame.show.at));
}

describe("the final screen visited and left", () => {
  it("ends the room, shows the room the game again when it is left, and ends it again when it is reached again", async () => {
    const room = new FakeRoom();
    room.reopens = true;
    const made = await startedRoom(room);
    const { player } = made;
    // On the round's rules: the jump to the final screen passes q1 and q2, and Back to where I was puts them back.
    const before = player.getState();
    jumpTo(made, "final");
    expect(shownPlaces(room).at(-1)).toBe("end");
    expect(room.sent("end")).toHaveLength(1);
    expect(room.state).toBe("ended");

    // "Back to where I was": the whole game put back.
    player.adopt(before);
    room.settle();
    expect(shownPlaces(room).at(-1)).toBe("round"); // the round's rules screen, as the stage shows it (Moni 2026-12-16)
    expect(room.state).toBe("idle");

    jumpTo(made, "question", "q1");
    expect(room.state).toBe("open");
    room.phone("p1", { t: "answer", q: "q1", n: 1, given: { type: "open", text: "Paris" } });
    player.dispatch({ type: "next" });
    room.settle();
    expect(questionOnShow(player.getState())).toBe("q2");
    expect(onlineOf(player.getState())?.sheets[made.owls]?.answers["q1"]).toEqual({ type: "open", text: "Paris" });

    // The final screen again, from the open q2: held for q2's lock, then the room is ended again.
    jumpTo(made, "final");
    expect(room.sent("lock").map((frame) => frame.q)).toEqual(["q1", "q2"]);
    expect(shownPlaces(room).at(-1)).toBe("end");
    expect(room.sent("end")).toHaveLength(2);
    expect(room.state).toBe("ended");
  });

  it("a saved game whose room is gone: the room's `bye expired` before any picture ends it, never 'lost connection'", async () => {
    const made = await startedRoom();
    const saved = made.save();
    made.detach();
    // A reload after the room was wiped (or a key the room no longer knows): `bye expired`, then the socket shuts.
    const gone = new FakeRoom();
    const again = hosted(gone, made.player.getState(), saved);
    gone.settle();
    expect(gone.sockets).toHaveLength(1);
    expect(onlineOf(again.player.getState())).toBeUndefined();
    expect(again.player.getState().teams.map((team) => team.name)).toEqual(["Owls", "Cats"]);
    vi.advanceTimersByTime(60_000);
    gone.settle();
    expect(gone.sockets).toHaveLength(1);
    expect(onlineOf(again.player.getState())).toBeUndefined();
  });

  it("does not end the room twice while the final screen stays on show", async () => {
    const made = await startedRoom();
    jumpTo(made, "final");
    made.player.dispatch({ type: "setSound", value: true });
    made.room.settle();
    expect(made.room.sent("end")).toHaveLength(1);
  });
});
