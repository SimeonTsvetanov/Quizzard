// Unit tests for update-guard.ts: the loop guard of automatic updates is kept per tab, and storage that cannot be read
// or written never allows an automatic update.
import { afterEach, describe, expect, it, vi } from "vitest";
import { markAutoUpdate, readLastAutoUpdate } from "./update-guard.ts";

/** A sessionStorage of its own for each test. */
function memoryStorage(): Pick<Storage, "getItem" | "setItem"> {
  const items = new Map<string, string>();
  return { getItem: (key) => items.get(key) ?? null, setItem: (key, value) => { items.set(key, value); } };
}

afterEach(() => { vi.unstubAllGlobals(); });

describe("the automatic-update loop guard", () => {
  it("none recorded: null; once marked, the time of the mark under the app's namespace", () => {
    const storage = memoryStorage();
    vi.stubGlobal("sessionStorage", storage);
    expect(readLastAutoUpdate(1_000)).toBeNull();
    expect(markAutoUpdate()).toBe(true);
    expect(readLastAutoUpdate(1_000)).toBeGreaterThan(0);
    expect(storage.getItem("quizzard:v1:auto-update-at")).not.toBeNull();
  });

  it("blocked storage: a read counts as an update just now, and a mark says it failed", () => {
    vi.stubGlobal("sessionStorage", { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } });
    expect(readLastAutoUpdate(1_234)).toBe(1_234);
    expect(markAutoUpdate()).toBe(false);
  });

  it("a value that is not a time reads as none", () => {
    const storage = memoryStorage();
    storage.setItem("quizzard:v1:auto-update-at", "soon");
    vi.stubGlobal("sessionStorage", storage);
    expect(readLastAutoUpdate(1_000)).toBeNull();
  });
});
