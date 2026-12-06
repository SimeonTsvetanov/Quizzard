// @vitest-environment jsdom
// The AI window's status lines (screens/ai/status.ts): each sits under its buttons, news goes to a polite region and
// errors to an alert with a mark, one message shows at a time, and the same words said twice are read out twice.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { statusLines } from "../src/screens/ai/status.ts";

/** The words each region of a group holds, as `[polite, alert]`. */
function words(group: HTMLElement): [string, string] {
  const polite = group.querySelector('[role="status"]')?.textContent ?? "missing";
  const alert = group.querySelector('[role="alert"]')?.textContent ?? "missing";
  return [polite, alert];
}

/** Stands in for scrolling, which jsdom (drawing nothing) does not have. */
const scrolled = vi.fn();

describe("AI status lines", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    scrolled.mockClear();
    Element.prototype.scrollIntoView = scrolled;
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("puts both regions under the buttons, in the page and empty from the start", () => {
    const button = document.createElement("button");
    const group = statusLines().line().under(button);
    expect([...group.children].map((child) => child.getAttribute("role") ?? child.tagName)).toEqual(["BUTTON", "status", "alert"]);
    expect(words(group)).toEqual(["", ""]);
  });

  it("says news politely and an error as an alert with a mark, and scrolls the words into view", () => {
    const group = statusLines().line().under();
    const line = statusLines().line();
    const own = line.under();
    line.say("Copied.");
    vi.advanceTimersByTime(40);
    expect(words(own)).toEqual(["Copied.", ""]);
    line.say("Could not copy.", true);
    vi.advanceTimersByTime(40);
    expect(words(own)).toEqual(["", "Could not copy."]);
    expect(own.querySelector('[role="alert"] svg')?.getAttribute("aria-hidden")).toBe("true");
    expect(scrolled).toHaveBeenCalledWith({ block: "nearest" });
    expect(words(group)).toEqual(["", ""]);
  });

  it("shows one message at a time: a line that speaks empties the window's other lines", () => {
    const lines = statusLines();
    const send = lines.line();
    const answer = lines.line();
    const sendGroup = send.under();
    const answerGroup = answer.under();
    send.say("Copied.");
    vi.advanceTimersByTime(40);
    answer.say("The answer stops in the middle.");
    expect(words(sendGroup)).toEqual(["", ""]);
    vi.advanceTimersByTime(40);
    expect(words(answerGroup)).toEqual(["The answer stops in the middle.", ""]);
  });

  it("empties first, so the same words said twice change the region twice; a newer word cancels an older one", () => {
    const line = statusLines().line();
    const group = line.under();
    line.say("Part 2 added.");
    vi.advanceTimersByTime(40);
    line.say("Part 2 added.");
    expect(words(group)).toEqual(["", ""]);
    line.say("Part 3 added.");
    vi.advanceTimersByTime(40);
    expect(words(group)).toEqual(["Part 3 added.", ""]);
    line.say("");
    vi.advanceTimersByTime(40);
    expect(words(group)).toEqual(["", ""]);
  });
});
