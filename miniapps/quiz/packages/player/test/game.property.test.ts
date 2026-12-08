// Properties of the game's reducer over any sequence of moves (SPEC §6, AC9): the game never leaves
// its list of screens, back undoes next, the totals are the sums of what was entered, a saved game
// comes back as it was, and no move ever changes the game it was given.
import fc from "fast-check";
import { MAX_TEAMS } from "@simeonts/quizzard-quiz-core/play";
import { describe, expect, it } from "vitest";
import { isTeamColour } from "../src/game/cast.ts";
import { HERO_IDS, isHeroId } from "../src/mascots.ts";
import { createGame } from "../src/game/create.ts";
import { restingTimer, restore, toSaved } from "../src/game/save.ts";
import { finalStandings, roundIds, roundScore, roundsTotal, standings, total } from "../src/game/scores.ts";
import { GAME_MIN_TEAMS, MAX_SCORE, type GameAction, type GameState } from "../src/game/state.ts";
import { step } from "../src/game/step.ts";
import { finalStandingsOf, shootoutOutcome } from "../src/game/shootout.ts";
import { deepFreeze, quizFile, tiebreakFile, tiebreakQuestion } from "./helpers.ts";

const teamId = fc.integer({ min: 1, max: 14 }).map((n) => `t${String(n)}`);
const roundId = fc.integer({ min: 1, max: 4 }).map((n) => `r${String(n)}`);
const simple = (type: "next" | "back" | "reveal" | "timerStart" | "timerPause" | "timerToggle" | "timerReset" | "restart"): fc.Arbitrary<GameAction> => fc.constant({ type });

/** Any move, valid or not: unknown teams and rounds, wild numbers, huge ticks. */
const anyAction: fc.Arbitrary<GameAction> = fc.oneof(
  { weight: 6, arbitrary: simple("next") },
  { weight: 3, arbitrary: simple("back") },
  simple("reveal"), simple("timerStart"), simple("timerPause"), simple("timerToggle"), simple("timerReset"),
  { weight: 1, arbitrary: simple("restart") },
  fc.record({ type: fc.constant("jump" as const), index: fc.oneof(fc.integer({ min: -3, max: 60 }), fc.double()) }),
  { weight: 4, arbitrary: fc.record({ type: fc.constant("tick" as const), ms: fc.oneof(fc.integer({ min: -10, max: 20_000 }), fc.double()) }) },
  fc.record({ type: fc.constant("setTeamName" as const), teamId, name: fc.string({ maxLength: 60 }) }),
  // `hero` as the host's window draws it, left out (an older host build), or anything a hand-made message may carry.
  fc.record({ type: fc.constant("addTeam" as const), name: fc.string({ maxLength: 12 }), hero: fc.oneof(fc.constantFrom(...HERO_IDS), fc.string({ maxLength: 12 }), fc.constant("__proto__")) }, { requiredKeys: ["type", "name"] }),
  fc.record({ type: fc.constant("removeTeam" as const), teamId }),
  { weight: 4, arbitrary: fc.record({ type: fc.constant("setScore" as const), roundId, teamId, value: fc.oneof(fc.integer({ min: -5, max: 1200 }), fc.double()) }) },
  fc.record({ type: fc.constant("addBonus" as const), teamId, by: fc.oneof(fc.integer({ min: -3, max: 3 }), fc.double()) }),
  fc.record({ type: fc.constant("pickWinner" as const), teamId: fc.option(teamId, { nil: null }) }),
  fc.record({ type: fc.constant("setAuto" as const), value: fc.boolean() }),
  fc.record({ type: fc.constant("setHero" as const), teamId, hero: fc.oneof(fc.constantFrom(...HERO_IDS), fc.string({ maxLength: 12 })) }),
  fc.record({ type: fc.constant("setHeroes" as const), value: fc.boolean(), teamName: fc.constantFrom("Team {{n}}", "Отбор {{n}}", "", "{{n}}") }, { requiredKeys: ["type", "value"] }),
  // Tiebreak marks: questions of the shootout and others, numbers wild or not, right/wrong, clearing.
  { weight: 4, arbitrary: fc.record({ type: fc.constant("shootMark" as const), questionId: fc.constantFrom("tb1", "tb2", "tb3", "q1.1", "nope"), teamId, value: fc.oneof(fc.integer({ min: -5, max: 30 }), fc.double(), fc.boolean(), fc.constant(null)) }) },
  fc.record({ type: fc.constant("shootSkip" as const), value: fc.boolean() }),
);

