// What a mini-app may do before its data is cleared (contract `MiniAppEntry.beforeClear`): the clear waits for it, but
// never long and never for a failure.
import type { MiniAppContext, MiniAppEntry } from "@simeonts/quizzard-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BEFORE_CLEAR_MS, tellBeforeClear } from "./before-clear.ts";

type Prefs = MiniAppContext["storage"]["prefs"];

/** A registry line as the hooks' runner reads it: its id, and its hook when it has one. */
function line(id: string, beforeClear?: MiniAppEntry["beforeClear"]): MiniAppEntry {
  const meta: MiniAppEntry["meta"] = { contract: 1, id, name: { en: id }, tagline: { en: id }, icon: "", status: "ready", languages: ["en"], storage: { prefix: `${id}:v1:` } };
  return beforeClear === undefined ? { meta } : { meta, beforeClear };
}

/** Each line's preferences, told apart by what one key reads as. */
const prefsOf = (entry: MiniAppEntry): Prefs => ({ get: <T>(key: string, fallback: T): T => (key === "who" ? (entry.meta.id as T) : fallback), set: () => true, remove: () => undefined });

afterEach(() => { vi.useRealTimers(); });

describe("tellBeforeClear", () => {
  it("runs each cleared mini-app's hook with its own preferences and waits for them", async () => {
    const seen: unknown[] = [];
    let isDone = false;
    const hook = async (prefs: Prefs): Promise<void> => { await Promise.resolve(); seen.push(prefs.get("who", "")); isDone = true; };
    await tellBeforeClear([line("quiz", () => Promise.resolve({ default: hook })), line("teams")], prefsOf);
    expect(seen).toEqual(["quiz"]);
    expect(isDone).toBe(true);
  });

  it("loads nothing and starts no timer when no cleared mini-app has a hook", async () => {
    vi.useFakeTimers();
    await tellBeforeClear([line("teams")], prefsOf);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("goes on when a hook's code cannot be fetched or the hook fails", async () => {
    const failing: MiniAppEntry[] = [
      line("a", () => Promise.reject(new Error("offline"))),
      line("b", () => Promise.resolve({ default: () => Promise.reject(new Error("no answer")) })),
    ];
    await expect(tellBeforeClear(failing, prefsOf)).resolves.toBeUndefined();
  });

  it("waits two seconds at most for a hook that does not end", async () => {
    vi.useFakeTimers();
    let isOver = false;
    const hanging = line("quiz", () => Promise.resolve({ default: () => new Promise<void>(() => undefined) }));
    void tellBeforeClear([hanging], prefsOf).then(() => { isOver = true; });
    await vi.advanceTimersByTimeAsync(BEFORE_CLEAR_MS - 1);
    expect(isOver).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(isOver).toBe(true);
    expect(BEFORE_CLEAR_MS).toBe(2000);
  });
});
