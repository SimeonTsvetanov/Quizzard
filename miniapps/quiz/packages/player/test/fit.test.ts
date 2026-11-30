// @vitest-environment jsdom
// partsOverlap (render/fit.ts), the overlap check the slide fit and the board with heroes share: parts are compared as
// boxes (a hair of 2 px is not an overlap, parts without a size are left out); a browser that measures zoomed parts
// otherwise than its unzoomed neighbours is never asked (the answer is "no overlap"). jsdom has no layout: each part's
// box is given in `data-box`, the zoom probe measures as the browser under test would.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** How the zoom probe measures: half its twin at `zoom: 0.5` (a standard browser) or the same (an older WebKit). */
let isZoomStandard = true;

beforeEach(() => {
  vi.resetModules();
  isZoomStandard = true;
  Element.prototype.getBoundingClientRect = function (this: Element) {
    const given = this.getAttribute("data-box");
    if (given !== null) {
      const [x = 0, y = 0, width = 0, height = 0] = given.split(",").map(Number);
      return DOMRect.fromRect({ x, y, width, height });
    }
    const isHalf = this instanceof HTMLElement && this.style.getPropertyValue("zoom") === "0.5" && isZoomStandard;
    return DOMRect.fromRect({ x: 0, y: 0, width: isHalf ? 50 : 100, height: 10 });
  };
});

afterEach(() => { document.body.replaceChildren(); });

/** A part with a box: x, y, width, height. */
function part(boxText: string): HTMLElement {
  const element = document.createElement("div");
  element.setAttribute("data-box", boxText);
  document.body.append(element);
  return element;
}

describe("partsOverlap", () => {
  it("finds two parts over each other, and none in parts side by side or touching by a hair", async () => {
    const { partsOverlap } = await import("../src/render/fit.ts");
    const container = document.body;
    expect(partsOverlap(container, [part("0,0,100,50"), part("0,49,100,50")])).toBe(false);
    expect(partsOverlap(container, [part("0,0,100,50"), part("101,0,100,50"), part("0,50,100,50")])).toBe(false);
    expect(partsOverlap(container, [part("0,0,100,50"), part("0,40,100,50")])).toBe(true);
    expect(partsOverlap(container, [part("0,0,100,50"), part("200,0,10,10"), part("90,10,40,10")])).toBe(true);
  });

  it("leaves parts without a size out", async () => {
    const { partsOverlap } = await import("../src/render/fit.ts");
    expect(partsOverlap(document.body, [part("0,0,100,50"), part("10,10,0,0")])).toBe(false);
  });

  it("answers no overlap where zoomed parts are measured otherwise (and leaves no probe behind)", async () => {
    isZoomStandard = false;
    const { partsOverlap } = await import("../src/render/fit.ts");
    const parts = [part("0,0,100,50"), part("0,40,100,50")];
    expect(partsOverlap(document.body, parts)).toBe(false);
    expect(document.body.children).toHaveLength(2);
  });
});
