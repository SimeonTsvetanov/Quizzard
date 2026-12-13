// The wizard's seen-store (storage/tips.ts): each tip once per device, an odd stored value never breaks it.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { TIPS_PREF_KEY } from "../src/host-api.ts";
import { TIP_IDS, hasSeenTip, markTipSeen, readSeenTips, resetTips } from "../src/storage/tips.ts";

/** The contract's small preferences, in memory; `isFull` refuses every write like a full browser storage. */
function prefs(start: Record<string, unknown> = {}, isFull = false): { get<T>(key: string, fallback: T): T; set(key: string, value: unknown): boolean; remove(key: string): void; kept: Map<string, unknown> } {
  const kept = new Map(Object.entries(start));
  return {
    kept,
    get: <T,>(key: string, fallback: T): T => (kept.has(key) ? (kept.get(key) as T) : fallback),
    set: (key, value) => {
      kept.set(key, value);
      return !isFull;
    },
    remove: (key) => { kept.delete(key); },
  };
}

describe("the tips already shown", () => {
  it("starts with none, under the key the shell's Help removes", () => {
    expect(TIPS_PREF_KEY).toBe("tips.seen");
    expect(readSeenTips(prefs())).toEqual([]);
    expect(hasSeenTip(prefs(), "library")).toBe(false);
  });

  it("remembers each tip once, in the order of the list, whatever order they were shown in", () => {
    const store = prefs();
    markTipSeen(store, "undo");
    markTipSeen(store, "library");
    markTipSeen(store, "undo");
    expect(store.kept.get(TIPS_PREF_KEY)).toEqual(["library", "undo"]);
    expect(hasSeenTip(store, "undo")).toBe(true);
    expect(hasSeenTip(store, "stage")).toBe(false);
  });

  it("says when the browser did not keep it", () => {
    expect(markTipSeen(prefs({}, true), "tv")).toBe(false);
    expect(markTipSeen(prefs(), "tv")).toBe(true);
  });

  it("drops what it does not know and reads a broken value as none", () => {
    expect(readSeenTips(prefs({ [TIPS_PREF_KEY]: ["export", "tour", 3, null, "export"] }))).toEqual(["export"]);
    expect(readSeenTips(prefs({ [TIPS_PREF_KEY]: "library" }))).toEqual([]);
    expect(readSeenTips(prefs({ [TIPS_PREF_KEY]: { library: true } }))).toEqual([]);
  });

  it("reads the tips of the first-question bubble and the window's name tip (until 2026-12-13) as gone; the guided start is one flag", () => {
    const store = prefs({ [TIPS_PREF_KEY]: ["library", "name", "editor", "stage"] });
    expect(readSeenTips(store)).toEqual(["library", "stage"]);
    expect(hasSeenTip(store, "start")).toBe(false);
    markTipSeen(store, "start");
    expect(store.kept.get(TIPS_PREF_KEY)).toEqual(["library", "start", "stage"]);
  });

  it("shows every tip again after a reset", () => {
    const store = prefs();
    for (const id of TIP_IDS) markTipSeen(store, id);
    expect(readSeenTips(store)).toEqual([...TIP_IDS]);
    resetTips(store);
    expect(readSeenTips(store)).toEqual([]);
    expect(store.kept.has(TIPS_PREF_KEY)).toBe(false);
  });

  it("never throws, and only ever returns known tips without repeats (property)", () => {
    fc.assert(
      fc.property(fc.anything(), fc.constantFrom(...TIP_IDS), (stored, id) => {
        const store = prefs({ [TIPS_PREF_KEY]: stored });
        const before = readSeenTips(store);
        expect(new Set(before).size).toBe(before.length);
        expect(before.every((one) => TIP_IDS.includes(one))).toBe(true);
        markTipSeen(store, id);
        const after = readSeenTips(store);
        expect(after).toContain(id);
        expect(before.every((one) => after.includes(one))).toBe(true);
      }),
    );
  });
});
