// @vitest-environment jsdom
// The fit shared by the screens with heroes (heroes/scenes/fit.ts): a box is too full only past a hair of slack, a
// missing box never is; the fit steps `--qh-fit` down from 1 while something is cut, stops at its smallest size, and
// leaves a view without height (not laid out yet) alone.
import { describe, expect, it } from "vitest";
import { SLACK, fitDown, overflows } from "../../src/heroes/scenes/fit.ts";

/** An element whose content and box heights are given. */
function box(content: number, height: number): HTMLElement {
  const element = document.createElement("div");
  Object.defineProperty(element, "scrollHeight", { value: content });
  Object.defineProperty(element, "clientHeight", { value: height });
  return element;
}

describe("overflows", () => {
  it("is true only when the content is taller than the box by more than the slack", () => {
    expect(overflows(box(100 + SLACK + 1, 100))).toBe(true);
    expect(overflows(box(100 + SLACK, 100))).toBe(false);
    expect(overflows(box(80, 100))).toBe(false);
    expect(overflows(null)).toBe(false);
  });
});

describe("fitDown", () => {
  it("steps down while cut and stops at the first size that fits", () => {
    const root = box(0, 500);
    let cuts = 2;
    fitDown(root, () => cuts-- > 0, 0.5, 0.1);
    expect(root.style.getPropertyValue("--qh-fit")).toBe("0.80");
  });

  it("stops at the smallest size when nothing fits", () => {
    const root = box(0, 500);
    fitDown(root, () => true, 0.5, 0.1);
    expect(root.style.getPropertyValue("--qh-fit")).toBe("0.50");
  });

  it("leaves a view without height alone", () => {
    const root = box(0, 0);
    fitDown(root, () => true, 0.5, 0.1);
    expect(root.style.getPropertyValue("--qh-fit")).toBe("");
  });
});
