// Unit tests of where a touch may start for the menu swipe (swipe-start.ts): the facts of one element → whether its
// sideways moves are its own. The DOM walk and the tools themselves are covered by tests/e2e/menu-swipe.spec.ts.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { ownsSidewaysMove, startOwnsSidewaysMove, type StartElement } from "./swipe-start.ts";

/** A plain block: nothing about it owns a sideways move. */
const PLAIN: StartElement = {
  tag: "div", inputType: null, role: null, isEditable: false, hasFocus: false, isWritable: false, isDraggable: false, hasOptOut: false,
  touchAction: "auto", overflowX: "visible", isWiderThanBox: false,
};

/** A one-line text field that takes typing, not focused. */
const TEXT_INPUT: StartElement = { ...PLAIN, tag: "input", inputType: "text", isWritable: true, overflowX: "clip" };

const element = (change: Partial<StartElement>): StartElement => ({ ...PLAIN, ...change });

describe("ownsSidewaysMove", () => {
  it("a plain element, a button, a link or a picture leave the move to the swipe", () => {
    for (const tag of ["div", "button", "a", "img", "p", "main", "body", "html", "svg"]) expect(ownsSidewaysMove(element({ tag }))).toBe(false);
    expect(ownsSidewaysMove(element({ touchAction: "manipulation" }))).toBe(false);
  });

  it("a text field owns it only while it is being edited: focused and writable (the caret, a selection)", () => {
    for (const field of [TEXT_INPUT, element({ tag: "textarea", isWritable: true, overflowX: "auto" })]) {
      expect(ownsSidewaysMove(field)).toBe(false); // not focused: a flick over it does nothing of its own
      expect(ownsSidewaysMove({ ...field, hasFocus: true })).toBe(true);
      expect(ownsSidewaysMove({ ...field, hasFocus: true, isWritable: false })).toBe(false); // read-only or disabled
    }
    for (const inputType of ["search", "email", "url", "tel", "password", "number"]) {
      expect(ownsSidewaysMove({ ...TEXT_INPUT, inputType, hasFocus: true })).toBe(true);
    }
  });

  it("a one-line field whose text is longer than its box owns it even unfocused (Chromium pans it; overflow-x is clip)", () => {
    expect(ownsSidewaysMove({ ...TEXT_INPUT, isWiderThanBox: true })).toBe(true);
    expect(ownsSidewaysMove({ ...TEXT_INPUT, isWiderThanBox: true, isWritable: false })).toBe(true);
    // A textarea wraps: only a real sideways scroller (overflow-x auto) counts, by the scroller rule.
    expect(ownsSidewaysMove(element({ tag: "textarea", overflowX: "clip", isWiderThanBox: true }))).toBe(false);
  });

  it("a range and a slider own it always; select, checkbox, colour and button inputs never", () => {
    expect(ownsSidewaysMove(element({ tag: "input", inputType: "range" }))).toBe(true);
    expect(ownsSidewaysMove(element({ role: "slider" }))).toBe(true);
    for (const inputType of ["checkbox", "radio", "color", "button", "submit", "file", "date"]) {
      expect(ownsSidewaysMove(element({ tag: "input", inputType, hasFocus: true, isWritable: true }))).toBe(false);
    }
    expect(ownsSidewaysMove(element({ tag: "select", hasFocus: true }))).toBe(false);
    expect(ownsSidewaysMove(element({ role: "button" }))).toBe(false);
  });

  it("editable content owns it only while it holds the focus", () => {
    expect(ownsSidewaysMove(element({ isEditable: true }))).toBe(false);
    expect(ownsSidewaysMove(element({ isEditable: true, hasFocus: true }))).toBe(true);
    expect(ownsSidewaysMove(element({ hasFocus: true }))).toBe(false); // an ancestor of the focus is no field
  });

  it("any touch-action but auto and manipulation owns it", () => {
    for (const touchAction of ["none", "pan-y", "pan-x", "pan-x pan-y", "pinch-zoom", "pan-y pinch-zoom"]) {
      expect(ownsSidewaysMove(element({ touchAction }))).toBe(true);
    }
  });

  it("draggable=true and the mini-apps' opt-out own it", () => {
    expect(ownsSidewaysMove(element({ isDraggable: true }))).toBe(true);
    expect(ownsSidewaysMove(element({ hasOptOut: true }))).toBe(true);
  });

  it("a sideways scroller owns it only while its content is wider than its box", () => {
    expect(ownsSidewaysMove(element({ overflowX: "auto", isWiderThanBox: true }))).toBe(true);
    expect(ownsSidewaysMove(element({ overflowX: "scroll", isWiderThanBox: true }))).toBe(true);
    expect(ownsSidewaysMove(element({ overflowX: "auto", isWiderThanBox: false }))).toBe(false);
    // Clipped or visible overflow does not scroll: the finger cannot move it.
    expect(ownsSidewaysMove(element({ overflowX: "hidden", isWiderThanBox: true }))).toBe(false);
    expect(ownsSidewaysMove(element({ overflowX: "clip", isWiderThanBox: true }))).toBe(false);
    expect(ownsSidewaysMove(element({ overflowX: "visible", isWiderThanBox: true }))).toBe(false);
  });
});

