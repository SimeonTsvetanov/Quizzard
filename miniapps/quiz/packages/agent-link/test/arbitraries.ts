// Arbitraries shared by the link's tests: valid frames of each direction, built field by field from the limits.
import fc from "fast-check";
import { ASSISTANT_NAME_MAX, type AllowedLink, type AppUp, CALL_ID_MAX, DEVICE_KEY_LENGTH, INBOX_MAX, type InboxItem, SEAL_NONCE_BYTES, SEAL_POINT_BYTES, base64url, writeSealed, type Json, type JsonObject, LINKS_MAX, LINK_ID_MAX, LINK_ID_MIN, type LinkTool, type RelayDown, TOOL_NAME_MAX, shownName } from "../src/index.ts";

const BASE64URL = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const LOWER = "abcdefghijklmnopqrstuvwxyz";

const chars = (alphabet: string, minLength: number, maxLength: number): fc.Arbitrary<string> =>
  fc.array(fc.constantFrom(...alphabet.split("")), { minLength, maxLength }).map((list) => list.join(""));

/** A device key: 22 base64url characters. */
export const deviceKey = chars(BASE64URL, DEVICE_KEY_LENGTH, DEVICE_KEY_LENGTH);
/** A call id. */
export const callId = chars(BASE64URL, 1, CALL_ID_MAX);
/** A tool name: a lower-case letter, then letters, digits and underscores. */
export const toolName = fc.tuple(fc.constantFrom(...LOWER.split("")), chars(`${LOWER}0123456789_`, 0, TOOL_NAME_MAX - 1)).map(([first, rest]) => first + rest);

// Because JSON has no -0 and a reader's copy is compared after a round trip through JSON text.
const jsonValue: fc.Arbitrary<Json> = fc.jsonValue({ maxDepth: 4 }).map((value) => JSON.parse(JSON.stringify(value)) as Json);
/** A small JSON object without a `__proto__` key. */
export const jsonObject: fc.Arbitrary<JsonObject> = fc
  .dictionary(
    fc.string({ maxLength: 8 }).filter((key) => key !== "__proto__"),
    jsonValue.filter((value) => !JSON.stringify(value).includes("__proto__")),
    { maxKeys: 5 },
  )
  .map((value) => JSON.parse(JSON.stringify(value)) as JsonObject);

/** A tool as an app offers it. */
export const tool: fc.Arbitrary<LinkTool> = fc.record({
  name: toolName,
  title: fc.string({ minLength: 1, maxLength: 40 }),
  description: fc.string({ minLength: 1, maxLength: 200 }),
  inputSchema: jsonObject.map((extra) => ({ ...extra, type: "object" })),
  hints: fc.record({ readOnly: fc.boolean(), asksPerson: fc.boolean(), returnsUserText: fc.boolean() }),
});

/** A sign-in's id. */
export const linkId = chars(BASE64URL, LINK_ID_MIN, LINK_ID_MAX);
const hostName = fc.constantFrom("claude.ai", "chatgpt.com", "localhost:3118", "[::1]:8080");
/** A name as the relay sends it: any text, made showable. */
export const assistantName = fc.string({ maxLength: ASSISTANT_NAME_MAX * 2, unit: "binary" }).map(shownName);
const ask = { link: linkId, host: hostName, name: assistantName, verified: fc.boolean() };
/** A sign-in the person allowed. */
export const allowedLink: fc.Arbitrary<AllowedLink> = fc.record({ ...ask, since: fc.nat() });

/** An uncompressed point's bytes: 4, then 64 of anything. */
const point = fc.uint8Array({ minLength: SEAL_POINT_BYTES - 1, maxLength: SEAL_POINT_BYTES - 1 }).map((rest) => Uint8Array.of(4, ...rest));
/** A device's public inbox key as text. */
export const inboxKey = point.map(base64url);
/** A sealed text: any bytes in the right places. */
export const sealedText = fc
  .tuple(point, fc.uint8Array({ minLength: SEAL_NONCE_BYTES, maxLength: SEAL_NONCE_BYTES }), fc.uint8Array({ minLength: 16, maxLength: 80 }))
  .map(([one, nonce, body]) => writeSealed({ point: one, nonce, body }, base64url) ?? "");
/** A waiting quiz as the relay hands it over. */
export const inboxItem: fc.Arbitrary<InboxItem> = fc.record({ id: callId, sealed: sealedText, since: fc.nat() });

/** A frame of the app. */
export const appUp: fc.Arbitrary<AppUp> = fc.oneof(
  fc.record({ t: fc.constant("hello" as const), key: deviceKey, tools: fc.uniqueArray(tool, { maxLength: 4, selector: (one) => one.name }) }),
  fc.record({ t: fc.constant("hello" as const), key: deviceKey, tools: fc.constant([]), inboxKey }),
  fc.record({ t: fc.constantFrom("took" as const, "dropped" as const), id: callId }),
  fc.record({ t: fc.constant("result" as const), id: callId, ok: fc.boolean(), text: fc.string({ maxLength: 200 }) }),
  fc.record({ t: fc.constant("result" as const), id: callId, ok: fc.boolean(), text: fc.string({ maxLength: 200 }), data: jsonObject }),
  fc.record({ t: fc.constantFrom("allow" as const, "refuse" as const, "drop" as const), link: linkId }),
  fc.constant({ t: "bye" as const }),
);

/** A frame of the relay. */
export const relayDown: fc.Arbitrary<RelayDown> = fc.oneof(
  fc.constant({ t: "welcome" as const }),
  fc.record({ t: fc.constant("asking" as const), ...ask }),
  fc.record({ t: fc.constant("links" as const), links: fc.uniqueArray(allowedLink, { maxLength: LINKS_MAX, selector: (one) => one.link }) }),
  fc.record({ t: fc.constant("linked" as const), host: hostName }),
  fc.record({ t: fc.constant("inbox" as const), items: fc.uniqueArray(inboxItem, { minLength: 1, maxLength: INBOX_MAX, selector: (one) => one.id }) }),
  fc.record({ t: fc.constant("call" as const), id: callId, name: toolName, input: jsonObject }),
  fc.record({ t: fc.constant("cancel" as const), id: callId }),
  fc.record({ t: fc.constant("bye" as const), why: fc.constantFrom("version" as const, "replaced" as const, "disconnected" as const, "budget" as const, "silent" as const) }),
);

// The package is compiled without the DOM's or Node's types (it runs in a page and in a Worker): the tests name the one
// thing of the platform they compare with.
declare const TextEncoder: new () => { encode(text: string): { readonly length: number } };

/**
 * The length of a text in UTF-8 bytes as the platform's own encoder counts it.
 * @param text - any text
 */
export function encodedLength(text: string): number {
  return new TextEncoder().encode(text).length;
}
