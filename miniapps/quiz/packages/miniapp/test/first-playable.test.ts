// The first playable quiz (app/first-playable.ts, storage/celebrated.ts): only the edit that turns core `canPlay`
// true waits for a celebration, only for that quiz, and never again once this device has celebrated.
import { addQuestion, defaultEnv, editQuestion, startQuiz, type Quiz } from "@simeonts/quizzard-quiz-core";
import { describe, expect, it } from "vitest";
import { finishCelebration, isWaitingToCelebrate, notePlayable } from "../src/app/first-playable.ts";
import type { App } from "../src/app/state.ts";
import { CELEBRATED_KEY, hasCelebrated } from "../src/storage/celebrated.ts";

/** A creator with just what the module reads: its preferences (in memory) and core's registries. */
function fakeApp(kept: Record<string, unknown> = {}): App {
  const store = new Map(Object.entries(kept));
  const prefs = {
    get: <T,>(key: string, fallback: T): T => (store.has(key) ? (store.get(key) as T) : fallback),
    set: (key: string, value: unknown) => { store.set(key, value); return true; },
    remove: (key: string) => { store.delete(key); },
  };
  // because the module reads only `context.storage.prefs` and `env`; a whole App would need a DOM and a database
  return { context: { storage: { prefs } }, env: defaultEnv } as unknown as App;
}

/** A started quiz with its first question added (still empty), and the same quiz with that question written and answered. */
function started(): { readonly empty: Quiz; readonly answered: Quiz } {
  const start = startQuiz({ name: "New quiz", roundName: "Round 1", language: "en", now: "2026-12-06T10:00:00.000Z" });
  if (!start) throw new Error("startQuiz gave nothing");
  const empty = addQuestion(start.quiz, start.roundId);
  const questionId = empty.rounds[0]?.questions[0]?.id ?? "";
  const answered = editQuestion(empty, questionId, { prompt: "Which river flows through Paris?", answer: { type: "open", text: "The Seine" } });
  return { empty, answered };
}

describe("the first playable quiz", () => {
  it("waits for its celebration after the edit that makes it playable, and only that quiz", () => {
    const app = fakeApp();
    const { empty, answered } = started();
    notePlayable(app, empty, empty);
    expect(isWaitingToCelebrate(app, empty.id)).toBe(false);
    notePlayable(app, empty, answered);
    expect(isWaitingToCelebrate(app, answered.id)).toBe(true);
    expect(isWaitingToCelebrate(app, "another quiz")).toBe(false);
  });

  it("does not wait for a quiz that was playable already (a copy, a file, an edit of a finished quiz)", () => {
    const app = fakeApp();
    const { answered } = started();
    notePlayable(app, answered, answered);
    expect(isWaitingToCelebrate(app, answered.id)).toBe(false);
  });

  it("is celebrated once per device: kept in the creator's area, then nothing waits again", () => {
    const app = fakeApp();
    const { empty, answered } = started();
    notePlayable(app, empty, answered);
    finishCelebration(app);
    expect(hasCelebrated(app.context.storage.prefs)).toBe(true);
    expect(isWaitingToCelebrate(app, answered.id)).toBe(false);
    notePlayable(app, empty, answered);
    expect(isWaitingToCelebrate(app, answered.id)).toBe(false);
  });

  it("a device that celebrated before notes nothing; anything but `true` kept counts as not yet", () => {
    const { empty, answered } = started();
    const before = fakeApp({ [CELEBRATED_KEY]: true });
    notePlayable(before, empty, answered);
    expect(isWaitingToCelebrate(before, answered.id)).toBe(false);
    for (const odd of ["true", 1, null, {}]) expect(hasCelebrated(fakeApp({ [CELEBRATED_KEY]: odd }).context.storage.prefs)).toBe(false);
  });
});
