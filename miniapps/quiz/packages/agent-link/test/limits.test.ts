// The link's limits against what they must hold: the real catalogue fits a `hello`, its largest answer fits a `result`,
// the numbers repeated from agent-tools stay equal, byte counts match the encoder, and the rate window counts right.
import { NAME_MAX, RESULT_MAX, TOOLS } from "@simeonts/quizzard-quiz-agent-tools";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { APP_FRAME_MAX_BYTES, CALL_INPUT_MAX_BYTES, CALL_TIMEOUT_MS, HELLO_MAX_BYTES, type LinkTool, NO_WINDOW, RELAY_FRAME_MAX_BYTES, RESULT_MAX_BYTES, RESULT_TEXT_MAX, type RateWindow, TOOLS_MAX, TOOL_NAME_MAX, countIn, fitsBytes, readFrame, utf8Length, wrapFrame } from "../src/index.ts";
import { encodedLength } from "./arbitraries.ts";

const KEY = "AAAAAAAAAAAAAAAAAAAAAA";
const offered: readonly LinkTool[] = TOOLS.map((tool) => ({ name: tool.name, title: tool.title, description: tool.description, inputSchema: tool.inputSchema, hints: tool.hints }));

describe("the catalogue fits the link", () => {
  it("the numbers repeated from agent-tools are equal", () => {
    expect(TOOL_NAME_MAX).toBe(NAME_MAX);
    expect(RESULT_TEXT_MAX).toBe(RESULT_MAX);
  });

  it("the whole catalogue is one hello, read back as it was sent, with room to grow", () => {
    const frame = wrapFrame({ t: "hello", key: KEY, tools: offered });
    expect(TOOLS.length).toBeLessThanOrEqual(TOOLS_MAX);
    expect(utf8Length(frame) * 2).toBeLessThan(HELLO_MAX_BYTES);
    expect(readFrame(frame, "appUp", APP_FRAME_MAX_BYTES)?.message).toEqual({ t: "hello", key: KEY, tools: offered });
  });

  it("the largest answer a tool gives fits a result: 20,000 characters of four bytes, or all escaped", () => {
    const wide = wrapFrame({ t: "result", id: "c".repeat(36), ok: true, text: "😀".repeat(RESULT_MAX / 2) });
    const escaped = wrapFrame({ t: "result", id: "c".repeat(36), ok: true, text: "", data: '"'.repeat(RESULT_MAX) });
    for (const frame of [wide, escaped]) {
      expect(utf8Length(frame)).toBeLessThanOrEqual(RESULT_MAX_BYTES);
      expect(readFrame(frame, "appUp", APP_FRAME_MAX_BYTES)).not.toBeNull();
    }
  });

  it("the largest call fits the relay's frame", () => {
    const input = { draft: "x".repeat(CALL_INPUT_MAX_BYTES - 12) };
    expect(utf8Length(JSON.stringify(input))).toBe(CALL_INPUT_MAX_BYTES);
    const frame = wrapFrame({ t: "call", id: "c".repeat(36), name: "a".repeat(TOOL_NAME_MAX), input });
    expect(readFrame(frame, "relayDown", RELAY_FRAME_MAX_BYTES)).not.toBeNull();
  });

  it("a call waits thirty seconds", () => {
    expect(CALL_TIMEOUT_MS).toBe(30_000);
  });
});

describe("utf8Length and fitsBytes", () => {
  it("count as the encoder does, lone surrogates included", () => {
    fc.assert(
      fc.property(fc.string({ unit: "binary" }), (text) => {
        const bytes = encodedLength(text);
        expect(utf8Length(text)).toBe(bytes);
        expect(fitsBytes(text, bytes)).toBe(true);
        if (bytes > 0) expect(fitsBytes(text, bytes - 1)).toBe(false);
      }),
    );
  });

  it("known sizes", () => {
    expect(utf8Length("")).toBe(0);
    expect(utf8Length("a")).toBe(1);
    expect(utf8Length("ю")).toBe(2);
    expect(utf8Length("€")).toBe(3);
    expect(utf8Length("😀")).toBe(4);
    expect(utf8Length("\ud83d")).toBe(3);
  });
});

describe("countIn", () => {
  it("lets `max` through in a window and refuses the next without counting it", () => {
    let window: RateWindow = NO_WINDOW;
    for (let n = 0; n < 3; n += 1) {
      const step = countIn(window, 1_000 + n, 3, 10_000);
      expect(step.ok).toBe(true);
      window = step.window;
    }
    const over = countIn(window, 1_500, 3, 10_000);
    expect(over.ok).toBe(false);
    expect(over.window).toEqual(window);
  });

  it("starts again when the window has passed, and when the clock went back", () => {
    const full: RateWindow = { start: 1_000, n: 3 };
    expect(countIn(full, 10_999, 3, 10_000).ok).toBe(false);
    expect(countIn(full, 11_000, 3, 10_000)).toEqual({ window: { start: 11_000, n: 1 }, ok: true });
    expect(countIn(full, 500, 3, 10_000)).toEqual({ window: { start: 500, n: 1 }, ok: true });
  });

  it("never lets more than `max` through between two moments less than a window apart", () => {
    fc.assert(
      fc.property(fc.array(fc.nat(30_000), { maxLength: 80 }), fc.integer({ min: 1, max: 5 }), (gaps, max) => {
        let window: RateWindow = NO_WINDOW;
        let now = 0;
        const passed: number[] = [];
        for (const gap of gaps.map((value) => value % 4_000)) {
          now += gap;
          const step = countIn(window, now, max, 10_000);
          window = step.window;
          if (step.ok) passed.push(now);
          expect(window.n).toBeLessThanOrEqual(max);
        }
        // A fixed window: at most `max` inside one window, so at most 2 × max in any stretch shorter than a window.
        for (const [index, at] of passed.entries()) expect(passed.slice(index).filter((later) => later - at < 10_000).length).toBeLessThanOrEqual(2 * max);
      }),
    );
  });
});
