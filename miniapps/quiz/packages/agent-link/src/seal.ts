// The shape of a quiz sealed for the inbox (docs/agents/SPEC.md §4d): a new quiz an assistant made while the app was
// closed waits at the relay as bytes only the device can open. The app makes a P-256 key pair and sends the public
// point in its `hello`; the relay seals each quiz to it — a one-time key pair of its own, ECDH, HKDF-SHA-256, AES-256-GCM
// — and keeps nothing it could open it with. This file is the text both sides agree on, and nothing else: the crypto
// itself is the relay's (services/agents/src/seal.ts) and the app's (miniapp/src/agent/inbox-open.ts), each with its
// platform's WebCrypto.
//   sealed = base64url( version 1 | the sender's one-time public point, 65 | nonce, 12 | ciphertext with its 16-byte tag )
//   key    = HKDF-SHA-256( ECDH(one-time private, device public), salt = one-time point | device point, info = SEAL_INFO )
//   the item's id is the additional data: a sealed text moved under another id does not open.

/** The format's version, the first byte of every sealed text. */
export const SEAL_VERSION = 1;
/** An uncompressed P-256 point: 0x04, x, y. */
export const SEAL_POINT_BYTES = 65;
/** The AES-GCM nonce. */
export const SEAL_NONCE_BYTES = 12;
/** The AES-GCM tag at the end of the ciphertext. */
export const SEAL_TAG_BYTES = 16;
/** HKDF's `info`: what the derived key is for. */
export const SEAL_INFO = "quizmage-inbox-v1";
/** The first byte of an uncompressed point. */
const UNCOMPRESSED = 4;
const BASE64URL = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const HEAD_BYTES = 1 + SEAL_POINT_BYTES + SEAL_NONCE_BYTES;
/** Each character's six bits, by its code. */
const VALUES: ReadonlyMap<number, number> = new Map(Array.from({ length: BASE64URL.length }, (_unused, value) => [BASE64URL.charCodeAt(value), value]));
const ALL_BASE64URL = /^[A-Za-z0-9_-]*$/;
/** Base64url characters that hold the version and the point, and nothing cut in two: 104 characters are 78 bytes. */
const HEAD_CHARACTERS = 104;

/** The parts of a sealed text. */
export interface SealedParts {
  /** The sender's one-time public point. */
  readonly point: Uint8Array;
  readonly nonce: Uint8Array;
  /** The ciphertext with its tag. */
  readonly body: Uint8Array;
}

/**
 * Reads base64url text (no padding) back into bytes.
 * @param text - what `base64url` wrote
 * @returns `null` for a character outside the alphabet or a length no bytes give
 */
export function fromBase64url(text: string): Uint8Array | null {
  if (text.length % 4 === 1) return null;
  const bytes = new Uint8Array(Math.floor((text.length * 3) / 4));
  let at = 0;
  for (let index = 0; index < text.length; index += 4) {
    let chunk = 0;
    const characters = Math.min(4, text.length - index);
    for (let place = 0; place < 4; place += 1) {
      const value = place < characters ? VALUES.get(text.charCodeAt(index + place)) : 0;
      if (value === undefined) return null;
      chunk = (chunk << 6) | value;
    }
    for (let place = 0; place < characters - 1; place += 1) {
      bytes[at] = (chunk >> (16 - 8 * place)) & 255;
      at += 1;
    }
  }
  return bytes;
}

function isPoint(bytes: Uint8Array | null): bytes is Uint8Array {
  return bytes?.length === SEAL_POINT_BYTES && bytes[0] === UNCOMPRESSED;
}

/**
 * Tells whether a text has the shape of a device's public inbox key: an uncompressed P-256 point as base64url. Whether
 * the point is on the curve is the platform's to say, when the key is imported.
 * @param text - any text
 */
export function isInboxKey(text: string): boolean {
  return text.length === Math.ceil((SEAL_POINT_BYTES * 4) / 3) && isPoint(fromBase64url(text));
}

/**
 * Writes a sealed text from its parts.
 * @param parts - the one-time point, the nonce and the ciphertext with its tag
 * @param write - bytes to base64url (code.ts `base64url`)
 * @returns `null` when a part has not its length
 */
export function writeSealed(parts: SealedParts, write: (bytes: Uint8Array) => string): string | null {
  const { point, nonce, body } = parts;
  if (!isPoint(point) || nonce.length !== SEAL_NONCE_BYTES || body.length < SEAL_TAG_BYTES) return null;
  const all = new Uint8Array(HEAD_BYTES + body.length);
  all[0] = SEAL_VERSION;
  all.set(point, 1);
  all.set(nonce, 1 + SEAL_POINT_BYTES);
  all.set(body, HEAD_BYTES);
  return write(all);
}

/**
 * Reads a sealed text into its parts.
 * @param sealed - what the relay kept
 * @returns `null` for anything that is not a sealed text of this version
 */
export function readSealed(sealed: string): SealedParts | null {
  const all = fromBase64url(sealed);
  if (all === null || all.length < HEAD_BYTES + SEAL_TAG_BYTES || all[0] !== SEAL_VERSION) return null;
  const point = all.slice(1, 1 + SEAL_POINT_BYTES);
  return isPoint(point) ? { point, nonce: all.slice(1 + SEAL_POINT_BYTES, HEAD_BYTES), body: all.slice(HEAD_BYTES) } : null;
}

/**
 * Tells whether a text has the shape of a sealed quiz, without reading all of it into bytes: its characters, its
 * version and the start of its point.
 * @param sealed - any text
 */
export function isSealed(sealed: string): boolean {
  if (sealed.length % 4 === 1 || sealed.length < Math.ceil(((HEAD_BYTES + SEAL_TAG_BYTES) * 4) / 3) || !ALL_BASE64URL.test(sealed)) return false;
  const head = fromBase64url(sealed.slice(0, HEAD_CHARACTERS));
  return head?.[0] === SEAL_VERSION && head[1] === UNCOMPRESSED;
}

/**
 * HKDF's salt: the two public points the shared secret was made of, the sender's first.
 * @param point - the sender's one-time public point
 * @param recipient - the device's public point
 */
export function sealSalt(point: Uint8Array, recipient: Uint8Array): Uint8Array {
  const salt = new Uint8Array(point.length + recipient.length);
  salt.set(point, 0);
  salt.set(recipient, point.length);
  return salt;
}
