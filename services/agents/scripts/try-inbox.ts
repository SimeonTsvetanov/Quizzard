// The device's inbox pair for scripts/try-client.ts: the app's side of a quiz made while the app was closed
// (docs/agents/SPEC.md §4d; the app's own code is miniapp `storage/agent-inbox.ts` and `agent/inbox.ts`).
import { type InboxItem, SEAL_INFO, base64url, readSealed, sealSalt } from "@simeonts/quizzard-quiz-agent-link";

/** The device's inbox pair, as the app keeps it: the public half for the `hello`, and the way to open what was sealed to it. */
export interface InboxPair {
  readonly publicKey: string;
  readonly open: (item: InboxItem) => Promise<unknown>;
}

/** Makes the inbox pair of a device (the app's side: miniapp `storage/agent-inbox.ts`, `agent/inbox.ts`). */
export async function inboxPair(): Promise<InboxPair> {
  const curve = { name: "ECDH", namedCurve: "P-256" } as const;
  const pair = await crypto.subtle.generateKey(curve, false, ["deriveBits"]);
  const mine = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  return {
    publicKey: base64url(mine),
    open: async (item) => {
      const parts = readSealed(item.sealed);
      if (parts === null) throw new Error("an inbox item is not sealed");
      const theirs = await crypto.subtle.importKey("raw", new Uint8Array(parts.point), curve, false, []);
      const material = await crypto.subtle.importKey("raw", await crypto.subtle.deriveBits({ name: "ECDH", public: theirs }, pair.privateKey, 256), "HKDF", false, ["deriveKey"]);
      const key = await crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(sealSalt(parts.point, mine)), info: new TextEncoder().encode(SEAL_INFO) }, material, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
      const text = new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: new Uint8Array(parts.nonce), additionalData: new TextEncoder().encode(item.id) }, key, new Uint8Array(parts.body)));
      return JSON.parse(text) as unknown;
    },
  };
}
