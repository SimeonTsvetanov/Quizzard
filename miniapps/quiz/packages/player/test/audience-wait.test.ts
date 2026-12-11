// @vitest-environment jsdom
// The audience's window when its host leaves (C-02 of the 2026-12-11 audit): it never shows the last slide as if it were
// live — it says it waits and asks for the game again until a host answers; a host window closed for good is named.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAudience } from "../src/audience.ts";
import { CHANNEL_MARK, CHANNEL_VERSION, type ChannelMessage, type Transport, readMessage } from "../src/channel.ts";
import { newGame, quizFile } from "./helpers.ts";

class NoResize {
  observe(): void { /* not needed */ }
  unobserve(): void { /* not needed */ }
  disconnect(): void { /* not needed */ }
}

/** A host the test plays: what the window sent, a way to answer, and whether its window is closed. */
function fakeHost(): { transport: Transport; sent: string[]; receive(message: ChannelMessage): void; close(): void } {
  const listeners = new Set<(message: unknown) => void>();
  const sent: string[] = [];
  let isClosed = false;
  return {
    sent,
    transport: {
      post: (raw) => { sent.push(readMessage(raw)?.kind ?? "?"); },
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
