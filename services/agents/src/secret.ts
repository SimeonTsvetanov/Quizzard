// The relay's randomness and hashing: agent-link turns bytes into a pairing code; the bytes come from the Worker's
// `crypto` here. A device key and a code are kept only as SHA-256 (docs/agents/SPEC.md §4b).
import { CODE_SOURCE_BYTES, base64url, codeFrom } from "@simeonts/quizzard-quiz-agent-link";

/** Random bytes in a call's id, a day's salt: 96 bits, 16 base64url characters. */
const ID_BYTES = 12;

/**
 * Draws a pairing code, every code as likely as any other.
 * @throws {@link Error} only if agent-link's code length changed without this file
 */
export function drawCode(): string {
  const code = codeFrom(crypto.getRandomValues(new Uint8Array(CODE_SOURCE_BYTES)));
  if (code === null) throw new Error("The random bytes do not make a code.");
  return code;
}

/** Makes a random id: a call's id on the link, a day's salt. */
export function newId(): string {
  return base64url(crypto.getRandomValues(new Uint8Array(ID_BYTES)));
}

/**
 * Returns the SHA-256 of a text as base64url (43 characters) — the only form a device key or a code is kept in.
 * @param secret - a device key or a code as the client sends it
 */
export async function hashSecret(secret: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  return base64url(new Uint8Array(digest));
}