/** A tiebreak of 0–3 questions, each a Number (right number 10) or right/wrong; or none. */
const anyTiebreak = fc.option(fc.array(fc.boolean(), { maxLength: 3 }).map((kinds) => kinds.map((isNumber, index) => tiebreakQuestion(index + 1, isNumber ? 10 : null))), { nil: undefined });

/** A new game of 1–3 rounds with 0–4 questions each, 2–6 teams and maybe a tiebreak, frozen. */
const anyGame = fc.record({ shape: fc.array(fc.integer({ min: 0, max: 4 }), { minLength: 1, maxLength: 3 }), teams: fc.integer({ min: 2, max: 6 }), tiebreak: anyTiebreak })
  .map(({ shape, teams, tiebreak }) => deepFreeze(createGame(tiebreak === undefined ? quizFile(shape, teams) : tiebreakFile(shape, tiebreak, teams), { teamName: (n) => `Team ${String(n)}` })));

const actions = fc.array(anyAction, { maxLength: 60 });

/** Plays the moves on a frozen game; every state on the way is frozen too, so a mutation would throw. */
function run(game: GameState, moves: readonly GameAction[]): GameState {
  return moves.reduce((state, action) => deepFreeze(step(state, action)), game);
}

/** What must hold for every game, whatever was done to it. */
function assertSound(state: GameState): void {
  const screen = state.screens[state.index];
  expect(Number.isInteger(state.index) && state.index >= 0 && state.index < state.screens.length).toBe(true);
  expect(screen).toBeDefined();
  expect(state.step).toBeGreaterThanOrEqual(0);
  expect(state.step).toBeLessThanOrEqual(screen?.steps ?? 0);
  expect(state.teams.length).toBeGreaterThanOrEqual(GAME_MIN_TEAMS);
  expect(state.teams.length).toBeLessThanOrEqual(MAX_TEAMS);
  expect(new Set(state.teams.map((team) => team.id)).size).toBe(state.teams.length);
  // Every team has a hero and a colour of its own.
  expect(state.teams.every((team) => isHeroId(team.hero) && isTeamColour(team.colour))).toBe(true);
  expect(new Set(state.teams.map((team) => team.colour)).size).toBe(state.teams.length);
  expect([undefined, true]).toContain(state.heroes);
  expect(state.timer.totalMs).toBe((screen?.seconds ?? 0) * 1000);
  expect(state.timer.leftMs).toBeGreaterThanOrEqual(0);
  expect(state.timer.leftMs).toBeLessThanOrEqual(state.timer.totalMs);
  if (state.timer.totalMs === 0) expect(state.timer.status).toBe("idle");
  expect(state.winner === null || state.teams.some((team) => team.id === state.winner)).toBe(true);
  assertShootout(state);
}

