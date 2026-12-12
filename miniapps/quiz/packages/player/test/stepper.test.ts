// @vitest-environment jsdom
// The score entry's field (C-06 / D-11 of the 2026-12-11 audit): what it reads, what it keeps, and that it never changes
// a typed value without saying so next to the field.
import fc from "fast-check";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fieldNoteVoice } from "../src/ui/field-note.ts";
import { keptPoints, readPoints, stepper, type StepperOptions } from "../src/views/stepper.ts";

describe("readPoints", () => {
  it("reads digits with one decimal mark, a dot or a comma; an empty field is no value", () => {
    expect(readPoints("2")).toBe(2);
    expect(readPoints(" 2.5 ")).toBe(2.5);
    expect(readPoints("2,5")).toBe(2.5);
    expect(readPoints(".5")).toBe(0.5);
    expect(readPoints("3.")).toBe(3); // while typing "3.5"
    expect(readPoints("")).toBeUndefined();
    expect(readPoints("   ")).toBeUndefined();
  });

  it("refuses what is not a number of points: a sign, an exponent, hexadecimal, other digits, words", () => {
    for (const text of ["-3", "+3", "1e3", "0x10", "Infinity", "abc", "٣", "1.2.3", "1,2,3", "2 5", ".", ","]) expect(readPoints(text), text).toBeNull();
  });

  it("never throws, and reads back every number it would show", () => {
    fc.assert(fc.property(fc.string(), (text) => {
      const value = readPoints(text);
      return value === undefined || value === null || (Number.isFinite(value) && value >= 0);
    }));
    fc.assert(fc.property(fc.integer({ min: 0, max: 1998 }), (halves) => readPoints(String(halves / 2)) === halves / 2));
  });
});

describe("keptPoints", () => {
  it("keeps halves (whole numbers for digits) from 0 to the most", () => {
    expect(keptPoints(2.3, 999)).toBe(2.5);
    expect(keptPoints(2.2, 999)).toBe(2);
    expect(keptPoints(7, 5)).toBe(5);
    expect(keptPoints(999999999999, 999)).toBe(999);
    expect(keptPoints(2.5, 5, true)).toBe(3);
  });

  it("is always a half step in range, and keeps a value that already is one", () => {
    fc.assert(fc.property(fc.double({ min: 0, max: 1e6, noNaN: true }), fc.integer({ min: 0, max: 999 }), (value, max) => {
      const kept = keptPoints(value, max);
      return kept >= 0 && kept <= max && Number.isInteger(kept * 2) && keptPoints(kept, max) === kept;
    }));
  });
});

describe("the stepper", () => {
  afterEach(() => { document.body.replaceChildren(); });

  /** A stepper in a player, its field, what it sent and the note beside it. */
  function draw(change: Partial<StepperOptions> = {}): { field: HTMLInputElement; sent: number[]; note: () => string } {
    const sent: number[] = [];
    const player = document.createElement("div");
    player.className = "qp-player";
    const made = stepper({
      label: "Points of Team 1", less: "Less", more: "More", value: 3, max: 999, focusKey: "score:t1", onChange: (value) => { sent.push(value); },
      words: { counted: (value) => `Counted as ${String(value)}`, bad: "Type a number from 0 to 999", over: { from: 5, text: "More than the round's 5 points" } },
      ...change,
    });
    player.append(made.element);
    document.body.append(player);
    const field = made.element.querySelector("input");
    if (!field) throw new Error("no field");
    const note = (): string => (player.querySelector<HTMLElement>(".qp-field-note:not([hidden])")?.textContent ?? "");
    return { field, sent, note };
  }

  function type(field: HTMLInputElement, text: string): void {
    field.focus();
    field.value = text;
    field.dispatchEvent(new Event("input"));
  }

  it("says what it counted a typed value as, next to the field", () => {
    const { field, sent, note } = draw();
    type(field, "2.3");
    expect(sent).toEqual([2.5]);
    expect(note()).toBe("Counted as 2.5");
    expect(field.getAttribute("aria-describedby")).toBe("qp-field-note");
    type(field, "999999999999");
    expect(sent.at(-1)).toBe(999);
    expect(note()).toBe("Counted as 999");
  });

  it("caps at a special round's most and says so; a standard round's total may be passed, with a line that it is", () => {
    const capped = draw({ max: 8, words: { counted: (value) => `Counted as ${String(value)}`, bad: "Type a number from 0 to 8" } });
    type(capped.field, "9");
    expect(capped.sent).toEqual([8]);
    expect(capped.note()).toBe("Counted as 8");
    document.body.replaceChildren();
    const free = draw();
    type(free.field, "7");
    expect(free.sent).toEqual([7]);
    expect(free.note()).toBe("More than the round's 5 points");
    type(free.field, "4");
    expect(free.note()).toBe("");
  });

  it("refuses what is not a number visibly and keeps its value; an empty field left is 0", () => {
    const { field, sent, note } = draw();
    for (const text of ["0x10", "1e3", "-3", "abc"]) {
      type(field, text);
      expect(note(), text).toBe("Type a number from 0 to 999");
      expect(field.getAttribute("aria-invalid")).toBe("true");
    }
    expect(sent).toEqual([]);
    field.dispatchEvent(new Event("blur"));
    expect(field.value).toBe("3");
    type(field, "");
    expect(sent).toEqual([]);
    field.dispatchEvent(new Event("blur"));
    expect(sent).toEqual([0]);
    expect(field.value).toBe("0");
  });

  it("a decimal mark alone is the start of “.5”: no error, no change, and the value comes back if the field is left so", () => {
    const { field, sent, note } = draw();
    for (const text of [".", ","]) {
      type(field, text);
      expect(note(), text).toBe("");
      expect(field.hasAttribute("aria-invalid"), text).toBe(false);
    }
    type(field, ".5");
    expect(sent).toEqual([0.5]);
    type(field, ",");
    field.dispatchEvent(new Event("blur"));
    expect(field.value).toBe("0.5");
    expect(sent).toEqual([0.5]);
  });

  it("says each note in the player's one live region, there and empty from the start, one task later", () => {
    vi.useFakeTimers();
    try {
      const { field } = draw();
      const voice = fieldNoteVoice();
      field.closest(".qp-player")?.append(voice);
      expect(voice.textContent).toBe("");
      type(field, "2.3");
      expect(voice.textContent).toBe(""); // not in the same task as the field's change
      vi.advanceTimersByTime(0);
      expect(voice.textContent).toBe("Counted as 2.5");
      expect(field.closest(".qp-player")?.querySelector(".qp-field-note")?.getAttribute("aria-hidden")).toBe("true");
      type(field, "2");
      vi.advanceTimersByTime(0);
      expect(voice.textContent).toBe("");
    } finally {
      vi.useRealTimers();
    }
  });

  it("asks a phone's keyboard for Next; Enter goes on to the next team's field, and leaves the last one", () => {
    const list = document.createElement("ol");
    const fields = [draw(), draw()].map(({ field }) => {
      list.append(field.closest(".qp-stepper") ?? field);
      return field;
    });
    document.body.append(list);
    const [first, second] = fields;
    if (!first || !second) throw new Error("no fields");
    expect(first.getAttribute("enterkeyhint")).toBe("next");
    first.focus();
    first.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    expect(document.activeElement).toBe(second);
    second.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    expect(document.activeElement).not.toBe(second);
  });
});
