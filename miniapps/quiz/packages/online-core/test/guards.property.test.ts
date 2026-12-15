// Properties of the frame readers (ARCHITECTURE §4): every valid message of each union reads back as itself (also
// through a frame), unknown keys are dropped, any field replaced by a wrong value drops the message, a message of
// another union is dropped, and nothing — arbitrary JSON, any value, any text — makes a reader throw.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type Direction, type Message, ONLINE_MARK, PROTOCOL, readFrame, readHostDown, readHostUp, readPhoneDown, readPhoneUp, wrapFrame } from "../src/index.ts";
import { anyHostDown, anyHostUp, anyPhoneDown, anyPhoneUp } from "./arbitraries.ts";

const READERS: Readonly<Record<Direction, (raw: unknown) => Message | null>> = {
  hostUp: readHostUp,
  hostDown: readHostDown,
  phoneUp: readPhoneUp,
  phoneDown: readPhoneDown,
};
const VALID: Readonly<Record<Direction, fc.Arbitrary<Message>>> = {
  hostUp: anyHostUp,
  hostDown: anyHostDown,
  phoneUp: anyPhoneUp,
  phoneDown: anyPhoneDown,
};
const DIRECTIONS = Object.keys(READERS) as Direction[];
const DOWN: ReadonlySet<Direction> = new Set(["hostDown", "phoneDown"]);
/** HostDown's `bye` reasons, all of which PhoneDown has too. */
const HOST_BYE: readonly string[] = ["expired", "replaced", "version"];
/** No field of the protocol accepts it: not a text, number, flag, null, plain object, nor a list of valid items. */
const WRONG = [[]];

describe.each(DIRECTIONS)("%s", (direction) => {
  const read = READERS[direction];
  const valid = VALID[direction];

  it("every valid message reads back as itself, from the value, from JSON and through a frame", () => {
    // Property: a message within every limit survives each way in unchanged.
    fc.assert(
      fc.property(valid, (message) => {
        expect(read(message)).toEqual(message);
        expect(read(JSON.parse(JSON.stringify(message)))).toEqual(message);
        expect(readFrame(wrapFrame(message), direction, Number.POSITIVE_INFINITY)).toEqual({ v: PROTOCOL, message });
        expect(readFrame(wrapFrame(message, PROTOCOL - 1), direction, Number.POSITIVE_INFINITY)).toEqual({ v: PROTOCOL - 1, message });
      }),
    );
  });

  it("drops unknown keys and returns a fresh object", () => {
    // Property: extra keys never come out, and the result is never the object that came in.
    const extra = fc.dictionary(fc.string().map((key) => `x-${key}`), fc.jsonValue(), { minKeys: 1, maxKeys: 4 });
    fc.assert(
      fc.property(valid, extra, (message, keys) => {
        const raw = { ...keys, ...message };
        const got = read(raw);
        expect(got).toEqual(message);
        expect(got).not.toBe(raw);
      }),
    );
  });

  it("drops a message with any one field replaced by a wrong value", () => {
    // Property: every field is checked — none passes a value of the wrong type.
    fc.assert(
      fc.property(valid, fc.nat(), (message, pick) => {
        const keys = Object.keys(message);
        const key = keys[pick % keys.length] ?? "t";
        expect(read({ ...message, [key]: WRONG })).toBeNull();
      }),
    );
  });

  it("drops every message of another union (only a bye the room can send either role reads as both)", () => {
    // Property: the unions are kept apart; the room's `bye` for a reason both roles share is the one overlap, by design.
    for (const other of DIRECTIONS.filter((each) => each !== direction)) {
      fc.assert(
        fc.property(VALID[other], (message) => {
          const shared = message.t === "bye" && DOWN.has(direction) && DOWN.has(other) && HOST_BYE.includes(message.why);
          if (shared) expect(read(message)).toEqual(message);
          else expect(read(message)).toBeNull();
        }),
      );
    }
  });

  it("never throws on any JSON value or any value at all", () => {
    // Property: a reader returns a message or null, whatever it is given.
    fc.assert(
      fc.property(fc.oneof(fc.jsonValue(), fc.anything()), (raw) => {
        const got = read(raw);
        expect(got === null || typeof got === "object").toBe(true);
      }),
    );
  });

  it("never throws on any text, and reads none that is not one of its frames", () => {
    // Property: random text and random JSON in our envelope are dropped, never thrown on.
    const envelope = fc.dictionary(fc.string(), fc.jsonValue()).map((body) => JSON.stringify({ ...body, mark: ONLINE_MARK, v: PROTOCOL }));
    fc.assert(
      fc.property(fc.oneof(fc.string({ unit: "binary" }), fc.json(), envelope), fc.nat({ max: 20_000 }), (text, maxBytes) => {
        const frame = readFrame(text, direction, maxBytes);
        if (frame !== null) expect(read(frame.message)).toEqual(frame.message);
      }),
    );
  });
});
