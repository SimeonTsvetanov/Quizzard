// The size rules of ON-02b (limits.ts): the most answers a real question asks for is the most any built-in round kind
// asks for, and one seat's largest result fits a host frame.
import { createRoundKinds } from "@simeonts/quizzard-quiz-core/play";
import { describe, expect, it } from "vitest";
import { ASKS_MAX, HOST_FRAME_MAX_BYTES, PHONE_FRAME_MAX_BYTES, RIGHT_MAX_BYTES, RIGHT_TEXT_MAX, utf8Length, wrapFrame } from "../src/index.ts";

describe("ASKS_MAX", () => {
  it("is the most answers any built-in round kind asks for, over every place its shape has", () => {
    const asked = createRoundKinds()
      .list()
      .flatMap((kind) => Array.from({ length: kind.shape?.count ?? 0 }, (_, index) => kind.answersAt?.(index) ?? 0));
    expect(Math.max(...asked)).toBe(ASKS_MAX);
  });
});

describe("RIGHT_MAX_BYTES", () => {
  it("holds RIGHT_TEXT_MAX characters of 4 bytes, so it cuts only characters heavier than that", () => {
    expect(RIGHT_MAX_BYTES).toBeGreaterThanOrEqual(RIGHT_TEXT_MAX * 4 + 2);
  });

  it("one seat's largest result — the heaviest right answer, an answer as large as a phone frame, a long id — fits a host frame", () => {
    const own = { type: "open" as const, text: "\\".repeat(Math.floor(PHONE_FRAME_MAX_BYTES / 2)) };
    const right = "\u0001".repeat(Math.floor((RIGHT_MAX_BYTES - 2) / 6));
    const seat = Number.MAX_SAFE_INTEGER;
    const frame = wrapFrame({ t: "result", n: Number.MAX_SAFE_INTEGER, to: { [seat]: { q: "q".repeat(128 * 4), right, own, mark: "wait", points: -Number.MAX_VALUE } } });
    expect(utf8Length(frame)).toBeLessThanOrEqual(HOST_FRAME_MAX_BYTES);
  });
});
