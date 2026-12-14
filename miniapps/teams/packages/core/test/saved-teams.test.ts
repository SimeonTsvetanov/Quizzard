import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { MAX_NAMES, MAX_NAME_LENGTH, MAX_SHUFFLE_COUNT, MAX_TEAMS, MIN_TEAMS, makeTeams, parseSavedTeams } from "../src/index.js";

// The kept teams (Quizmage DECISIONS 2026-12-14): read back after a reload. A failing property prints `seed` + `path`:
// replay with fc.assert(property, { seed, path, endOnFailure: true }) and copy the counterexample into an example test.

const name = fc.stringMatching(/^[A-Za-zА-Яа-я][A-Za-zА-Яа-я ]{0,11}$/);

describe("parseSavedTeams", () => {
  it("reads back what the screen kept", () => {
    const kept = { teams: [["Ana", "Boris"], ["Cveti"]], shuffleCount: 3 };
    expect(parseSavedTeams(JSON.parse(JSON.stringify(kept)))).toEqual(kept);
    expect(parseSavedTeams({ teams: [["Ana"], ["Boris"]], shuffleCount: null })).toEqual({ teams: [["Ana"], ["Boris"]], shuffleCount: null });
  });
  it("drops what cannot be a result", () => {
    const cases: readonly unknown[] = [
      null, undefined, "Ana", 42, [], {},
      { teams: [["Ana", "Boris"]], shuffleCount: null }, // one team
      { teams: Array.from({ length: MAX_TEAMS + 1 }, () => ["Ana"]), shuffleCount: null },
      { teams: [["Ana"], []], shuffleCount: null }, // an empty team
      { teams: [["Ana"], ["   "]], shuffleCount: null }, // a blank name
      { teams: [["Ana"], ["B".repeat(MAX_NAME_LENGTH + 1)]], shuffleCount: null },
      { teams: [["Ana"], [7]], shuffleCount: null },
      { teams: [Array.from({ length: MAX_NAMES }, () => "Ana"), ["Boris"]], shuffleCount: null }, // too many names in all
      { teams: [["Ana"], ["Boris"]], shuffleCount: 0 },
      { teams: [["Ana"], ["Boris"]], shuffleCount: MAX_SHUFFLE_COUNT + 1 },
      { teams: [["Ana"], ["Boris"]], shuffleCount: 1.5 },
      { teams: [["Ana"], ["Boris"]] }, // no count at all
    ];
    for (const value of cases) expect([value, parseSavedTeams(value)]).toEqual([value, null]);
  });
  it("property: never throws, and anything it accepts is a possible result", () => {
    fc.assert(fc.property(fc.anything(), (value) => {
      const kept = parseSavedTeams(value);
      if (kept === null) return;
      const names = kept.teams.flat();
      expect(kept.teams.length).toBeGreaterThanOrEqual(MIN_TEAMS);
      expect(kept.teams.length).toBeLessThanOrEqual(MAX_TEAMS);
      expect(kept.teams.every((team) => team.length > 0)).toBe(true);
      expect(names.length).toBeLessThanOrEqual(MAX_NAMES);
      expect(names.every((one) => one.trim().length > 0 && one.length <= MAX_NAME_LENGTH)).toBe(true);
    }));
  });
  it("property: every result makeTeams gives, kept as JSON, reads back the same", () => {
    const input = fc.integer({ min: MIN_TEAMS, max: MAX_TEAMS }).chain((teams) => fc.record({
      teams: fc.constant(teams),
      names: fc.array(name, { minLength: teams, maxLength: 40 }),
      shuffleCount: fc.option(fc.integer({ min: 1, max: MAX_SHUFFLE_COUNT }), { nil: null }),
    }));
    fc.assert(fc.property(input, ({ teams, names, shuffleCount }) => {
      const made = makeTeams({ names, teams });
      if (!made.ok) return;
      const kept = { teams: made.value, shuffleCount };
      expect(parseSavedTeams(JSON.parse(JSON.stringify(kept)))).toEqual(kept);
    }));
  });
});
