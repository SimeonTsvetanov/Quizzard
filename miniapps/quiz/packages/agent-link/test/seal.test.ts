// The shape of a sealed inbox quiz (src/seal.ts): base64url both ways, the parts in and out, and what is refused.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { CALL_INPUT_MAX_BYTES, INBOX_FRAME_MAX_BYTES, INBOX_KEEP_MS, INBOX_KEY_LENGTH, INBOX_MAX, INBOX_SEALED_MAX, RELAY_FRAME_MAX_BYTES, SEAL_NONCE_BYTES, SEAL_OVERHEAD_BYTES, SEAL_POINT_BYTES, SEAL_TAG_BYTES, SEAL_VERSION, base64url, fromBase64url, isInboxKey, isSealed, readAppUp, readFrame, readRelayDown, readSealed, sealSalt, utf8Length, wrapFrame, writeSealed } from "../src/index.ts";

const point = (first = 4): Uint8Array => Uint8Array.from({ length: SEAL_POINT_BYTES }, (_unused, index) => (index === 0 ? first : index));
const nonce = Uint8Array.from({ length: SEAL_NONCE_BYTES }, (_unused, index) => 200 + index);
const body = Uint8Array.from({ length: SEAL_TAG_BYTES + 5 }, (_unused, index) => 100 + index);

describe("base64url", () => {
  it("reads back what it wrote, for every length", () => {
    fc.assert(fc.property(fc.uint8Array({ maxLength: 300 }), (bytes) => {
      expect(fromBase64url(base64url(bytes))).toEqual(bytes);
    }));
  });

  it("refuses a character outside the alphabet and a length no bytes give", () => {
    expect(fromBase64url("AA+A")).toBeNull();
    expect(fromBase64url("AA=A")).toBeNull();
    expect(fromBase64url("A")).toBeNull();
    expect(fromBase64url("AAAAA")).toBeNull();
    expect(fromBase64url("")).toEqual(new Uint8Array(0));
  });
});

describe("the inbox key", () => {
  it("is an uncompressed point as base64url, of one length", () => {
    const key = base64url(point());
    expect(key.length).toBe(INBOX_KEY_LENGTH);
    expect(isInboxKey(key)).toBe(true);
    expect(isInboxKey(base64url(point(3)))).toBe(false);
    expect(isInboxKey(key.slice(1))).toBe(false);
    expect(isInboxKey(`${key}A`)).toBe(false);
    expect(isInboxKey(`${key.slice(0, -1)}+`)).toBe(false);
  });
});

describe("a sealed text", () => {
  it("is written from its parts and read back", () => {
    const sealed = writeSealed({ point: point(), nonce, body }, base64url) ?? "";
    expect(isSealed(sealed)).toBe(true);
    expect(readSealed(sealed)).toEqual({ point: point(), nonce, body });
    // What sealing adds is what the limits count with.
    expect(fromBase64url(sealed)?.length).toBe(body.length - SEAL_TAG_BYTES + SEAL_OVERHEAD_BYTES);
  });

  it("is not written from parts of another length", () => {
    expect(writeSealed({ point: point(3), nonce, body }, base64url)).toBeNull();
    expect(writeSealed({ point: point().slice(1), nonce, body }, base64url)).toBeNull();
    expect(writeSealed({ point: point(), nonce: nonce.slice(1), body }, base64url)).toBeNull();
    expect(writeSealed({ point: point(), nonce, body: body.slice(0, SEAL_TAG_BYTES - 1) }, base64url)).toBeNull();
  });

  it("is refused when it is another version, too short, no point or not base64url", () => {
    const sealed = writeSealed({ point: point(), nonce, body }, base64url) ?? "";
    const bytes = fromBase64url(sealed) ?? new Uint8Array(0);
    const other = Uint8Array.from(bytes);
    other[0] = SEAL_VERSION + 1;
    const compressed = Uint8Array.from(bytes);
    compressed[1] = 2;
    for (const bad of [base64url(other), base64url(compressed), base64url(bytes.slice(0, 80)), `${sealed.slice(0, -1)}+`, `${sealed}A`.slice(0, 141), "", "not sealed"]) {
      expect(isSealed(bad)).toBe(false);
      expect(readSealed(bad)).toBeNull();
    }
  });

  it("the salt is the two points, the sender's first", () => {
    expect([...sealSalt(Uint8Array.of(1, 2), Uint8Array.of(3))]).toEqual([1, 2, 3]);
  });
});

