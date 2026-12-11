import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { isLineBreak, oneLine } from "../src/sheet/answer-field.ts";

// The answer box takes no line breaks (audit 2026-12-11 F-15: it wraps now instead of being one line).
describe("oneLine", () => {
  it("turns a pasted line break, with the spaces around it, into one space", () => {
    expect(oneLine("Paris\nLondon")).toBe("Paris London");
    expect(oneLine("Paris  \r\n\r\n  London\nRome")).toBe("Paris London Rome");
    expect(oneLine("Leonardo da Vinci")).toBe("Leonardo da Vinci");
  });

  it("never leaves a line break, keeps every other character and is idempotent (property)", () => {
    fc.assert(
      fc.property(fc.string({ unit: fc.constantFrom("a", "b", " ", "\n", "\r", "\t", "é"), maxLength: 60 }), (text) => {
        const line = oneLine(text);
        const letters = (value: string): string => value.replace(/\s/g, "");
        return !/[\r\n]/.test(line) && letters(line) === letters(text) && oneLine(line) === line;
      }),
    );
  });
});

describe("isLineBreak", () => {
  it("knows the inputs that would put a line break into the box", () => {
    expect(isLineBreak({ inputType: "insertLineBreak" })).toBe(true);
    expect(isLineBreak({ inputType: "insertParagraph" })).toBe(true);
    expect(isLineBreak({ inputType: "insertText" })).toBe(false);
  });
});
