// @vitest-environment jsdom
// The phone page's chunks on a bad pub Wi-Fi: the texts of its language and the heroes' figures are fetched again after a
// failure, after a wait that doubles — never a blank page or a picker without figures for ever. Meanwhile the page's own
// HTML says it is loading (app/join/index.html), and the picker shows the heroes' names.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HeroStills } from "../src/phone/hero-art.ts";
import { loadTexts } from "../src/phone/i18n/index.ts";
import { LOAD_RETRY_BASE_MS, LOAD_RETRY_CAP_MS, loadRetryDelay } from "../src/phone/retry.ts";
import { STILLS, closePages, openPage, settle, titleOf } from "./phone-page.ts";
import { PhoneRoom, ROOM_PIN } from "./phone-room.ts";

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(() => {
  closePages();
  vi.useRealTimers();
});

/** A loader that fails `fails` times, then loads. */
function flaky<T>(fails: number, load: () => Promise<T>): () => Promise<T> {
  let left = fails;
  return () => {
    left -= 1;
    return left >= 0 ? Promise.reject(new Error("the network dropped the request")) : load();
  };
}

describe("loadRetryDelay", () => {
  it("waits the base after the first failure, doubles, and never passes the cap", () => {
    expect([1, 2, 3].map(loadRetryDelay)).toEqual([LOAD_RETRY_BASE_MS, LOAD_RETRY_BASE_MS * 2, LOAD_RETRY_BASE_MS * 4]);
    for (const tries of [5, 40, 10_000]) expect(loadRetryDelay(tries)).toBe(LOAD_RETRY_CAP_MS);
  });
});

describe("a chunk that fails", () => {
  it("fetches the texts again until they come, then draws the page", async () => {
    const room = new PhoneRoom();
    const load = vi.fn(flaky(2, () => loadTexts("en")));
    const { root } = openPage(room, { loadTexts: () => load() });
    await settle(room);
    expect(root.querySelector("h1")).toBeNull();
    await vi.advanceTimersByTimeAsync(loadRetryDelay(1));
    await settle(room);
    expect(root.querySelector("h1")).toBeNull();
    await vi.advanceTimersByTimeAsync(loadRetryDelay(2));
    await settle(room);
    expect(titleOf(root)).toBe("Join the game");
    expect(load).toHaveBeenCalledTimes(3);
  });

  it("shows the heroes' names until their figures come, fetched again after a failure", async () => {
    const room = new PhoneRoom();
    const load = vi.fn(flaky<HeroStills>(1, () => Promise.resolve(STILLS)));
    const { root } = openPage(room, { hash: `#${ROOM_PIN}`, loadHeroes: load });
    await settle(room);
    const names = [...root.querySelectorAll(".join-hero-name")].map((name) => name.textContent);
    expect(names.length).toBeGreaterThan(0);
    expect(root.querySelectorAll("[data-still]")).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(loadRetryDelay(1));
    await settle(room);
    expect(root.querySelectorAll("[data-still]")).toHaveLength(names.length);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("stops fetching once the page is gone", async () => {
    const room = new PhoneRoom();
    const load = vi.fn(() => Promise.reject(new Error("offline")));
    const { page } = openPage(room, { loadTexts: load });
    await settle(room);
    page.stop();
    await vi.advanceTimersByTimeAsync(LOAD_RETRY_CAP_MS * 4);
    expect(load).toHaveBeenCalledTimes(1);
  });
});
