import { describe, expect, it } from "vitest";
import { scrollCue } from "../src/views/more-cue.ts";

// D-03, D-06 (audit 2026-12-11): a list taller than its place scrolls and says so — while rows wait below its end, the
// last row in view fades out (views/more-cue.ts).
describe("scrollCue", () => {
  it("a list that fits does not scroll and has nothing below", () => {
    expect(scrollCue({ scrollTop: 0, clientHeight: 600, scrollHeight: 600 })).toEqual({ scrolls: false, more: false });
  });

  it("two pixels over is rounding, not a row", () => {
    expect(scrollCue({ scrollTop: 0, clientHeight: 600, scrollHeight: 602 })).toEqual({ scrolls: false, more: false });
  });

  it("a list taller than its place scrolls; rows wait below until its end is in view", () => {
    expect(scrollCue({ scrollTop: 0, clientHeight: 607, scrollHeight: 823 })).toEqual({ scrolls: true, more: true });
    expect(scrollCue({ scrollTop: 100, clientHeight: 607, scrollHeight: 823 })).toEqual({ scrolls: true, more: true });
    expect(scrollCue({ scrollTop: 216, clientHeight: 607, scrollHeight: 823 })).toEqual({ scrolls: true, more: false });
  });

  it("a list not laid out yet decides nothing", () => {
    expect(scrollCue({ scrollTop: 0, clientHeight: 0, scrollHeight: 400 })).toEqual({ scrolls: false, more: false });
  });
});
