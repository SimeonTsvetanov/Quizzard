// @vitest-environment jsdom
// A reloaded host takes over the audience window its tab opened (C-02) — but only one that shows its quiz or none yet
// (review 2026-12-12): a window of another quiz keeps that quiz's pictures and language, and is left alone.
import { afterEach, describe, expect, it } from "vitest";
import { CHANNEL_MARK, CHANNEL_VERSION } from "../src/channel.ts";
import { findAudienceWindow } from "../src/windows.ts";

let controller = new AbortController();
afterEach(() => {
  controller.abort();
  controller = new AbortController();
});

/** A window this tab opened says hello, naming `quiz` (or no quiz). */
function helloFrom(quiz: string | undefined): void {
  const peer = { opener: window, closed: false, postMessage: () => undefined, close: () => undefined };
  const body = quiz === undefined ? { kind: "hello" } : { kind: "hello", quiz };
  const event = new MessageEvent("message", { data: { mark: CHANNEL_MARK, v: CHANNEL_VERSION, body }, origin: location.origin });
  Object.defineProperty(event, "source", { value: peer });
  window.dispatchEvent(event);
}

describe("findAudienceWindow", () => {
  it("takes over a window of this quiz, or one that shows no quiz yet", () => {
    let found = 0;
    findAudienceWindow(() => { found += 1; }, controller.signal, "quiz-a");
    helloFrom("quiz-a");
    helloFrom(undefined);
    expect(found).toBe(2);
  });

  it("leaves a window of another quiz alone", () => {
    let found = 0;
    findAudienceWindow(() => { found += 1; }, controller.signal, "quiz-a");
    helloFrom("quiz-b");
    expect(found).toBe(0);
  });
});
