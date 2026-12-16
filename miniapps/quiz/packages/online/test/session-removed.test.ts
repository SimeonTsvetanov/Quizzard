// A team removed after Start stays removed (code review of the host side, finding 4): removed while the link is away —
// or with the page reloaded before the room took the removal — its seat comes back in the room's picture as "in", and
// must not come back as a team with 0 points; the room is told to remove it once the link is back.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { onlineOf } from "../src/host/index.ts";
import { reconnectDelay } from "../src/link/index.ts";
import { hosted, startedRoom } from "./session-kit.ts";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

/** Owls and Cats started; the host's link is cut (1006), the phones stay in, and the host removes Cats meanwhile. */
async function removedWhileAway() {
  const made = await startedRoom();
  made.room.cutHost();
  expect(onlineOf(made.player.getState())?.link).toBe("away");
  made.player.dispatch({ type: "removeTeam", teamId: made.cats });
  expect(made.player.getState().teams.map((team) => team.name)).toEqual(["Owls"]);
  expect(made.room.sent("seat")).toEqual([]);
  return made;
}

describe("a team removed after Start", () => {
  it("away: does not come back when the link is back, and the room is told to remove its seat", async () => {
    const { room, player } = await removedWhileAway();
    vi.advanceTimersByTime(reconnectDelay(0, 0));
    room.settle();
    expect(onlineOf(player.getState())?.link).toBe("on");
    expect(player.getState().teams.map((team) => team.name)).toEqual(["Owls"]);
    expect(room.sent("seat")).toEqual([expect.objectContaining({ seat: 2, remove: true })]);
    expect(room.room.stored.seats[2]?.gone).toBe(true);
    expect(Object.values(onlineOf(player.getState())?.seats ?? {})).toEqual([1]);
  });

  it("reload: the saved game keeps the removal, and the room is told once the reloaded page is in", async () => {
    const made = await removedWhileAway();
    const saved = made.save();
    made.detach();
    const again = hosted(made.room, made.player.getState(), saved);
    made.room.settle();
    expect(onlineOf(again.player.getState())?.link).toBe("on");
    expect(again.player.getState().teams.map((team) => team.name)).toEqual(["Owls"]);
    expect(made.room.sent("seat")).toEqual([expect.objectContaining({ seat: 2, remove: true })]);
    expect(made.room.room.stored.seats[2]?.gone).toBe(true);
  });

  it("a phone of the removed team that joins again comes in as a new team", async () => {
    const { room, player } = await removedWhileAway();
    vi.advanceTimersByTime(reconnectDelay(0, 0));
    room.settle();
    room.phone("p3", { t: "join", name: "Cats", hero: "cactus-cool" });
    room.settle();
    expect(player.getState().teams.map((team) => team.name)).toEqual(["Owls", "Cats"]);
    expect(Object.values(onlineOf(player.getState())?.seats ?? {})).toEqual([1, 3]);
  });
});
