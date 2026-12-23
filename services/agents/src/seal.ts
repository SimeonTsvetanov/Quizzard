// Sealing a quiz for a device's inbox (docs/agents/SPEC.md §4d; the format is agent-link `seal.ts`): the relay makes a
// one-time P-256 key pair, agrees a secret with the device's public key (ECDH), derives an AES-256-GCM key from it
// (HKDF-SHA-256) and encrypts. The one-time private key is never kept, so what is stored can be opened only with the
// device's private key, which never leaves the person's browser.
import { SEAL_INFO, SEAL_NONCE_BYTES, base64url, fromBase64url, isInboxKey, sealSalt, writeSealed } from "@simeonts/quizzard-quiz-agent-link";

const CURVE = { name: "ECDH", namedCurve: "P-256" } as const;
const encoder = new TextEncoder();

/**
 * Reads a device's public inbox key as the platform takes it.
 * @param text - the key of a `hello`
 * @returns `null` when it is not a point on the curve
 */
export async function importInboxKey(text: string): Promise<CryptoKey | null> {
  const bytes = isInboxKey(text) ? fromBase64url(text) : null;
  if (bytes === null) return null;
  try {
    return await crypto.subtle.importKey("raw", bytes, CURVE, false, []);
  } catch {
    // Because bytes of the right length need not be a point on the curve.
    return null;
  }
}

/**
 * Seals a text so that only the holder of the device's private key can open it.
 * @param text - what is sealed: a `create_quiz` input as JSON text
 * @param recipient - the device's public inbox key, as its `hello` gave it
 * @param id - the item's id: bound into the seal, so the text opens only under this id
 * @returns the sealed text; `null` when the key cannot be used
 */
export async function seal(text: string, recipient: string, id: string): Promise<string | null> {
  const theirs = await importInboxKey(recipient);
  const theirPoint = fromBase64url(recipient);
  if (theirs === null || theirPoint === null) return null;
  // Safe: generating an ECDH key gives a pair.
  const once = (await crypto.subtle.generateKey(CURVE, true, ["deriveBits"])) as CryptoKeyPair;
  // Safe: the "raw" format of a public key is bytes.
  const point = new Uint8Array((await crypto.subtle.exportKey("raw", once.publicKey)) as ArrayBuffer);
  // The runtime reads `public`, as WebCrypto names it; its types call the field `$public`.
  const agreed = await crypto.subtle.deriveBits({ name: "ECDH", public: theirs } as unknown as SubtleCryptoDeriveKeyAlgorithm, once.privateKey, 256);
  const material = await crypto.subtle.importKey("raw", agreed, "HKDF", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: sealSalt(point, theirPoint), info: encoder.encode(SEAL_INFO) }, material, { name: "AES-GCM", length: 256 }, false, ["encrypt"]);
  const nonce = crypto.getRandomValues(new Uint8Array(SEAL_NONCE_BYTES));
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce, additionalData: encoder.encode(id) }, key, encoder.encode(text)));
  return writeSealed({ point, nonce, body }, base64url);
}
