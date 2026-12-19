// The saved game (AC9): what is stored, and how anything that comes back from storage is fitted
// to the quiz as it is now.
import { describe, expect, it } from "vitest";
import { SAVE_VERSION, restingTimer, restore, toSaved } from "../src/game/save.ts";
import type { GameAction, GameState } from "../src/game/state.ts";
import { step } from "../src/game/step.ts";
import { at, castOf, newGame, screenNames, tiebreakGame, tiebreakQuestion, withoutHeroes } from "./helpers.ts";

const play = (state: GameState, ...actions: GameAction[]): GameState => actions.reduce((game, action) => step(game, action), state);
/** What storage gives back: the saved value through JSON. */
const stored = (state: GameState): unknown => JSON.parse(JSON.stringify(toSaved(state)));

describe("the saved game", () => {
  it("holds the moving parts only — not the list of screens", () => {
    const saved = toSaved(newGame([1]));
    expect(Object.keys(saved).sort()).toEqual(["auto", "bonus", "index", "nextTeam", "scores", "step", "teams", "timer", "v", "winner"]);
    expect(saved.v).toBe(SAVE_VERSION);
  });

  it("a reload in the middle continues: position, reveal, teams, scores, settings", () => {
    const fresh = newGame([2, 1]);
    const played = play(fresh, { type: "setTeamName", teamId: "t1", name: "Foxes" }, { type: "addTeam", name: "Late" }, { type: "setAuto", value: false },
      { type: "setScore", roundId: "r1", teamId: "t1", value: 2.5 }, { type: "addBonus", teamId: "t2", by: 1 }, { type: "pickWinner", teamId: "t2" }, { type: "jump", index: 8 }, { type: "next" });
    expect(at(played)).toBe("score r1 revealed");
    expect(restore(fresh, stored(played))).toEqual(played);
  });

  it("a running timer comes back paused with the time it had; a cue comes back as time up", () => {
    const fresh = newGame([2]);
    const running = play(fresh, { type: "next" }, { type: "next" }, { type: "next" }, { type: "tick", ms: 3500 });
    expect(running.timer.status).toBe("running");
    expect(restore(fresh, stored(running)).timer).toEqual({ status: "paused", totalMs: 10_000, leftMs: 6500, cueMs: 0 });
    const cue = play(running, { type: "tick", ms: 99_999 });
    expect(cue.timer.status).toBe("cue");
    expect(restore(fresh, stored(cue)).timer).toEqual({ status: "done", totalMs: 10_000, leftMs: 0, cueMs: 0 });
    expect(restingTimer({ status: "idle", totalMs: 5, leftMs: 5, cueMs: 0 }).status).toBe("idle");
  });

  it("gives the new game back for anything that is not a saved game of this version", () => {
    const fresh = newGame([1]);
    for (const value of [null, undefined, "x", 5, [], {}, { v: 2, teams: fresh.teams }, { v: SAVE_VERSION }, { v: SAVE_VERSION, teams: [] }, { v: SAVE_VERSION, teams: [{ id: "t1" }, { id: "t2", name: "B" }] }]) {
      expect(restore(fresh, value)).toBe(fresh);
    }
    const twice = { ...toSaved(fresh), teams: [{ id: "t1", name: "A" }, { id: "t1", name: "B" }] };
    expect(restore(fresh, twice)).toBe(fresh);
    const teamsOf = (count: number): object => ({ ...toSaved(fresh), teams: Array.from({ length: count }, (_, index) => ({ id: `t${String(index)}`, name: "x" })) });
    expect(restore(fresh, teamsOf(14))).toBe(fresh);
    expect(restore(fresh, teamsOf(13)).teams).toHaveLength(13);
  });

  it("fits a saved game to a quiz that was edited since: the place stays inside the list, scores of rounds and teams that are gone are dropped", () => {
    const long = newGame([3, 2]);
    const played = play(long, { type: "setScore", roundId: "r2", teamId: "t1", value: 4 }, { type: "setScore", roundId: "r1", teamId: "t1", value: 1 }, { type: "jump", index: long.screens.length - 1 });
    const shorter = newGame([1]);
    const fitted = restore(shorter, stored(played));
    expect(fitted.index).toBe(shorter.screens.length - 1);
    expect(fitted.screens).toBe(shorter.screens);
    expect(fitted.scores).toEqual({ r1: { t1: 1 } });
  });

  it("cleans what it reads: wrong numbers, strange scores, an unknown winner, a timer of another screen", () => {
    const fresh = newGame([1]);
    const dirty = {
      ...toSaved(fresh), index: 2.5, step: 7, nextTeam: "many", winner: "t9", auto: "yes",
      scores: { r1: { t1: 5000, t2: "3", t9: 2, t3: Number.NaN }, r9: { t1: 1 }, r2: "x" }, bonus: { t1: -3, t2: 1.5 },
      timer: { status: "running", totalMs: 123, leftMs: 50, cueMs: 0 },
    };
    const game = restore(fresh, JSON.parse(JSON.stringify(dirty)));
    expect(game).toMatchObject({ index: 0, step: 0, nextTeam: 4, winner: null, auto: true, scores: { r1: { t1: 999 } }, bonus: { t1: 0, t2: 1.5 } });
    expect(game.timer).toEqual(fresh.timer);
    const onQuestion = { ...toSaved(fresh), index: 3, timer: { status: "weird", totalMs: 10_000, leftMs: 4000, cueMs: 0 } };
    expect(restore(fresh, onQuestion).timer).toEqual({ status: "idle", totalMs: 10_000, leftMs: 10_000, cueMs: 0 });
    const overTime = { ...toSaved(fresh), index: 3, step: 1, timer: { status: "paused", totalMs: 10_000, leftMs: 999_999, cueMs: 0 } };
    expect(restore(fresh, overTime)).toMatchObject({ step: 0, timer: { status: "paused", leftMs: 10_000 } });
  });

  it("team names from storage are cut to the longest name", () => {
    const fresh = newGame([1]);
    const saved = { ...toSaved(fresh), teams: [{ id: "a", name: "x".repeat(200) }, { id: "b", name: "B" }] };
    expect(restore(fresh, saved).teams[0]?.name).toHaveLength(40);
  });

  it("keeps the teams' heroes and colours, and the heroes switch when it is on (left out = off, H-15)", () => {
    const fresh = newGame([1]);
    const played = play(fresh, { type: "setHeroes", value: true }, { type: "setHero", teamId: "t2", hero: "duck" });
    expect(toSaved(played).heroes).toBe(true);
    expect(restore(fresh, stored(played))).toEqual(played);
    expect("heroes" in toSaved(fresh)).toBe(false);
    expect(restore(fresh, stored(fresh)).heroes).toBeUndefined();
  });

  it("reads the switch as on only when it is exactly true", () => {
    const fresh = newGame([1]);
    for (const heroes of [false, "true", 1, null, {}]) expect(restore(fresh, { ...toSaved(fresh), heroes }).heroes).toBeUndefined();
    expect(restore(fresh, { ...toSaved(fresh), heroes: true }).heroes).toBe(true);
  });

  it("a saved game keeps its own switch: a new game's (this device's last choice) never carries over to it", () => {
    const off = newGame([1]);
    const on: GameState = { ...off, heroes: true };
    expect(restore(on, stored(off)).heroes).toBeUndefined();
    expect(restore(off, stored(on)).heroes).toBe(true);
    expect(restore(on, null)).toBe(on); // no saved game: the new one, as the device chose
  });

  it("migrates a game saved before 0.44.0 honestly (H-15): its heroes read as off, once — left out then meant on, by default or by choice", () => {
    const fresh = newGame([1]);
    // 0.42–0.43 saved a game with the heroes on (the default, or switched back on) without the key, one with them off as `false`.
    const withHeroes = { ...toSaved(fresh), teams: fresh.teams.map((team) => ({ ...team, name: team.hero === "wizard" ? "Quizmage" : team.name })) };
    const offThen = { ...withHeroes, heroes: false };
    for (const old of [withHeroes, offThen]) {
      const game = restore(fresh, JSON.parse(JSON.stringify(old)));
      expect(game.heroes).toBeUndefined();
      // Only the switch changes: the names and the cast stay as they were saved (switching on again shows them).
      expect(game.teams).toEqual(withHeroes.teams);
      // Saved again in the new meaning: off stays off over the next reload, and a host's "on" now sticks.
      expect("heroes" in toSaved(game)).toBe(false);
      expect(restore(fresh, stored(step(game, { type: "setHeroes", value: true }))).heroes).toBe(true);
    }
  });

  it("a game saved before heroes existed gets them by team order: team i → hero i % 13, colour i (thirteen teams: the thirteen heroes)", () => {
    const fresh = newGame([1], 13);
    const old = { ...toSaved(fresh), teams: withoutHeroes(fresh.teams).map((team, index) => ({ ...team, name: `Old ${String(index)}` })) };
    const game = restore(fresh, JSON.parse(JSON.stringify(old)));
    expect(game.teams.map((team) => team.name)).toEqual(old.teams.map((team) => team.name));
    expect(castOf(game.teams)).toEqual(["wizard 0", "banana-nerd 1", "banana-grump 2", "banana-goof 3", "alien 4", "duck 5", "unicorn 6", "stichy 7", "monkey 8", "rat 9", "dragon 10", "cow 11", "beaver 12"]);
  });

  it("an unknown hero falls back; a bad or duplicate colour is given anew; the game still opens", () => {
    const fresh = newGame([1], 4);
    const teams = [
      { id: "t1", name: "A", hero: "griffin", colour: 5 },
      { id: "t2", name: "B", hero: "duck", colour: 5 },
      { id: "t3", name: "C", hero: 7, colour: "1" },
      { id: "t4", name: "D", hero: "alien", colour: 40 },
    ];
    const game = restore(fresh, { ...toSaved(fresh), teams });
    expect(game).not.toBe(fresh);
    expect(castOf(game.teams)).toEqual(["wizard 5", "duck 0", "banana-nerd 1", "alien 2"]);
  });

  describe("the shootout", () => {
    const tiebreak = [tiebreakQuestion(1, 1989), tiebreakQuestion(2, null)];
    /** t1 and t2 level on first place, on the first tiebreak question's answer. */
    const shared = (): GameState => {
      const fresh = tiebreakGame([1], tiebreak);
      const level = play(fresh, { type: "setScore", roundId: "r1", teamId: "t1", value: 5 }, { type: "setScore", roundId: "r1", teamId: "t2", value: 5 });
      return step(level, { type: "jump", index: screenNames(level).indexOf("shootout-answer tb1") });
    };

    it("a reload mid-shootout lands on the same screen with the same marks; a game without marks saves none", () => {
      const fresh = tiebreakGame([1], tiebreak);
      expect(toSaved(fresh)).not.toHaveProperty("shootout");
      const marked = play(shared(), { type: "shootMark", questionId: "tb1", teamId: "t1", value: 1990.5 }, { type: "shootMark", questionId: "tb1", teamId: "t2", value: false }, { type: "next" });
      expect(toSaved(marked).shootout).toEqual({ marks: { tb1: { t1: 1990.5, t2: false } } });
      const restored = restore(fresh, stored(marked));
      expect(restored).toEqual(marked);
      expect(at(restored)).toBe("shootout-answer tb1 revealed");
    });

    it("keeps `skipped` only when exactly true", () => {
      const skipped = step(shared(), { type: "shootSkip", value: true });
      const fresh = tiebreakGame([1], tiebreak);
      expect(restore(fresh, stored(skipped)).shootout).toEqual({ marks: {}, skipped: true });
      const saved = { ...(stored(skipped) as object), shootout: { marks: {}, skipped: "true" } };
      expect(restore(fresh, saved)).not.toHaveProperty("shootout");
    });

    it("drops marks of questions the quiz no longer plays, of unknown teams and of the wrong mode; numbers are kept in range", () => {
      const fresh = tiebreakGame([1], tiebreak);
      const saved = { ...(stored(fresh) as object), shootout: { marks: { tb1: { t1: 1e15, t2: true, t9: 3, t3: "1" }, tb2: { t1: true, t2: 4 }, gone: { t1: 1 } } } };
      expect(restore(fresh, saved).shootout).toEqual({ marks: { tb1: { t1: 1e12 }, tb2: { t1: true } } });
      for (const damage of [null, 3, "x", [], { marks: [] }, { marks: { tb1: null } }]) expect(restore(fresh, { ...(stored(fresh) as object), shootout: damage })).not.toHaveProperty("shootout");
    });

    it("a game saved before the tiebreak (no shootout key) opens without marks", () => {
      const fresh = tiebreakGame([1], tiebreak);
      expect(restore(fresh, stored(newGame([1])))).not.toHaveProperty("shootout");
    });
  });
});
