// The answers the AI windows ask not to use again (storage/ai-avoid.ts): per language, newest first, capped, read back
// through a check — and kept under the creator's own storage area, so "Clear" next to Quizzes deletes them.
import { describe, expect, it } from "vitest";
import { meta } from "../src/meta.ts";
import { AVOID_KEPT, AVOID_KEY, readAvoid, rememberAnswers } from "../src/storage/ai-avoid.ts";

/** The contract's small preferences, in memory; `clear` empties them as Settings → Your data does. */
function prefs(start: Record<string, unknown> = {}): { get<T>(key: string, fallback: T): T; set(key: string, value: unknown): boolean; clear(): void } {
  const kept = new Map(Object.entries(start));
  return {
    get: <T,>(key: string, fallback: T): T => (kept.has(key) ? (kept.get(key) as T) : fallback),
    set: (key, value) => {
      kept.set(key, value);
      return true;
    },
    clear: () => { kept.clear(); },
  };
}

describe("the answers to avoid", () => {
  it("are kept per language, newest first, each once", () => {
    const store = prefs();
    rememberAnswers(store, "en", ["Lake Baikal", "Ob"]);
    rememberAnswers(store, "bg", ["Дунав"]);
    rememberAnswers(store, "en", ["Danube", "lake baikal"]);
    expect(readAvoid(store, "en")).toEqual(["Danube", "lake baikal", "Ob"]);
    expect(readAvoid(store, "bg")).toEqual(["Дунав"]);
  });

  it("keep at most 60 a language: the oldest go", () => {
    const store = prefs();
    rememberAnswers(store, "en", Array.from({ length: 50 }, (_, index) => `old ${String(index)}`));
    rememberAnswers(store, "en", Array.from({ length: 20 }, (_, index) => `new ${String(index)}`));
    const kept = readAvoid(store, "en");
    expect(kept).toHaveLength(AVOID_KEPT);
    expect(kept[0]).toBe("new 0");
    expect(kept).toContain("old 39");
    expect(kept).not.toContain("old 40");
  });

  it("read nothing from a broken or hand-made value", () => {
    expect(readAvoid(prefs(), "en")).toEqual([]);
    expect(readAvoid(prefs({ [AVOID_KEY]: ["a"] }), "en")).toEqual([]);
    expect(readAvoid(prefs({ [AVOID_KEY]: { en: "a" } }), "en")).toEqual([]);
    expect(readAvoid(prefs({ [AVOID_KEY]: { en: ["ok", 7, "", "x".repeat(61)] } }), "en")).toEqual(["ok"]);
  });

  it("are gone once the creator's data is cleared: a pref of the Quizzes area, which Clear empties", () => {
    const store = prefs();
    rememberAnswers(store, "en", ["Danube"]);
    // The shell stores a pref as the area's prefix + its key and Clear deletes every key under the prefix
    // (app/src/storage/areas.ts); a plain key (no ":") cannot pose as another area or version.
    expect(meta.storage.prefix).toBe("quizzard-quiz:v1:");
    expect(AVOID_KEY).toMatch(/^[a-z]+(?:\.[a-z]+)*$/);
    store.clear();
    expect(readAvoid(store, "en")).toEqual([]);
  });

  it("remembers nothing for an answer without short answers", () => {
    const store = prefs();
    rememberAnswers(store, "en", []);
    expect(store.get(AVOID_KEY, null)).toBeNull();
  });
});
