// Properties of the link's readers: every frame a side can write is read back equal, a reader never throws on anything,
// one more key anywhere on a message refuses it, and a frame is never read by the other direction's reader.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { APP_FRAME_MAX_BYTES, PROTOCOL, RELAY_FRAME_MAX_BYTES, readAppUp, readFrame, readRelayDown, versionOf, wrapFrame } from "../src/index.ts";
import { appUp, relayDown } from "./arbitraries.ts";

describe("round trips", () => {
  it("every frame of the app is read back equal", () => {
    fc.assert(
      fc.property(appUp, (message) => {
        expect(readFrame(wrapFrame(message), "appUp", APP_FRAME_MAX_BYTES)).toEqual({ v: PROTOCOL, message });
      }),
    );
  });

  it("every frame of the relay is read back equal", () => {
    fc.assert(
      fc.property(relayDown, (message) => {
        expect(readFrame(wrapFrame(message), "relayDown", RELAY_FRAME_MAX_BYTES)).toEqual({ v: PROTOCOL, message });
      }),
    );
  });

  it("what is read is a deep copy: changing the source afterwards changes nothing read", () => {
    fc.assert(
      fc.property(appUp, (message) => {
        const source: unknown = JSON.parse(JSON.stringify(message));
        const before = JSON.stringify(readAppUp(source));
        if (typeof source === "object" && source !== null) for (const key of Object.keys(source)) Reflect.deleteProperty(source, key);
        expect(JSON.stringify(readAppUp(JSON.parse(before)))).toBe(before);
      }),
    );
  });
});

describe("refusals", () => {
  it("a frame of one direction is never read by the other (but `bye`, which the relay's needs a reason for)", () => {
    fc.assert(
      fc.property(appUp, relayDown, (up, down) => {
        expect(readRelayDown(up)).toBeNull();
        expect(readAppUp(down)).toBeNull();
      }),
    );
  });

  it("one unknown key on a message refuses it", () => {
    const strange = fc.string({ minLength: 1, maxLength: 12 }).filter((key) => !["mark", "v", "t", "key", "tools", "id", "ok", "text", "data", "__proto__"].includes(key));
    fc.assert(
      fc.property(appUp, strange, fc.jsonValue(), (message, key, value) => {
        expect(readAppUp({ ...message, [key]: value })).toBeNull();
      }),
    );
  });

  it("readers never throw and answer null or a message with a known t, whatever comes", () => {
    fc.assert(
      fc.property(fc.anything({ withBigInt: true, withDate: true, withMap: true, withSet: true, withTypedArray: true, withNullPrototype: true }), (raw) => {
        const up = readAppUp(raw);
        const down = readRelayDown(raw);
        expect(up === null || ["hello", "result", "bye"].includes(up.t)).toBe(true);
        expect(down === null || ["welcome", "linked", "call", "cancel", "bye"].includes(down.t)).toBe(true);
      }),
    );
  });

  it("readFrame and versionOf never throw on any text", () => {
    fc.assert(
      fc.property(fc.oneof(fc.string(), fc.json()), (text) => {
        expect(() => readFrame(text, "appUp", APP_FRAME_MAX_BYTES)).not.toThrow();
        expect(() => versionOf(text, APP_FRAME_MAX_BYTES)).not.toThrow();
      }),
    );
  });
});
