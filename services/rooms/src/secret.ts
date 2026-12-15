// The room server's randomness and hashing (docs/online/ARCHITECTURE.md §4 "PIN", "Host key, seat token"): online-core
// turns bytes into a PIN or a secret; the bytes come from the Worker's `crypto` here. A secret is kept only as SHA-256.
import { PIN_SOURCE_BYTES, SECRET_BYTES, base64url, pinFrom, secretFrom } from "@simeonts/quizzard-quiz-online-core";

/**
 * Draws a six-digit PIN, every PIN as likely as any other.
 * @throws {@link Error} when every byte triple of the draw was rejected (about twice in a hundred billion draws)
 */
export function drawPin(): string {
  const pin = pinFrom(crypto.getRandomValues(new Uint8Array(PIN_SOURCE_BYTES)));
  if (pin === null) throw new Error("No PIN in the random bytes drawn.");
  return pin;
}

/**
 * Makes a new host key or seat token: 16 random bytes as 22 base64url characters.
 * @throws {@link Error} only if online-core's secret length changed without this file
 */
export function newSecret(): string {
  const secret = secretFrom(crypto.getRandomValues(new Uint8Array(SECRET_BYTES)));
  if (secret === null) throw new Error("The random bytes do not make a secret.");
  return secret;
}

/**
 * Returns the SHA-256 of a secret's text as base64url — the only form a room stores.
 * @param secret - a host key or seat token as the client sends it
 */
export async function hashSecret(secret: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  return base64url(new Uint8Array(digest));
}