describe("startOwnsSidewaysMove", () => {
  it("any element on the way up decides: a label inside a move handle, a cell inside a scroller", () => {
    expect(startOwnsSidewaysMove([element({ tag: "span" }), element({ tag: "button", touchAction: "none" }), PLAIN])).toBe(true);
    expect(startOwnsSidewaysMove([element({ tag: "button" }), element({ overflowX: "auto", isWiderThanBox: true }), PLAIN])).toBe(true);
    expect(startOwnsSidewaysMove([element({ tag: "span" }), element({ tag: "section", hasOptOut: true })])).toBe(true);
  });

  it("a chain of plain elements, or none, leaves the move to the swipe", () => {
    expect(startOwnsSidewaysMove([element({ tag: "span" }), element({ tag: "button" }), element({ tag: "body" }), element({ tag: "html" })])).toBe(false);
    expect(startOwnsSidewaysMove([])).toBe(false);
  });

  it("stops at the first element that owns the move (the DOM walk reads no more styles than it needs)", () => {
    const read: string[] = [];
    function* chain(): Generator<StartElement> {
      for (const one of [element({ tag: "span" }), element({ tag: "textarea", hasFocus: true, isWritable: true }), element({ tag: "main" })]) {
        read.push(one.tag);
        yield one;
      }
    }
    expect(startOwnsSidewaysMove(chain())).toBe(true);
    expect(read).toEqual(["span", "textarea"]);
  });

  const anyElement = fc.record({
    tag: fc.constantFrom("div", "span", "button", "input", "textarea", "select", "a", "img"),
    inputType: fc.constantFrom(null, "text", "search", "number", "range", "checkbox", "color"),
    role: fc.constantFrom(null, "slider", "button", "dialog"),
    isEditable: fc.boolean(), hasFocus: fc.boolean(), isWritable: fc.boolean(), isDraggable: fc.boolean(), hasOptOut: fc.boolean(),
    touchAction: fc.constantFrom("auto", "manipulation", "none", "pan-y", "pan-x", "", "pinch-zoom"),
    overflowX: fc.constantFrom("visible", "hidden", "clip", "auto", "scroll"),
    isWiderThanBox: fc.boolean(),
  });

  it("the focus only ever adds a reason: what owns the move unfocused owns it focused too", () => {
    fc.assert(fc.property(anyElement, (one) => {
      if (ownsSidewaysMove({ ...one, hasFocus: false })) expect(ownsSidewaysMove({ ...one, hasFocus: true })).toBe(true);
    }));
  });

  it("a field with nothing else of its own owns the move exactly while it is being edited", () => {
    const field = fc.record({
      tag: fc.constantFrom("input", "textarea"), inputType: fc.constantFrom("text", "search", "email", "number"),
      hasFocus: fc.boolean(), isWritable: fc.boolean(), overflowX: fc.constantFrom("visible", "clip", "auto"),
    });
    fc.assert(fc.property(field, (facts) => {
      const one: StartElement = { ...PLAIN, ...facts, inputType: facts.tag === "input" ? facts.inputType : null };
      expect(ownsSidewaysMove(one)).toBe(facts.hasFocus && facts.isWritable);
    }));
  });

  it("never throws, and a chain owns the move exactly when one of its elements does, wherever it stands", () => {
    fc.assert(fc.property(fc.array(anyElement, { maxLength: 12 }), (chain) => {
      expect(startOwnsSidewaysMove(chain)).toBe(chain.some(ownsSidewaysMove));
      expect(startOwnsSidewaysMove([...chain].reverse())).toBe(chain.some(ownsSidewaysMove));
    }));
  });
});
