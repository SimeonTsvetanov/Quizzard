// The phone page's address (online ARCHITECTURE §4 "Version (B5)", §7): the PIN a scanned QR code carries after `#`, the
// PIN as typed (spaces and the like taken out), the PIN as the big screen shows it, and the one reload before joining a
// room that speaks a newer protocol (`?v=` makes it a fresh copy of the page). Pure: the page hands in its location.
import { isPin } from "@simeonts/quizzard-quiz-online-core";

/** The PIN's length: six digits. */
export const PIN_DIGITS = 6;

/**
 * Returns the PIN of an address's hash (`#482913`, also `#482 913`), or `null` when the hash holds none.
 * @param hash - `location.hash`, with its `#`
 */
export function pinOfHash(hash: string): string | null {
  const text = decodeHash(hash).replace(/[\s-]/g, "");
  return isPin(text) ? text : null;
}

/** The hash without its `#`, decoded; as it is when it cannot be decoded. */
function decodeHash(hash: string): string {
  const text = hash.replace(/^#/, "");
  try {
    return decodeURIComponent(text);
  } catch {
    // Because a hash with a stray `%` is still worth reading as it is.
    return text;
  }
}

/**
 * Returns the digits of a typed PIN, at most six: spaces, dashes and anything else are dropped (a pasted "482 913").
 * @param typed - what the field holds
 */
export function digitsOf(typed: string): string {
  return typed.replace(/\D/g, "").slice(0, PIN_DIGITS);
}

/**
 * Returns a PIN as the big screen shows it, in two groups of three ("482 913"); fewer digits stay as they are, grouped.
 * @param digits - up to six digits
 */
export function groupPin(digits: string): string {
  return digits.length > 3 ? `${digits.slice(0, 3)} ${digits.slice(3)}` : digits;
}

/**
 * Returns the address of the page's one reload before joining (SPEC B5): the same page with `?v=<the room's version>`, so
 * no cached copy answers, and the PIN after `#`, so the reload lands on the team's screen again.
 * @param pathname - `location.pathname`
 * @param v - the room's protocol version
 * @param pin - the room's PIN
 * @param fresh - left out for the page's own reload; "Reload" by hand gives a mark of its own (`&r=`), so the address
 *   differs from the page's — a browser only jumps to the `#` of the address it is on, it loads nothing
 */
export function reloadAddress(pathname: string, v: number, pin: string, fresh?: string): string {
  return `${pathname}?v=${String(v)}${fresh === undefined ? "" : `&r=${fresh}`}#${pin}`;
}
