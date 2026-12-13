import { describe, expect, it } from "vitest";
import { isLineBreak } from "../src/sheet/answer-field.ts";

// In a line written in place (a desktop), Enter moves to the next answer — also the Enter of an on-screen keyboard that
// sends no key event; in the writing panel it starts a new line (Moni 2026-12-13). The kept text: game.test.ts cleanAnswer.
describe("isLineBreak", () => {
  it("knows the inputs that would put a line break into the box", () => {
    expect(isLineBreak({ inputType: "insertLineBreak" })).toBe(true);
    expect(isLineBreak({ inputType: "insertParagraph" })).toBe(true);
    expect(isLineBreak({ inputType: "insertText" })).toBe(false);
  });
});
