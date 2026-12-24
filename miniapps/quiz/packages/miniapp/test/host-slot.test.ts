// The online host's slot when its chunk cannot be fetched (ON-05a follow-up; the chunk is not precached until ON-10): a
// saved online game does not wait for it for ever, the offline note is shown once, and the player keeps its own hooks
// — so the save reads as the plain team game (online test/offline-fallback.test.ts: the same as "play on by hand").
import type { OnlineExtension } from "@simeonts/quizzard-quiz-online/host";
import type { GameState, Step } from "@simeonts/quizzard-quiz-player/kit";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HOST_WAIT_MS, hostSlot, waitForHost } from "../src/play/host-slot.ts";
import type { HostSource } from "../src/play/host-source.ts";

// Because the loader is handed in, the slot never reads the creator or the quiz.
const SOURCE = {} as unknown as HostSource;
// Because the hooks only pass the game through, any object stands in for one.
const GAME = { teams: [], scores: { r1: { t1: 2 } } } as unknown as GameState;

/** A loader that fails as `import()` does offline. */
const offline = (): Promise<OnlineExtension> => Promise.reject(new TypeError("Failed to fetch dynamically imported module"));

afterEach(() => { vi.useRealTimers(); });

describe("a saved online game while the host cannot be fetched", () => {
  it("starts at once, with the offline note shown once", async () => {
    const onMissing = vi.fn();
    await waitForHost(hostSlot(SOURCE, "http://rooms", offline), onMissing);
    expect(onMissing).toHaveBeenCalledOnce();
  });

  it("starts after the wait when the chunk never comes, and a late failure says nothing more", async () => {
    vi.useFakeTimers();
    const onMissing = vi.fn();
    let fail: (error: unknown) => void = () => undefined;
    const ready = waitForHost({ load: () => new Promise<OnlineExtension>((_resolve, reject) => { fail = reject; }) }, onMissing);
    await vi.advanceTimersByTimeAsync(HOST_WAIT_MS);
    await ready;
    expect(onMissing).toHaveBeenCalledOnce();
    fail(new Error("late"));
    await vi.advanceTimersByTimeAsync(0);
    expect(onMissing).toHaveBeenCalledOnce();
  });

  it("keeps the player's own hooks: the save reads as it is, nothing online is written, the moves are the player's", async () => {
    const slot = hostSlot(SOURCE, "http://rooms", offline);
    await waitForHost(slot, () => undefined);
    const saved = { online: { pin: "123456", key: "k" } };
    expect(slot.hooks.saved.read(GAME, saved)).toBe(GAME);
    expect(slot.hooks.saved.write(GAME)).toEqual({});
    const inner: Step = (state) => state;
    expect(slot.hooks.step(inner)(GAME, { type: "next" }, undefined, undefined)).toBe(GAME);
    expect(slot.hooks.attach({ getState: () => GAME, adopt: () => undefined, dispatch: () => undefined, onChange: () => () => undefined })).toBeTypeOf("function");
  });

  it("tries the chunk again on the next load (the tap once the connection is back)", async () => {
    const loader = vi.fn(offline);
    const slot = hostSlot(SOURCE, "http://rooms", loader);
    await expect(slot.load()).rejects.toThrow(TypeError);
    await expect(slot.load()).rejects.toThrow(TypeError);
    expect(loader).toHaveBeenCalledTimes(2);
  });
});

describe("a game the host loads for", () => {
  it("starts once the host is there, without the note", async () => {
    const onMissing = vi.fn();
    await waitForHost({ load: () => Promise.resolve({} as unknown as OnlineExtension) }, onMissing);
    expect(onMissing).not.toHaveBeenCalled();
  });
});
