// What the AI windows remember (storage/ai-prefs.ts): every value read back through a check.
import { describe, expect, it } from "vitest";
import { readAssistant, readCount, readLastJob, readWishes, writeAssistant, writeLastJob, writeWishes } from "../src/storage/ai-prefs.ts";

/** The contract's small preferences, in memory. */
function prefs(start: Record<string, unknown> = {}): { get<T>(key: string, fallback: T): T; set(key: string, value: unknown): boolean } {
  const kept = new Map(Object.entries(start));
  return {
    get: <T,>(key: string, fallback: T): T => (kept.has(key) ? (kept.get(key) as T) : fallback),
    set: (key, value) => {
      kept.set(key, value);
      return true;
    },
  };
}

describe("what the AI windows remember", () => {
  it("reads defaults when nothing or something broken is kept", () => {
    expect(readWishes(prefs())).toMatchObject({ rounds: 3, pictures: true });
    expect(readWishes(prefs({ "ai.wishes": { pictures: false } })).pictures).toBe(false);
    const odd = readWishes(prefs({ "ai.wishes": { audience: "aliens", rounds: 99, answers: ["nope"], specials: "safe", topic: 7, pictures: "yes" } }));
    expect(odd).toMatchObject({ audience: "friends", rounds: 3, answers: ["open", "choice", "trueFalse"], specials: [], topic: "", pictures: true });
    expect(readWishes(prefs({ "ai.wishes": [1, 2] })).audience).toBe("friends");
  });

  it("keeps any time per question the quiz allows, listed or typed under Custom…", () => {
    for (const seconds of [5, 75, 120, 600]) expect(readWishes(prefs({ "ai.wishes": { seconds } })).seconds).toBe(seconds);
    for (const seconds of [4, 601, 12.5, "90"]) expect(readWishes(prefs({ "ai.wishes": { seconds } })).seconds).toBe(30);
  });

  it("keeps only what a form shows; the rest stays as it was", () => {
    const store = prefs();
    writeWishes(store, { topic: "Space", rounds: 5 });
    writeWishes(store, { topic: "Rivers" });
    expect(readWishes(store)).toMatchObject({ topic: "Rivers", rounds: 5 });
  });

  it("reads a known assistant, a count from its list and the last job, else the fallback", () => {
    const store = prefs({ "ai.assistant": "skynet", "ai.count": 7, "ai.lastJob": { kind: "round", quizId: "q1", roundId: "" } });
    expect(readAssistant(store)).toBe("chatgpt");
    expect(readCount(store)).toBe(5);
    expect(readLastJob(store)).toEqual({ kind: "round", quizId: "q1" });
    writeAssistant(store, "gemini");
    writeLastJob(store, { kind: "questions", quizId: "q1", roundId: "r2" });
    expect(readAssistant(store)).toBe("gemini");
    expect(readLastJob(store)).toEqual({ kind: "questions", quizId: "q1", roundId: "r2" });
    expect(readLastJob(prefs({ "ai.lastJob": "x" }))).toEqual({ kind: "quiz" });
  });

  it("ignores a job an older version kept for many rounds: it never comes back as a one-round job expecting their pictures", () => {
    const old = { language: "bg", pictures: true, rounds: 3, perRound: 6 };
    // "Write rounds with AI" (before DECISIONS 2026-12-13) kept its jobs as "rounds".
    expect(readLastJob(prefs({ "ai.lastJob": { kind: "rounds", quizId: "q1", asked: old } }))).toEqual({ kind: "quiz" });
    expect(readLastJob(prefs({ "ai.lastJob": { kind: "rounds", quizId: "q1" } }))).toEqual({ kind: "quiz" });
    expect(readLastJob(prefs({ "ai.lastJob": { kind: "round", quizId: "q1", asked: old } }))).toEqual({ kind: "quiz" });
    // One round, standard (1) or special (0): its job.
    const one = { ...old, rounds: 1 };
    expect(readLastJob(prefs({ "ai.lastJob": { kind: "round", quizId: "q1", asked: one } }))).toEqual({ kind: "round", quizId: "q1", asked: one });
    expect(readLastJob(prefs({ "ai.lastJob": { kind: "round", quizId: "q1", asked: { ...old, rounds: 0, perRound: 5 } } })).asked?.rounds).toBe(0);
    // A whole quiz's job keeps its many rounds.
    expect(readLastJob(prefs({ "ai.lastJob": { kind: "quiz", asked: old } })).asked).toEqual(old);
  });

  it("keeps the tiebreak a job's instructions asked for only when it is exactly true (older jobs have none)", () => {
    const asked = { language: "en", pictures: false, rounds: 2, perRound: 5 };
    expect(readLastJob(prefs({ "ai.lastJob": { kind: "quiz", asked: { ...asked, tiebreak: true } } })).asked).toEqual({ ...asked, tiebreak: true });
    expect(readLastJob(prefs({ "ai.lastJob": { kind: "quiz", asked: { ...asked, tiebreak: "yes" } } })).asked).toEqual(asked);
    expect(readLastJob(prefs({ "ai.lastJob": { kind: "quiz", asked } })).asked).toEqual(asked);
  });

  it("remembers the tiebreak job, so an answer shared back goes to it with the number it asked for", () => {
    const asked = { language: "bg" as const, pictures: false, rounds: 0, perRound: 2, tiebreak: true as const };
    const store = prefs({});
    writeLastJob(store, { kind: "tiebreak", quizId: "q1", asked });
    expect(readLastJob(store)).toEqual({ kind: "tiebreak", quizId: "q1", asked });
    const german = { ...asked, language: "de" as const };
    writeLastJob(store, { kind: "tiebreak", quizId: "q2", asked: german });
    expect(readLastJob(store)).toEqual({ kind: "tiebreak", quizId: "q2", asked: german });
  });
});
