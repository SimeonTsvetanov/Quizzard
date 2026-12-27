// @vitest-environment jsdom
// What gives way on a crowded stage (views/give-way.ts): only the parts a view has, one after the other in their order,
// and no more than the texts need. jsdom has no layout: the fit under test says itself when it has room. The real sizes:
// tests/e2e/online-stage-fit.spec.ts.
import { afterEach, describe, expect, it } from "vitest";
import { h } from "../src/render/h.ts";
import { giveWay, shareOf } from "../src/views/give-way.ts";

afterEach(() => { document.body.replaceChildren(); });

/** A view with these parts, in the page. */
function view(...parts: HTMLElement[]): HTMLElement {
  const root = h("section", {}, ...parts);
  document.body.append(root);
  return root;
}

/** Runs the fit until it has been asked `enough` times; returns what had been given at each try. */
function given(root: HTMLElement, enough: number): (string | null)[] {
  const tries: (string | null)[] = [];
  giveWay(root, () => tries.push(root.getAttribute("data-gives")) >= enough);
  return tries;
}

/** The pyramid's screen in a game with phones. */
const pyramid = (): HTMLElement => view(h("div", { class: "qp-pyramid-figure" }), h("div", {}, h("p", { class: "qp-pyramid-rule" })), h("div", { "data-foot": "" }));

describe("giveWay", () => {
  it("lets nothing give when the texts fit", () => {
    expect(given(pyramid(), 1)).toEqual([null]);
  });

  it("gives the drawing, then the row smaller, its count alone, and the rule last", () => {
    expect(given(pyramid(), 9)).toEqual([null, "art-none", "art-none foot-small", "art-none foot-small foot-line", "art-none foot-small foot-line rule-none"]);
  });

  it("starts again from everything at every fit", () => {
    const root = pyramid();
    given(root, 3);
    given(root, 1);
    expect(root.hasAttribute("data-gives")).toBe(false);
  });

  it("passes over the parts a view does not have, a hidden row and a rule that is an instruction", () => {
    expect(given(view(h("div", { class: "quiz-slide-art" }), h("div", { "data-foot": "", hidden: "" })), 9)).toEqual([null, "art-small", "art-small art-none"]);
    expect(given(view(h("p", { class: "qp-pyramid-rule", "data-solo-paper": "" })), 9)).toEqual([null]);
  });

  it("tells the fit when nothing is left to give", () => {
    const lasts: boolean[] = [];
    giveWay(view(h("div", { "data-foot": "" })), (isLast) => { lasts.push(isLast); return false; });
    expect(lasts).toEqual([false, false, true]);
  });
});

describe("shareOf", () => {
  it("returns how small a text may be drawn, and leaves one under the least size as it is", () => {
    const [large, small] = [h("p", {}), h("p", {})];
    large.style.fontSize = "44px";
    small.style.fontSize = "16px";
    view(large, small);
    expect(shareOf(22, large)).toBe(0.5);
    expect(shareOf(22, small)).toBe(1);
  });
});
