// Where a `show` takes the room (docs/online/ARCHITECTURE.md §4 "Room states"): one rule, read by the room when it
// applies a host's `show` and by the host's link model when the room acknowledges it, so both agree without a patch.
import type { RoomState, Show } from "./protocol.ts";

/** Where a room is, as a `show` needs it: its state and the question it is open or locked on. */
export interface ShowPlace {
  readonly state: RoomState;
  /** The question of an `open` or `locked` room; `null` otherwise. */
  readonly q: string | null;
}

/** Where a `show` leaves a room, and whether it opened a question anew (answers start empty). */
export interface ShowMove {
  readonly state: RoomState;
  readonly opens: boolean;
}

/**
 * Returns where a host's `show` takes the room: a question opens (`open`), unless the room is already open or locked on
 * that same question — then it stays where it is and only the clock changes; anything else is `idle`, except that a
 * lobby shown again stays the lobby. An ended room shown the end again stays ended; shown anything else, it is back in
 * play (the host went back from the final screen).
 * @param place - where the room is
 * @param show - what the host shows now
 */
export function afterShow(place: ShowPlace, show: Show): ShowMove {
  if (place.state === "ended" && show.at === "end") return { state: "ended", opens: false };
  if (show.at === "question") {
    const same = (place.state === "open" || place.state === "locked") && place.q === show.q.id;
    return same ? { state: place.state, opens: false } : { state: "open", opens: true };
  }
  if (show.at === "lobby" && place.state === "lobby") return { state: "lobby", opens: false };
  return { state: "idle", opens: false };
}
