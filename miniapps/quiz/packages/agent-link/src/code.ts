// The pairing code and the device key as text (docs/agents/SPEC.md §4b): the code a person reads off the app and types
// on the sign-in page — 8 characters without look-alikes, drawn fairly from random bytes — and the key that names a
// device to the relay, written as base64url like the rooms' secrets. The bytes come from the caller (`crypto`); hashing
// is the relay's and the app's. Pure: no `crypto`, no `btoa`, no `Buffer`.

/**
 * The characters of a pairing code: capital letters and digits without the look-alikes I, O, 0 and 1. Thirty-two of
 * them, so five bits of a random byte pick one and every character is as likely as any other.
 */
export const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
/** How many characters a pairing code has: 32^8, about 1.1 million million codes. */
export const CODE_LENGTH = 8;
/** How many random bytes {@link codeFrom} needs: one a character. */
export const CODE_SOURCE_BYTES = CODE_LENGTH;
/** How long a pairing code is good for, in ms (SPEC §4b: ten minutes). */
export const CODE_TTL_MS = 600_000;
/** Wrong codes one address may type per {@link CODE_TRIES_WINDOW_MS} before it waits (the relay's `CODE_TRIES` can change it). */
export const CODE_TRIES = 5;
/** The window wrong codes are counted in, in ms. */
export const CODE_TRIES_WINDOW_MS = 600_000;
/** Longest text read as a typed code: a code with a few spaces and hyphens. */
const TYPED_MAX = 32;

/** How many random bytes a device key is made of. */
export const DEVICE_KEY_BYTES = 16;
/** How many base64url characters a device key has. */
export const DEVICE_KEY_LENGTH = 22;
/** How many base64url characters the SHA-256 of a device key has: the name the relay knows a device by. */
export const DEVICE_HASH_LENGTH = 43;

const BASE64URL = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const CODE = new RegExp(`^[${CODE_ALPHABET}]{${String(CODE_LENGTH)}}$`);
const DEVICE_KEY = new RegExp(`^[A-Za-z0-9_-]{${String(DEVICE_KEY_LENGTH)}}$`);
const DEVICE_HASH = new RegExp(`^[A-Za-z0-9_-]{${String(DEVICE_HASH_LENGTH)}}$`);
const SEPARATORS = /[\s-]/g;

/**
 * Writes a pairing code from random bytes: the low five bits of each byte pick a character, so no code is favoured.
 * @param bytes - random bytes
 * @returns {@link CODE_LENGTH} characters of {@link CODE_ALPHABET}; `null` unless exactly {@link CODE_SOURCE_BYTES} bytes were given
 */
export function codeFrom(bytes: Uint8Array): string | null {
  if (bytes.length !== CODE_SOURCE_BYTES) return null;
  let code = "";
  for (const byte of bytes) code += CODE_ALPHABET.charAt(byte & 31);
  return code;
}

/**
 * Tells whether a text is a pairing code as the relay keeps it: exactly {@link CODE_LENGTH} characters of the alphabet.
 * @param text - anything
 */
export function isCode(text: string): boolean {
  return CODE.test(text);
}

/**
 * Reads a code as a person typed it: any case, with spaces or hyphens anywhere.
 * @param typed - the field's text
 * @returns the code in capitals without separators; `null` when it is not a code (also for a look-alike: there is none in a code)
 */
export function readCode(typed: string): string | null {
  if (typed.length > TYPED_MAX) return null;
  const code = typed.replace(SEPARATORS, "").toUpperCase();
  return isCode(code) ? code : null;
}

/**
 * Writes a code as the app shows it: two groups of four, `ABCD-EFGH`.
 * @param code - a pairing code
 */
export function showCode(code: string): string {
  const half = CODE_LENGTH / 2;
  return `${code.slice(0, half)}-${code.slice(half)}`;
}

/**
 * Writes bytes as base64url without padding (RFC 4648 §5).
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
 * Writes a new device key from {@link DEVICE_KEY_BYTES} random bytes.
 * @param bytes - random bytes
 * @returns {@link DEVICE_KEY_LENGTH} base64url characters; `null` unless exactly {@link DEVICE_KEY_BYTES} bytes were given
 */
export function deviceKeyFrom(bytes: Uint8Array): string | null {
  return bytes.length === DEVICE_KEY_BYTES ? base64url(bytes) : null;
}

/**
 * Tells whether a text has the shape of a device key: {@link DEVICE_KEY_LENGTH} base64url characters.
 * @param text - anything
 */
export function isDeviceKey(text: string): boolean {
  return DEVICE_KEY.test(text);
}

/**
 * Tells whether a text has the shape of a device key's SHA-256 as base64url: {@link DEVICE_HASH_LENGTH} characters.
 * @param text - anything
 */
export function isDeviceHash(text: string): boolean {
  return DEVICE_HASH.test(text);
}