/** The shootout's marks are a contender's, of a question it plays, in its mode; its winner is a contender. */
function assertShootout(state: GameState): void {
  const { shootout } = state;
  if (shootout !== undefined) expect(Object.keys(shootout.marks).length > 0 || shootout.skipped === true).toBe(true);
  const ids = new Set(state.teams.map((team) => team.id));
  for (const [questionId, marks] of Object.entries(shootout?.marks ?? {})) {
    const screen = state.screens.find((one) => one.shootout === true && one.questionId === questionId && one.steps > 0);
    expect(screen).toBeDefined();
    for (const [teamId, mark] of Object.entries(marks)) {
      expect(ids.has(teamId)).toBe(true);
      expect(screen?.target === undefined ? typeof mark === "boolean" : mark === false || (typeof mark === "number" && Math.abs(mark) <= 1e12)).toBe(true);
    }
  }
  const outcome = shootoutOutcome(state);
  expect(outcome.winner === null || outcome.contenders.includes(outcome.winner)).toBe(true);
  expect(outcome.alive.every((teamId) => outcome.contenders.includes(teamId))).toBe(true);
}

describe("game properties", () => {
  it("the position never leaves the list and the game stays sound after any moves", () => {
    fc.assert(fc.property(anyGame, actions, (game, moves) => {
      let state = game;
      for (const action of moves) {
        state = deepFreeze(step(state, action));
        assertSound(state);
      }
    }), { numRuns: 300 });
  });

  it("no move changes the game it was given (inputs are frozen) and the list of screens is never replaced", () => {
    fc.assert(fc.property(anyGame, actions, (game, moves) => {
      expect(run(game, moves).screens).toBe(game.screens);
    }));
  });

  it("back is the inverse of next: wherever next moved, back returns to the same screen and reveal", () => {
    fc.assert(fc.property(anyGame, actions, (game, moves) => {
      const state = run(game, moves);
      const next = step(state, { type: "next" });
      if (next === state) return;
      const back = step(next, { type: "back" });
      expect([back.index, back.step]).toEqual([state.index, state.step]);
    }), { numRuns: 300 });
  });

  it("next is the inverse of back: wherever back moved, next returns to the same screen and reveal", () => {
    fc.assert(fc.property(anyGame, actions, (game, moves) => {
      const state = run(game, moves);
      const back = step(state, { type: "back" });
      if (back === state) return;
      const next = step(back, { type: "next" });
      expect([next.index, next.step]).toEqual([state.index, state.step]);
    }), { numRuns: 300 });
  });

  it("next from the title reaches the podium in a bounded number of moves, and back returns to the title", () => {
    fc.assert(fc.property(anyGame, (game) => {
      const bound = game.screens.length * 2 + 1;
      let state = game;
      for (let n = 0; n < bound; n += 1) state = step(state, { type: "next" });
      expect(state.index).toBe(state.screens.length - 1);
      for (let n = 0; n < bound; n += 1) state = step(state, { type: "back" });
      expect([state.index, state.step]).toEqual([0, 0]);
    }));
  });

  it("scores sum: a team's total is its rounds plus its tiebreak points, each score inside 0–999 in halves", () => {
    fc.assert(fc.property(anyGame, actions, (game, moves) => {
      const state = run(game, moves);
      const rounds = roundIds(state);
      for (const team of state.teams) {
        const perRound = rounds.map((id) => roundScore(state, id, team.id));
        for (const points of perRound) {
          expect(points).toBeGreaterThanOrEqual(0);
          expect(points).toBeLessThanOrEqual(MAX_SCORE);
          expect(Number.isInteger(points * 2)).toBe(true);
        }
        const sum = perRound.reduce((a, b) => a + b, 0);
        expect(roundsTotal(state, team.id)).toBe(sum);
        expect(total(state, team.id)).toBe(sum + (state.bonus[team.id] ?? 0));
      }
      // Only rounds and teams of the game hold points.
      expect(Object.keys(state.scores).every((id) => rounds.includes(id))).toBe(true);
      const ids = new Set(state.teams.map((team) => team.id));
      expect(Object.values(state.scores).flatMap((round) => Object.keys(round)).every((id) => ids.has(id))).toBe(true);
    }), { numRuns: 300 });
  });

  it("standings list every team once, from most points to fewest, places from 1 without a gap after ties", () => {
    fc.assert(fc.property(anyGame, actions, (game, moves) => {
      const state = run(game, moves);
      for (const lines of [standings(state), finalStandings(state), finalStandingsOf(state), ...roundIds(state).map((id) => standings(state, id))]) {
        expect(lines.map((line) => line.team.id).sort()).toEqual(state.teams.map((team) => team.id).sort());
        expect(lines[0]?.rank).toBe(1);
        lines.forEach((line, index) => {
          const before = lines[index - 1];
          if (!before) return;
          expect(line.total).toBeLessThanOrEqual(before.total);
          expect(line.rank).toBeGreaterThanOrEqual(before.rank);
          expect(line.rank).toBeLessThanOrEqual(index + 1);
        });
      }
    }));
  });

  it("a saved state restores: through JSON and back it is the same game, its timer at rest", () => {
    fc.assert(fc.property(anyGame, actions, (game, moves) => {
      const state = run(game, moves);
      const restored = restore(game, JSON.parse(JSON.stringify(toSaved(state))));
      expect(restored).toEqual({ ...state, timer: restingTimer(state.timer) });
      assertSound(restored);
    }), { numRuns: 300 });
  });

  it("restore never throws and always gives a sound game, whatever storage holds", () => {
    fc.assert(fc.property(anyGame, fc.jsonValue(), (game, value) => {
      assertSound(restore(game, value));
    }));
    fc.assert(fc.property(anyGame, actions, fc.dictionary(fc.constantFrom("index", "step", "teams", "nextTeam", "scores", "bonus", "winner", "auto", "heroes", "shootout", "timer"), fc.jsonValue()), (game, moves, damage) => {
      const saved = { ...(JSON.parse(JSON.stringify(toSaved(run(game, moves)))) as object), ...damage };
      assertSound(restore(game, saved));
    }));
  });

  it("in a shootout (2–4 teams level on first place) any marks and skips keep the game sound; next, back and the podium agree", () => {
    const sharedGame = fc.record({ teams: fc.integer({ min: 2, max: 6 }), level: fc.integer({ min: 2, max: 4 }), tiebreak: fc.array(fc.boolean(), { minLength: 1, maxLength: 3 }) }).map(({ teams, level, tiebreak }) => {
      const file = tiebreakFile([1], tiebreak.map((isNumber, index) => tiebreakQuestion(index + 1, isNumber ? 10 : null)), teams);
      const game = createGame(file, { teamName: (n) => `Team ${String(n)}` });
      const scored = Array.from({ length: Math.min(level, teams) }, (_, index) => index).reduce((state, index) => step(state, { type: "setScore", roundId: "r1", teamId: `t${String(index + 1)}`, value: 5 }), game);
      return deepFreeze(step(scored, { type: "jump", index: scored.screens.findIndex((screen) => screen.shootout === true) }));
    });
    const moves = fc.array(fc.oneof({ weight: 6, arbitrary: anyAction.filter((action) => action.type === "shootMark") }, { weight: 3, arbitrary: simple("next") }, simple("back"), fc.record({ type: fc.constant("shootSkip" as const), value: fc.boolean() })), { maxLength: 40 });
    fc.assert(fc.property(sharedGame, moves, (game, list) => {
      const state = run(game, list);
      assertSound(state);
      const next = step(state, { type: "next" });
      if (next !== state) expect([step(next, { type: "back" }).index, step(next, { type: "back" }).step]).toEqual([state.index, state.step]);
      const lines = finalStandingsOf(state);
      expect(lines[0]?.rank).toBe(1);
      const { winner } = shootoutOutcome(state);
      if (winner !== null) expect(lines.filter((line) => line.rank === 1).map((line) => line.team.id)).toEqual([winner]);
      expect(restore(game, JSON.parse(JSON.stringify(toSaved(state))))).toEqual({ ...state, timer: restingTimer(state.timer) });
    }), { numRuns: 300 });
  });
});
