// Goes into a room by its PIN — from the address (a scanned QR code, a link from a message), from the PIN field, or from
// another link tapped while the page is open. A seat this phone keeps for the same PIN is taken `back`; a seat kept for
// ANOTHER room stays kept until the new room seats the team: an old invitation tapped by mistake must not cost a team
// the game it is playing (its own link, or its PIN, brings it back).
import { phoneStart } from "@simeonts/quizzard-quiz-online-core";
import { pinOfHash } from "./address.ts";
import { type Run, clocksOf, openRoom, render } from "./run.ts";
import { type KeptSeat, readKeptSeat } from "./storage.ts";

/**
 * Asks a room: with the seat kept for it, or as a phone that has no team there yet.
 * @param run - the page
 * @param pin - the room's PIN
 * @param kept - the seat this phone keeps, in this room or in another
 */
function enter(run: Run, pin: string, kept: KeptSeat | null): void {
  const own = kept?.pin === pin ? kept : null;
  run.draft.pin = pin;
  run.pendingJoin = null;
  run.roomVersion = null;
  run.page = { model: own === null ? phoneStart() : phoneStart(own), room: pin, away: false, hadSeat: own !== null, pinError: null, teamError: null, editing: false, viewed: null };
  openRoom(run);
}

/**
 * Goes into the room of a PIN.
 * @param run - the page
 * @param pin - six digits
 */
export function enterRoom(run: Run, pin: string): void {
  enter(run, pin, readKeptSeat(clocksOf(run).wall));
}

/**
 * Where the page begins: the room of the address's PIN, else the kept seat's, else nothing yet (the PIN screen).
 * @param run - the page
 */
export function begin(run: Run): void {
  const kept = readKeptSeat(clocksOf(run).wall);
  const pin = pinOfHash(run.options.location.hash) ?? kept?.pin ?? null;
  if (pin !== null) enter(run, pin, kept);
}

/**
 * The address changed under the open page: a link to a room was tapped, and a browser loads nothing when only the `#`
 * differs. Another room's PIN goes to that room; the same room's, or a hash with no PIN in it, changes nothing.
 * @param run - the page
 * @param hash - the address's new hash
 */
export function followHash(run: Run, hash: string): void {
  const pin = pinOfHash(hash);
  if (pin === null || pin === run.page.room) return;
  // What is typed and not sent belongs to the room being left: it goes out while its socket is still there.
  run.drawn?.view.flush?.();
  Object.assign(run.draft, { hero: null, typed: null });
  enterRoom(run, pin);
  render(run);
}
