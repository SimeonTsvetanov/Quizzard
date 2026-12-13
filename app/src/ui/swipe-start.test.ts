// Unit tests of where a touch may start for the menu swipe (swipe-start.ts): the facts of one element → whether its
// sideways moves are its own. The DOM walk and the tools themselves are covered by tests/e2e/menu-swipe.spec.ts.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { ownsSidewaysMove, startOwnsSidewaysMove, type StartElement } from "./swipe-start.ts";

/** A plain block: nothing about it owns a sideways move. */
const PLAIN: StartElement = {
  tag: "div", role: null, isEditable: false, isDraggable: false, hasOptOut: false, touchAction: "auto", overflowX: "visible", isWiderThanBox: false,
};

const element = (change: Partial<StartElement>): StartElement => ({ ...PLAIN, ...change });

describe("ownsSidewaysMove", () => {
  it("a plain element, a button, a link or a picture leave the move to the swipe", () => {
    for (const tag of ["div", "button", "a", "img", "p", "main", "body", "html", "svg"]) expect(ownsSidewaysMove(element({ tag }))).toBe(false);
    expect(ownsSidewaysMove(element({ touchAction: "manipulation" }))).toBe(false);
  });

  it("text fields, select and range inputs own it (caret, selection, thumb)", () => {
    for (const tag of ["input", "textarea", "select"]) expect(ownsSidewaysMove(element({ tag }))).toBe(true);
  });

  it("a slider by role and editable content own it", () => {
    expect(ownsSidewaysMove(element({ role: "slider" }))).toBe(true);
    expect(ownsSidewaysMove(element({ isEditable: true }))).toBe(true);
    expect(ownsSidewaysMove(element({ role: "button" }))).toBe(false);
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
      for (const one of [element({ tag: "span" }), element({ tag: "textarea" }), element({ tag: "main" })]) {
        read.push(one.tag);
        yield one;
      }
    }
    expect(startOwnsSidewaysMove(chain())).toBe(true);
    expect(read).toEqual(["span", "textarea"]);
  });

  const anyElement = fc.record({
    tag: fc.constantFrom("div", "span", "button", "input", "textarea", "select", "a", "img"),
    role: fc.constantFrom(null, "slider", "button", "dialog"),
    isEditable: fc.boolean(), isDraggable: fc.boolean(), hasOptOut: fc.boolean(),
    touchAction: fc.constantFrom("auto", "manipulation", "none", "pan-y", "pan-x", "", "pinch-zoom"),
    overflowX: fc.constantFrom("visible", "hidden", "clip", "auto", "scroll"),
    isWiderThanBox: fc.boolean(),
  });

  it("never throws, and a chain owns the move exactly when one of its elements does, wherever it stands", () => {
    fc.assert(fc.property(fc.array(anyElement, { maxLength: 12 }), (chain) => {
      expect(startOwnsSidewaysMove(chain)).toBe(chain.some(ownsSidewaysMove));
      expect(startOwnsSidewaysMove([...chain].reverse())).toBe(chain.some(ownsSidewaysMove));
    }));
  });
});
