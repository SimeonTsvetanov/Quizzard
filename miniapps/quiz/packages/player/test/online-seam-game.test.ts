// The game side of the player's seam for "Play online" (online ARCHITECTURE §2–§3, ON-04a): `isSolo` with the optional
// `online` field, and the saved games of 0.66 — written by that version's `toSaved` (fixtures/saved-0.66.json: a team
// game with a paused timer, a game played alone with answers and a mark) — opening exactly as they did.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createGame, startAt } from "../src/game/create.ts";
import { EXTENSIBLE } from "../src/game/extensible.ts";
import { restore, toSaved } from "../src/game/save.ts";
import { soloQuiz } from "../src/game/solo.ts";
import { type GameState, type Team, isSolo } from "../src/game/state.ts";
import { firstGame } from "../src/player-solo.ts";
import { quizFile } from "./helpers.ts";
import { QUIZ, soloFile } from "./solo-quiz.ts";

// Because the file is test data this suite wrote with 0.66's `toSaved`: the two keys are known to be there.
const FIXTURES = JSON.parse(readFileSync(join(import.meta.dirname, "fixtures/saved-0.66.json"), "utf8")) as { readonly team: Readonly<Record<string, unknown>>; readonly solo: Readonly<Record<string, unknown>> };

const teamName = (n: number): string => `Team ${String(n)}`;
const TEAM_FILE = quizFile([2, 1]);
const TEAM_QUIZ = soloQuiz(TEAM_FILE.quiz, "en");
const freshTeams = (): GameState => createGame(TEAM_FILE, { teamName });
const freshSolo = (): GameState => createGame(soloFile(), { teamName });
const ONLINE = { v: 1, pin: "482913", sheets: { t1: { answers: {}, marks: {} } } };

function teams(count: number): readonly Team[] {
  return Array.from({ length: count }, (_, index) => ({ id: `t${String(index + 1)}`, name: teamName(index + 1), hero: "wizard", colour: index }));
}

describe("isSolo with the online field", () => {
  it("is the hosted build's (the tests run without the exported page's define)", () => {
    expect(EXTENSIBLE).toBe(true);
  });

  it.each([
    [1, false, true],
    [1, true, false],
    [2, false, false],
    [2, true, false],
    [12, false, false],
    [0, false, false],
  ])("%i team(s), online %s → %s", (count, isOnline, expected) => {
    const state: Pick<GameState, "teams" | "online"> = isOnline ? { teams: teams(count), online: { v: 1 } } : { teams: teams(count) };
    expect(isSolo(state)).toBe(expected);
  });

  it("still takes `{ teams }` alone and a whole game", () => {
    expect(isSolo({ teams: teams(1) })).toBe(true);
    expect(isSolo(freshSolo())).toBe(true);
    expect(isSolo({ ...freshSolo(), online: { v: 1 } })).toBe(false);
  });
});

describe("a saved game of 0.66", () => {
  it("a team game restores to the same saved game, with no online key", () => {
    const restored = restore(freshTeams(), FIXTURES.team, TEAM_QUIZ);
    expect(toSaved(restored)).toEqual(FIXTURES.team);
    expect("online" in restored).toBe(false);
    expect("online" in toSaved(restored)).toBe(false);
    expect(restored).toMatchObject({ index: 11, scores: { r1: { t2: 2, t3: 1 } }, timer: { status: "paused", leftMs: 7000 } });
  });

  it("a game played alone restores to the same saved game, still played alone", () => {
    const restored = restore(freshSolo(), FIXTURES.solo, QUIZ);
    expect(toSaved(restored)).toEqual(FIXTURES.solo);
    expect(isSolo(restored)).toBe(true);
    expect(restored.solo).toMatchObject({ answers: { q4: { type: "open", text: "Paris" } }, marks: { q4: true } });
    expect("online" in restored).toBe(false);
  });

  it("opens in the player without an extension as restore + startAt", () => {
    expect(firstGame(freshTeams(), () => FIXTURES.team, TEAM_QUIZ, {})).toEqual(startAt(restore(freshTeams(), FIXTURES.team, TEAM_QUIZ), undefined, TEAM_QUIZ));
    expect(firstGame(freshSolo(), () => FIXTURES.solo, QUIZ, {})).toEqual(startAt(restore(freshSolo(), FIXTURES.solo, QUIZ), undefined, QUIZ));
  });
});

describe("a saved game with an online key and no extension", () => {
  it("restores to the team game it holds: the key is dropped", () => {
    const restored = firstGame(freshTeams(), () => ({ ...FIXTURES.team, online: ONLINE }), TEAM_QUIZ, {});
    expect("online" in restored).toBe(false);
    expect(restored).toEqual(firstGame(freshTeams(), () => FIXTURES.team, TEAM_QUIZ, {}));
  });

  it("restores a one-team save to a game played alone", () => {
    const restored = firstGame(freshSolo(), () => ({ ...FIXTURES.solo, online: ONLINE }), QUIZ, {});
    expect("online" in restored).toBe(false);
    expect(isSolo(restored)).toBe(true);
    expect(restored).toEqual(firstGame(freshSolo(), () => FIXTURES.solo, QUIZ, {}));
  });

  it("is read back by an extension's saved part, which gets the whole stored value", () => {
    const stored = { ...FIXTURES.team, online: ONLINE };
    const seen: unknown[] = [];
    const extension = { saved: { write: () => ({}), read: (state: GameState, saved: unknown): GameState => { seen.push(saved); return { ...state, online: { v: 1 } }; } } };
    const restored = firstGame(freshTeams(), () => stored, TEAM_QUIZ, { extension });
    expect(seen).toEqual([stored]);
    expect(restored.online).toEqual({ v: 1 });
  });
});
