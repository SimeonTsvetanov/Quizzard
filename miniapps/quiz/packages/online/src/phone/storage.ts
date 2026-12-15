// The only browser storage of the phone page (online ARCHITECTURE §4 "PIN / token", "Version (B5)"; ESLint keeps it here).
// `quizzard:v1:join` = `{ pin, seat, token, until }` in localStorage: written when the room seats the team, read after a
// reload to come `back` to the same seat, deleted at a `bye` or once `until` has passed (a fact for the privacy text,
// ON-09). And one flag in sessionStorage: the page already reloaded once for a newer room, so it never loops.
import { type Seat, isPin, isSecret } from "@simeonts/quizzard-quiz-online-core";

/** The key of the kept seat (`app.id` prefix, as every key of Quizmage). */
export const JOIN_KEY = "quizzard:v1:join";
/** The key of the one-reload flag (this tab only). */
export const RELOAD_KEY = "quizzard:v1:join-reloaded";

/** A seat kept on the phone for the room's life. */
export interface KeptSeat {
  readonly pin: string;
  readonly seat: Seat;
  readonly token: string;
  /** Wall-clock ms after which the room is gone whatever happened (its lifetime from the join). */
  readonly until: number;
}

/** Tells whether a value read back is a kept seat, every field checked. */
function isKeptSeat(value: unknown): value is KeptSeat {
  if (typeof value !== "object" || value === null) return false;
  // because any object's fields can be read as unknown; each one is checked below
  const { pin, seat, token, until } = value as Record<string, unknown>;
  return typeof pin === "string" && isPin(pin) && typeof seat === "number" && Number.isSafeInteger(seat) && seat > 0
    && typeof token === "string" && isSecret(token) && typeof until === "number" && Number.isFinite(until);
}

/**
 * Returns the kept seat, or `null`: none, unreadable, or past its `until` — then it is deleted too.
 * @param now - the wall clock, in ms
 */
export function readKeptSeat(now: number): KeptSeat | null {
  let value: unknown;
  try {
    value = JSON.parse(localStorage.getItem(JOIN_KEY) ?? "null");
  } catch {
    // Because a broken entry is no seat: it is cleared below like an expired one.
    value = false;
  }
  if (isKeptSeat(value) && value.until > now) return value;
  if (value !== null) forgetKeptSeat();
  return null;
}

/**
 * Keeps the seat the room gave this team.
 * @param kept - the room's PIN, the seat, its token and when the room is gone at the latest
 */
export function keepSeat(kept: KeptSeat): void {
  try {
    localStorage.setItem(JOIN_KEY, JSON.stringify(kept));
  } catch {
    // Because storage can be full or blocked (private mode): the game goes on, only a reload loses the seat.
  }
}

/** Deletes the kept seat. */
export function forgetKeptSeat(): void {
  try {
    localStorage.removeItem(JOIN_KEY);
  } catch {
    // Because blocked storage holds nothing to delete.
  }
}

/** Tells whether this tab already reloaded once for a newer room. */
export function hasReloaded(): boolean {
  try {
    return sessionStorage.getItem(RELOAD_KEY) === "1";
  } catch {
    // Because without storage the page cannot remember a reload: it never reloads, so it never loops.
    return true;
  }
}

/**
 * Remembers, or forgets, that this tab reloaded once for a newer room.
 * @param reloaded - `true` before the reload; `false` once a room took the page in
 */
export function markReloaded(reloaded: boolean): void {
  try {
    if (reloaded) sessionStorage.setItem(RELOAD_KEY, "1");
    else sessionStorage.removeItem(RELOAD_KEY);
  } catch {
    // Because blocked storage is read as "reloaded" (hasReloaded), the page never loops.
  }
}
