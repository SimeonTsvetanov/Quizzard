import { describe, expect, it } from "vitest";
import { WORDS_MAX_LINES, wordsFit } from "../src/ui/bar-words.ts";

// D-01 / E-01 (audit 2026-12-11): the stage's main button read "N…" at 320 px. Words that do not fit are not drawn: the
// button shows its mark alone (ui/bar-words.ts).
describe("wordsFit", () => {
  const line = 17.25;

  it("one line that fits its box: the words show", () => {
    expect(wordsFit({ clientWidth: 120, scrollWidth: 120, scrollHeight: line }, line)).toBe(true);
  });

  it("a word wider than the box (\"Next\" 34 px in 29 px at 320 px): the mark alone", () => {
    expect(wordsFit({ clientWidth: 29, scrollWidth: 34, scrollHeight: line }, line)).toBe(false);
  });

  it("half a pixel over is rounding, not a cut", () => {
    expect(wordsFit({ clientWidth: 29, scrollWidth: 29.5, scrollHeight: line }, line)).toBe(true);
  });

  it(`two lines fit ("Покажи отговора" on a phone), more than ${String(WORDS_MAX_LINES)} do not ("Play the clip" in three)`, () => {
    expect(wordsFit({ clientWidth: 80, scrollWidth: 80, scrollHeight: line * 2 }, line)).toBe(true);
    expect(wordsFit({ clientWidth: 60, scrollWidth: 60, scrollHeight: line * 3 }, line)).toBe(false);
  });

  it("a box not laid out yet, or a line height the page does not give in px, decides nothing against the words", () => {
    expect(wordsFit({ clientWidth: 0, scrollWidth: 40, scrollHeight: 0 }, line)).toBe(true);
    expect(wordsFit({ clientWidth: 40, scrollWidth: 40, scrollHeight: 90 }, Number.NaN)).toBe(true);
  });
});
