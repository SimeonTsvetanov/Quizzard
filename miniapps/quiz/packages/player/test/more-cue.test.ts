// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { markMore, scrollCue } from "../src/views/more-cue.ts";

// D-03, D-06 (audit 2026-12-11): a list taller than its place scrolls and says so — while rows wait below its end, the
// last row in view fades out (views/more-cue.ts).
describe("scrollCue", () => {
  it("a list that fits does not scroll and has nothing below", () => {
    expect(scrollCue({ scrollTop: 0, clientHeight: 600, scrollHeight: 600 })).toEqual({ scrolls: false, more: false });
  });

  it("two pixels over is rounding, not a row", () => {
    expect(scrollCue({ scrollTop: 0, clientHeight: 600, scrollHeight: 602 })).toEqual({ scrolls: false, more: false });
  });

  it("a list taller than its place scrolls; rows wait below until its end is in view", () => {
    expect(scrollCue({ scrollTop: 0, clientHeight: 607, scrollHeight: 823 })).toEqual({ scrolls: true, more: true });
    expect(scrollCue({ scrollTop: 100, clientHeight: 607, scrollHeight: 823 })).toEqual({ scrolls: true, more: true });
    expect(scrollCue({ scrollTop: 216, clientHeight: 607, scrollHeight: 823 })).toEqual({ scrolls: true, more: false });
  });

  it("a list not laid out yet decides nothing", () => {
    expect(scrollCue({ scrollTop: 0, clientHeight: 0, scrollHeight: 400 })).toEqual({ scrolls: false, more: false });
  });
});

// The audit's check of 3e7410d: the board's rows rise in (a transform reaches past the list's end), the list was
// marked then, and its last row stayed faded although nothing scrolled. It is marked again when the entrance ends.
describe("markMore", () => {
  it("marks a list again when its rows' entrance ends", () => {
    const list = document.createElement("ol");
    list.className = "qp-board-rows";
    let height = 823;
    Object.defineProperty(list, "clientHeight", { configurable: true, get: () => 617 });
    Object.defineProperty(list, "scrollHeight", { configurable: true, get: () => height });
    document.body.append(list);
    markMore(document.body);
    expect(list.hasAttribute("data-more")).toBe(true);
    height = 617;
    list.dispatchEvent(new Event("animationend", { bubbles: true }));
    expect(list.hasAttribute("data-more")).toBe(false);
    expect(list.hasAttribute("data-scrolls")).toBe(false);
  });

  // Review 2026-12-12: a list that is a stop of its own while it scrolls is announced by a name, not as a bare list.
  it("names a list that became a stop of its own after its view's heading, a paragraph as a region; takes it back", () => {
    const view = document.createElement("div");
    view.setAttribute("data-view", "rules");
    const title = document.createElement("h1");
    title.textContent = "Picture round";
    const rows = document.createElement("ol");
    rows.className = "qp-board-rows";
    const text = document.createElement("p");
    text.className = "qp-rules-text";
    let height = 900;
    for (const list of [rows, text]) {
      Object.defineProperty(list, "clientHeight", { configurable: true, get: () => 400 });
      Object.defineProperty(list, "scrollHeight", { configurable: true, get: () => height });
    }
    view.append(title, rows, text);
    document.body.replaceChildren(view);
    markMore(document.body);
    expect([rows.tabIndex, rows.getAttribute("aria-label"), rows.getAttribute("role")]).toEqual([0, "Picture round", null]);
    expect([text.tabIndex, text.getAttribute("aria-label"), text.getAttribute("role")]).toEqual([0, "Picture round", "region"]);
    height = 400;
    markMore(document.body);
    expect([text.hasAttribute("tabindex"), text.hasAttribute("aria-label"), text.hasAttribute("role")]).toEqual([false, false, false]);
    expect(rows.hasAttribute("aria-label")).toBe(false);
  });

  it("names the points guide after its own title", () => {
    const guide = document.createElement("aside");
    guide.className = "qp-guide";
    const guideTitle = document.createElement("p");
    guideTitle.className = "qp-guide-title";
    guideTitle.textContent = "How points are counted";
    guide.append(guideTitle);
    Object.defineProperty(guide, "clientHeight", { configurable: true, get: () => 100 });
    Object.defineProperty(guide, "scrollHeight", { configurable: true, get: () => 300 });
    document.body.replaceChildren(guide);
    markMore(document.body);
    expect([guide.getAttribute("aria-label"), guide.getAttribute("role")]).toEqual(["How points are counted", null]);
  });
});