describe("the inbox on the link", () => {
  const key = base64url(point());
  const sealed = writeSealed({ point: point(), nonce, body }, base64url) ?? "";
  const item = { id: "i1", sealed, since: 5 };
  const hello = { t: "hello", key: "A".repeat(22), tools: [] };

  it("a hello may carry the device's inbox key, and only one of the right shape", () => {
    expect(readAppUp({ ...hello, inboxKey: key })).toEqual({ ...hello, inboxKey: key });
    expect(readAppUp(hello)).toEqual(hello);
    for (const bad of [key.slice(1), base64url(point(2)), 5, null, ""]) expect(readAppUp({ ...hello, inboxKey: bad })).toBeNull();
  });

  it("took and dropped name one item", () => {
    expect(readAppUp({ t: "took", id: "i1" })).toEqual({ t: "took", id: "i1" });
    expect(readAppUp({ t: "dropped", id: "i1" })).toEqual({ t: "dropped", id: "i1" });
    expect(readAppUp({ t: "took" })).toBeNull();
    expect(readAppUp({ t: "took", id: "" })).toBeNull();
    expect(readAppUp({ t: "dropped", id: "i1", why: "x" })).toBeNull();
    expect(readRelayDown({ t: "took", id: "i1" })).toBeNull();
  });

  it("an inbox frame holds one to five different items, each sealed", () => {
    expect(readRelayDown({ t: "inbox", items: [item] })).toEqual({ t: "inbox", items: [item] });
    const five = Array.from({ length: INBOX_MAX }, (_unused, index) => ({ ...item, id: `i${String(index)}` }));
    expect(readRelayDown({ t: "inbox", items: five })).not.toBeNull();
    for (const items of [[], [item, item], [...five, { ...item, id: "more" }], [{ ...item, sealed: "plain text" }], [{ ...item, since: -1 }], [{ ...item, name: "Quiz" }], [{ id: "i1", since: 5 }]]) {
      expect(readRelayDown({ t: "inbox", items })).toBeNull();
    }
    expect(readAppUp({ t: "inbox", items: [item] })).toBeNull();
  });

  it("an item may name the sign-in that made it and where that one is signed in from — and nothing else", () => {
    const from = { ...item, link: "sign-in-number-one", host: "claude.ai" };
    expect(readRelayDown({ t: "inbox", items: [from] })).toEqual({ t: "inbox", items: [from] });
    expect(readRelayDown({ t: "inbox", items: [{ ...item, link: "sign-in-number-one" }] })).not.toBeNull();
    for (const wrong of [{ ...item, link: "" }, { ...item, link: 5 }, { ...item, host: "" }, { ...item, host: "<b>claude.ai</b>" }, { ...from, name: "Claude" }]) {
      expect(readRelayDown({ t: "inbox", items: [wrong] })).toBeNull();
    }
  });

  it("the largest sealed quiz fits one inbox frame, and one byte more does not", () => {
    const largest = writeSealed({ point: point(), nonce, body: new Uint8Array(CALL_INPUT_MAX_BYTES + SEAL_TAG_BYTES) }, base64url) ?? "";
    expect(largest.length).toBe(INBOX_SEALED_MAX);
    const frame = wrapFrame({ t: "inbox", items: [{ id: "c".repeat(36), sealed: largest, since: 1_800_000_000_000 }] });
    expect(utf8Length(frame)).toBeLessThanOrEqual(INBOX_FRAME_MAX_BYTES);
    expect(readFrame(frame, "relayDown", RELAY_FRAME_MAX_BYTES)).not.toBeNull();
    const over = writeSealed({ point: point(), nonce, body: new Uint8Array(CALL_INPUT_MAX_BYTES + SEAL_TAG_BYTES + 3) }, base64url) ?? "";
    expect(readRelayDown({ t: "inbox", items: [{ id: "i1", sealed: over, since: 1 }] })).toBeNull();
  });

  it("a quiz waits seven days", () => {
    expect(INBOX_KEEP_MS).toBe(7 * 24 * 60 * 60 * 1000);
  });
});
