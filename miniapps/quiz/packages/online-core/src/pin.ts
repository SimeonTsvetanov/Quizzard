// A room's PIN and its secrets as text (docs/online/ARCHITECTURE.md §4 "PIN", "Host key, seat token"): six digits drawn
// fairly from random bytes, and a host key or seat token written as base64url. The bytes come from the caller (the
// Worker's `crypto`); hashing a secret is the room's. Pure: no `crypto`, no `btoa`, no `Buffer`.
import { BAD, secret } from "./fields.ts";

/** How many random bytes a host key or a seat token is made of. */
export const SECRET_BYTES = 16;
/**
 * How many random bytes to hand {@link pinFrom}: eight tries of three bytes, each kept with a chance of 95 %, so all
 * eight fail about twice in a hundred billion draws.
 */
export const PIN_SOURCE_BYTES = 24;

const PINS = 1_000_000;
/** The largest multiple of {@link PINS} that three bytes can hold: a value at or above it would favour low PINs. */
const PIN_CEILING = Math.floor(2 ** 24 / PINS) * PINS;
const PIN = /^[0-9]{6}$/;
const BASE64URL = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

/**
 * Draws a six-digit PIN from random bytes, every PIN as likely as any other: three bytes at a time are read as a number
 * and kept only below the largest multiple of a million they can hold (rejection sampling), so no PIN is favoured.
 * @param bytes - random bytes ({@link PIN_SOURCE_BYTES} are plenty)
 * @returns six digits, leading zeros kept; `null` when every three bytes were rejected or fewer than three were given
 */
export function pinFrom(bytes: Uint8Array): string | null {
  for (let index = 0; index + 3 <= bytes.length; index += 3) {
    const value = ((bytes[index] ?? 0) << 16) | ((bytes[index + 1] ?? 0) << 8) | (bytes[index + 2] ?? 0);
    if (value < PIN_CEILING) return String(value % PINS).padStart(6, "0");
  }
  return null;
}

/**
 * Tells whether a text is a PIN: exactly six digits 0–9.
 * @param text - anything typed or read from an address
 */
export function isPin(text: string): boolean {
  return PIN.test(text);
}

/**
 * Writes bytes as base64url without padding (RFC 4648 §5): three bytes are four characters, a last one or two are two
 * or three.
 * @param bytes - any bytes
 */
export function base64url(bytes: Uint8Array): string {
  let text = "";
  for (let index = 0; index < bytes.length; index += 3) {
    const left = bytes.length - index;
    const chunk = ((bytes[index] ?? 0) << 16) | ((bytes[index + 1] ?? 0) << 8) | (bytes[index + 2] ?? 0);
    const characters = Math.min(left, 3) + 1;
    for (let place = 0; place < characters; place += 1) text += BASE64URL.charAt((chunk >> (18 - 6 * place)) & 63);
  }
  return text;
}

/**
 * Writes a new host key or seat token from {@link SECRET_BYTES} random bytes.
 * @param bytes - random bytes
 * @returns 22 base64url characters; `null` unless exactly {@link SECRET_BYTES} bytes were given
 */
export function secretFrom(bytes: Uint8Array): string | null {
  return bytes.length === SECRET_BYTES ? base64url(bytes) : null;
}

/**
 * Tells whether a text has the shape of a host key or a seat token, as the frame readers check it: 22 base64url characters.
 * @param text - anything
 */
export function isSecret(text: string): boolean {
  return secret(text) !== BAD;
}
