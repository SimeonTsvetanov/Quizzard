// The answers the AI windows ask not to use again (storage/ai-avoid.ts): per language, newest first, capped, read back
// through a check — forgotten alone (and brought back by Undo), and kept under the creator's own storage area, so
// "Clear" next to Quizzes deletes them too.
import { describe, expect, it } from "vitest";
import { meta } from "../src/meta.ts";
import { AVOID_KEPT, AVOID_KEY, countAvoid, forgetAnswers, readAvoid, rememberAnswers } from "../src/storage/ai-avoid.ts";

/** The contract's small preferences, in memory; `clear` empties them as Settings → Your data does. */
function prefs(start: Record<string, unknown> = {}): { get<T>(key: string, fallback: T): T; set(key: string, value: unknown): boolean; remove(key: string): void; clear(): void } {
  const kept = new Map(Object.entries(start));
  return {
    get: <T,>(key: string, fallback: T): T => (kept.has(key) ? (kept.get(key) as T) : fallback),
    set: (key, value) => {
      kept.set(key, value);
      return true;
    },
    remove: (key) => { kept.delete(key); },
    clear: () => { kept.clear(); },
  };
}

describe("the answers to avoid", () => {
  it("are kept per language, newest first, each once", () => {
    const store = prefs();
    rememberAnswers(store, "en", ["Lake Baikal", "Ob"]);
    rememberAnswers(store, "bg", ["Дунав"]);
    rememberAnswers(store, "de", ["Donau", "Rhein"]);
    rememberAnswers(store, "en", ["Danube", "lake baikal"]);
    expect(readAvoid(store, "en")).toEqual(["Danube", "lake baikal", "Ob"]);
    expect(readAvoid(store, "bg")).toEqual(["Дунав"]);
    expect(readAvoid(store, "de")).toEqual(["Donau", "Rhein"]);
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

  it("are counted in every language together", () => {
    const store = prefs();
    expect(countAvoid(store)).toBe(0);
    rememberAnswers(store, "en", ["Danube", "Ob"]);
    rememberAnswers(store, "bg", ["Дунав"]);
    rememberAnswers(store, "de", ["Donau"]);
    expect(countAvoid(store)).toBe(4);
    expect(countAvoid(prefs({ [AVOID_KEY]: { en: ["ok", 7] } }))).toBe(1);
  });

  it("are forgotten alone: every language, nothing else in the prefs; the next prompt has none", () => {
    const store = prefs({ "ai.wishes": { topic: "Rivers" } });
    rememberAnswers(store, "en", ["Danube"]);
    rememberAnswers(store, "bg", ["Дунав"]);
    rememberAnswers(store, "de", ["Donau"]);
    forgetAnswers(store);
    expect(countAvoid(store)).toBe(0);
    expect(readAvoid(store, "en")).toEqual([]);
    expect(readAvoid(store, "bg")).toEqual([]);
    expect(readAvoid(store, "de")).toEqual([]);
    expect(store.get(AVOID_KEY, null)).toBeNull();
    expect(store.get("ai.wishes", null)).toEqual({ topic: "Rivers" });
  });

  it("come back with Undo, behind any remembered since, each once and capped", () => {
    const store = prefs();
    rememberAnswers(store, "en", ["Danube", "Ob"]);
    rememberAnswers(store, "bg", ["Дунав"]);
    rememberAnswers(store, "de", ["Donau"]);
    const undo = forgetAnswers(store);
    rememberAnswers(store, "en", ["Volga", "ob"]);
    undo();
    expect(readAvoid(store, "en")).toEqual(["Volga", "ob", "Danube"]);
    expect(readAvoid(store, "bg")).toEqual(["Дунав"]);
    expect(readAvoid(store, "de")).toEqual(["Donau"]);
    const full = prefs();
    rememberAnswers(full, "en", Array.from({ length: AVOID_KEPT }, (_, index) => `old ${String(index)}`));
    const undoFull = forgetAnswers(full);
    rememberAnswers(full, "en", ["new"]);
    undoFull();
    expect(readAvoid(full, "en")).toHaveLength(AVOID_KEPT);
    expect(readAvoid(full, "en")[0]).toBe("new");
  });

  it("Undo of nothing forgotten writes nothing", () => {
    const store = prefs();
    forgetAnswers(store)();
    expect(store.get(AVOID_KEY, null)).toBeNull();
  });
});
