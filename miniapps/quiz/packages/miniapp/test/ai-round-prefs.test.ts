// What "Add a round with AI" remembers (storage/ai-round-prefs.ts): the kind chosen last and each kind's settings,
// every value read back through a check; the many-rounds choices an older form kept never reach it (DECISIONS 2026-12-13).
import { createRegistries } from "@simeonts/quizzard-quiz-core";
import { ROUND_CHOICES, type RoundChoice, type RoundSettings, roundDefaults } from "@simeonts/quizzard-quiz-core/draft";
import { describe, expect, it } from "vitest";
import { ROUND_FIELDS, checkedSettings, readRoundPrefs, writeRoundPrefs } from "../src/storage/ai-round-prefs.ts";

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

const registries = createRegistries();
const defaults = (kind: RoundChoice): RoundSettings => roundDefaults(kind, registries);

describe("what Add a round with AI remembers", () => {
  it("starts on Standard with each kind's defaults when nothing is kept", () => {
    const kept = readRoundPrefs(prefs(), defaults);
    expect(kept.kind).toBe("standard");
    for (const kind of ROUND_CHOICES) expect(kept.settings[kind]).toEqual(defaults(kind));
  });

  it("ignores the many-rounds choices an older form kept", () => {
    const old = prefs({ "ai.wishes": { rounds: 5, perRound: 8, seconds: 45, points: 2, specials: ["safe", "laugh"] }, "ai.lastJob": { kind: "rounds", quizId: "q1" } });
    const kept = readRoundPrefs(old, defaults);
    expect(kept.kind).toBe("standard");
    expect(kept.settings.standard).toEqual(defaults("standard"));
  });

  it.each([null, 7, "safe", [1, 2], { kind: "rounds", settings: [] }, { kind: 3, settings: { standard: "x", safe: null } }])("reads the defaults from a broken value %j", (value) => {
    const kept = readRoundPrefs(prefs({ "ai.round": value }), defaults);
    expect(kept.kind).toBe("standard");
    for (const kind of ROUND_CHOICES) expect(kept.settings[kind]).toEqual(defaults(kind));
  });

  it("keeps a value only when it is one of the setting's choices", () => {
    const start = defaults("standard");
    expect(checkedSettings({ questions: 8, seconds: 4, points: "2" }, start)).toEqual({ ...start, questions: 8 });
    expect(checkedSettings({ bonus: 99, seconds: 45 }, defaults("safe"))).toEqual({ ...defaults("safe"), seconds: 45 });
    expect(checkedSettings({ kind: "task", seconds: 45 }, defaults("laugh"))).toEqual(defaults("laugh"));
  });

  it("keeps a time typed under Custom… when the quiz allows it", () => {
    // Each question's time: any whole second from 5 s to 10 min.
    expect(checkedSettings({ seconds: 7 }, defaults("standard"))).toEqual({ ...defaults("standard"), seconds: 7 });
    expect(checkedSettings({ seconds: 600 }, defaults("pyramid"))).toEqual({ kind: "pyramid", seconds: 600 });
    for (const odd of [4, 601, 7.5, "60", null]) expect(checkedSettings({ seconds: odd }, defaults("safe"))).toEqual(defaults("safe"));
    // A one-screen round's time: half minutes from 30 s to 10 min.
    expect(checkedSettings({ seconds: 450 }, defaults("task"))).toEqual({ ...defaults("task"), seconds: 450 });
    for (const odd of [0, 45, 630]) expect(checkedSettings({ seconds: odd }, defaults("laugh"))).toEqual(defaults("laugh"));
  });

  it("gives back the kind and every kind's settings it kept", () => {
    const store = prefs();
    const settings = Object.fromEntries(ROUND_CHOICES.map((kind) => [kind, defaults(kind)])) as Record<RoundChoice, RoundSettings>;
    const chosen = { ...settings, safe: { kind: "safe", seconds: 60, bonus: 5 } as const, task: { kind: "task", seconds: 300, points: 4 } as const };
    writeRoundPrefs(store, { kind: "safe", settings: chosen });
    expect(readRoundPrefs(store, defaults)).toEqual({ kind: "safe", settings: chosen });
  });

  it("offers each kind's defaults among its choices", () => {
    for (const kind of ROUND_CHOICES) {
      const start = defaults(kind);
      for (const [key, choices] of Object.entries(ROUND_FIELDS[kind])) expect(choices, `${kind}.${key}`).toContain((start as unknown as Record<string, number>)[key]);
    }
  });
});
