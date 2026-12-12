// @vitest-environment jsdom
// The audience's window when its host leaves (C-02 of the 2026-12-11 audit): it never shows the last slide as if it were
// live — it says it waits and asks for the game again until a host answers; a host window closed for good is named.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAudience, nextHelloMs } from "../src/audience.ts";
import { CHANNEL_MARK, CHANNEL_VERSION, type ChannelMessage, type Transport, readMessage } from "../src/channel.ts";
import { newGame, quizFile } from "./helpers.ts";

class NoResize {
  observe(): void { /* not needed */ }
  unobserve(): void { /* not needed */ }
  disconnect(): void { /* not needed */ }
}

/** A host the test plays: what the window sent, a way to answer, and whether its window is closed. */
function fakeHost(): { transport: Transport; sent: string[]; quizzes: (string | undefined)[]; receive(message: ChannelMessage): void; close(): void } {
  const listeners = new Set<(message: unknown) => void>();
  const sent: string[] = [];
  /** The quiz each hello named. */
  const quizzes: (string | undefined)[] = [];
  let isClosed = false;
  return {
    sent,
    quizzes,
    transport: {
      post: (raw) => {
        const message = readMessage(raw);
        sent.push(message?.kind ?? "?");
        if (message?.kind === "hello") quizzes.push(message.quiz);
      },
      subscribe(listener) {
        listeners.add(listener);
        return () => { listeners.delete(listener); };
      },
      isGone: () => isClosed,
    },
    receive(message) {
      for (const listener of listeners) listener({ mark: CHANNEL_MARK, v: CHANNEL_VERSION, body: message });
    },
    close() { isClosed = true; },
  };
}

let stop: (() => void) | null = null;
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("ResizeObserver", NoResize);
});
afterEach(() => {
  stop?.();
  stop = null;
  vi.useRealTimers();
});

function open(): { host: ReturnType<typeof fakeHost>; root: HTMLElement } {
  const host = fakeHost();
  const root = document.createElement("div");
  document.body.append(root);
  const audience = createAudience({ root, transport: host.transport, lang: "en" });
  stop = () => { audience.destroy(); };
  return { host, root };
}

describe("the audience window when its host leaves", () => {
  it("drops the stage at the host's goodbye, says it waits and asks again until a host sends the game", () => {
    const { host, root } = open();
    host.receive({ kind: "init", file: quizFile([1]), state: newGame([1]) });
    expect(root.querySelector(".qp-stage")).not.toBeNull();
    vi.advanceTimersByTime(2000);
    expect(host.sent).toEqual(["hello"]); // fed: it does not ask again

    host.receive({ kind: "bye" });
    expect(root.querySelector(".qp-stage")).toBeNull();
    expect(root.textContent).toBe("Waiting for the host…");
    vi.advanceTimersByTime(1000);
    expect(host.sent).toEqual(["hello", "hello", "hello"]);

    // The reloaded host answers: the stage is back and the asking stops.
    host.receive({ kind: "init", file: quizFile([1]), state: newGame([1]) });
    expect(root.querySelector(".qp-stage")).not.toBeNull();
    vi.advanceTimersByTime(2000);
    expect(host.sent).toHaveLength(3);
  });

  it("says the host's window was closed once it is gone for good, and stops asking", () => {
    const { host, root } = open();
    host.receive({ kind: "init", file: quizFile([1]), state: newGame([1]) });
    host.close();
    vi.advanceTimersByTime(500);
    expect(root.querySelector(".qp-stage")).toBeNull();
    expect(root.textContent).toBe("The host window was closed. You can close this window.");
    vi.advanceTimersByTime(5000);
    expect(host.sent).toEqual(["hello"]);
  });
});

// Review 2026-12-12: a window left open with no host asks less often after a minute, and its hello names the quiz it
// shows, so a host playing another quiz does not take it over (windows.ts `findAudienceWindow`).
describe("the audience window's hello", () => {
  it("every half second for a minute without a host, then twice as long each time, at most every ten seconds", () => {
    expect(nextHelloMs(59_999, 500)).toBe(500);
    expect([nextHelloMs(60_000, 500), nextHelloMs(61_000, 1000), nextHelloMs(70_000, 8000), nextHelloMs(90_000, 10_000)]).toEqual([1000, 2000, 10_000, 10_000]);
  });

  it("asks less often once no host has answered for a minute, and at the half second again once a host has fed it", () => {
    const { host } = open();
    vi.advanceTimersByTime(60_000);
    const eager = host.sent.length;
    expect(eager).toBeGreaterThanOrEqual(120);
    vi.advanceTimersByTime(60_000);
    // 1, 2, 4, 8 s, then every 10 s: nine in the second minute instead of 120.
    expect(host.sent.length - eager).toBeLessThanOrEqual(10);
    host.receive({ kind: "init", file: quizFile([1]), state: newGame([1]) });
    host.receive({ kind: "bye" });
    const fed = host.sent.length;
    vi.advanceTimersByTime(10_000);
    expect(host.sent.length - fed).toBeGreaterThanOrEqual(15);
  });

  it("names no quiz before a host sent one, then the quiz it shows", () => {
    const { host } = open();
    host.receive({ kind: "init", file: quizFile([1]), state: newGame([1]) });
    host.receive({ kind: "bye" });
    vi.advanceTimersByTime(600);
    expect(host.quizzes[0]).toBeUndefined();
    expect(host.quizzes.at(-1)).toBe(quizFile([1]).quiz.id);
  });
});
