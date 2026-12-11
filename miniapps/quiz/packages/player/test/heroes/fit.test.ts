// @vitest-environment jsdom
// The fit shared by the screens with heroes (heroes/scenes/fit.ts): a box is too full only past a hair of slack, a
// missing box never is; the fit steps `--qh-fit` down from 1 while something is cut, stops at its smallest size, and
// leaves a view without height (not laid out yet) alone; texts that must stay readable stop it early.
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
    fitDown(root, () => cuts-- > 0, { min: 0.5, step: 0.1 });
    expect(root.style.getPropertyValue("--qh-fit")).toBe("0.80");
  });

  it("stops at the smallest size when nothing fits", () => {
    const root = box(0, 500);
    fitDown(root, () => true, { min: 0.5, step: 0.1 });
    expect(root.style.getPropertyValue("--qh-fit")).toBe("0.50");
  });

  // D-08 (audit 2026-12-11): the board's list was drawn at 0.6 of its size on a phone, names under 9 real px. A text that
  // must stay readable stops the fit at the size where it reaches the stage's least size (`--qp-least`).
  it("stops before a readable text drops below the stage's least size", () => {
    const root = box(0, 500);
    const name = document.createElement("span");
    name.className = "qp-board-name";
    name.style.setProperty("font-size", "40px");
    name.style.setProperty("--qp-least", "30px");
    root.append(name);
    document.body.replaceChildren(root);
    fitDown(root, () => true, { min: 0.5, step: 0.05, readable: ".qp-board-name" });
    expect(root.style.getPropertyValue("--qh-fit")).toBe("0.75");
  });

  it("a readable text already at the least size keeps the view at its full size", () => {
    const root = box(0, 500);
    const name = document.createElement("span");
    name.className = "qp-board-name";
    name.style.setProperty("font-size", "20px");
    name.style.setProperty("--qp-least", "30px");
    root.append(name);
    document.body.replaceChildren(root);
    fitDown(root, () => true, { min: 0.5, step: 0.05, readable: ".qp-board-name" });
    expect(root.style.getPropertyValue("--qh-fit")).toBe("1");
  });

  it("leaves a view without height alone", () => {
    const root = box(0, 0);
    fitDown(root, () => true, { min: 0.5, step: 0.1 });
    expect(root.style.getPropertyValue("--qh-fit")).toBe("");
  });
});
