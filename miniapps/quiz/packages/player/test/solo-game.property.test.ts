// Properties of a solo game over any sequence of moves (SOLO-PLAN SO-02; code review 2026-12-08): the score of every
// round scored from marks is its points from the marks once its score screen is reached and nothing before, a final
// answer never changes, a round's marks never change once its score screen is left (second review), answers live only
// in a game of one team, and a saved game comes back as it was.
import fc from "fast-check";
import { type Given, soloRoundPoints } from "@simeonts/quizzard-quiz-core/play";
import { describe, expect, it } from "vitest";
import { restore, toSaved } from "../src/game/save.ts";
import { cleanScore, roundIds, roundScore } from "../src/game/scores.ts";
import { answerOf, isScoredFromMarks, markOf } from "../src/game/solo.ts";
import { type GameAction, type GameState, isSolo } from "../src/game/state.ts";
import { screenNames } from "./helpers.ts";
import { QUIZ, move, soloGame } from "./solo-quiz.ts";

const questionId = fc.constantFrom("q1", "q2", "q3", "q4", "q5", "d1", "d2", "d5", "p1", "tb1", "nope");
const text = fc.oneof(fc.constantFrom("Paris", " paris ", "42", "42.0", "Lyon", "", "  "), fc.string({ maxLength: 8 }));
const GIVEN = {
  choice: fc.subarray(["a", "b", "c", "zz"]).map((picked): Given => ({ type: "choice", picked })),
  trueFalse: fc.boolean().map((value): Given => ({ type: "trueFalse", value })),
  open: text.map((typed): Given => ({ type: "open", text: typed })),
  number: text.map((typed): Given => ({ type: "number", text: typed })),
  digit: fc.integer({ min: -1, max: 10 }).map((digit): Given => ({ type: "digit", digit })),
};
/** Any answer: of any type, or none. */
const given: fc.Arbitrary<Given | null> = fc.oneof(fc.constant(null), ...Object.values(GIVEN));
/** An answer of the question's own type, mostly; sometimes any other. */
const givenFor = (id: string): fc.Arbitrary<Given | null> => {
  const type = QUIZ.questions.get(id)?.question.answer.type;
  const own = type !== undefined && type in GIVEN ? GIVEN[type as keyof typeof GIVEN] : given;
  return fc.oneof({ weight: 4, arbitrary: own }, given);
};

const NAMES = screenNames(soloGame());
/** A jump to a screen by its name ("question q1"); a name not in the game jumps to the title. */
const jumpTo = (name: string): GameAction => ({ type: "jump", index: Math.max(0, NAMES.indexOf(name)) });

/** Moves of a solo game, valid or not, with the moves around them. */
const anyAction: fc.Arbitrary<GameAction> = fc.oneof(
  { weight: 5, arbitrary: fc.constant<GameAction>({ type: "next" }) },
  { weight: 2, arbitrary: fc.constant<GameAction>({ type: "back" }) },
  { weight: 3, arbitrary: fc.integer({ min: 0, max: 45 }).map((index): GameAction => ({ type: "jump", index })) },
  { weight: 2, arbitrary: fc.integer({ min: 0, max: 15_000 }).map((ms): GameAction => ({ type: "tick", ms })) },
  fc.constant<GameAction>({ type: "timerStart" }),
  { weight: 8, arbitrary: fc.record({ type: fc.constant("soloAnswer" as const), questionId, given }) },
  { weight: 4, arbitrary: fc.record({ type: fc.constant("soloMark" as const), questionId, right: fc.boolean() }) },
  { weight: 2, arbitrary: fc.record({ type: fc.constant("setScore" as const), roundId: fc.constantFrom("r1", "r2", "r3"), teamId: fc.constant("t1"), value: fc.integer({ min: 0, max: 20 }) }) },
  fc.constant<GameAction>({ type: "addTeam", name: "Friends" }),
  fc.constant<GameAction>({ type: "removeTeam", teamId: "t2" }),
  fc.constant<GameAction>({ type: "playAlone" }),
  fc.constant<GameAction>({ type: "restart" }),
);

/** Mostly an answer on its question's screen or a mark on its round's score screen, so most of them count. */
const anyStep: fc.Arbitrary<readonly GameAction[]> = fc.oneof(
  { weight: 3, arbitrary: anyAction.map((action) => [action]) },
  { weight: 4, arbitrary: questionId.chain((id) => givenFor(id).map((answer): GameAction[] => [jumpTo(`question ${id}`), { type: "soloAnswer", questionId: id, given: answer }])) },
  { weight: 2, arbitrary: fc.tuple(questionId, fc.boolean()).map(([id, right]): GameAction[] => [jumpTo(`score ${id.startsWith("d") ? "r2" : "r1"}`), { type: "soloMark", questionId: id, right }]) },
);

/** The rounds whose score screen a game has reached since it was last a new solo game; `null` = not tracked (a team came or went). */
type Reached = Set<string> | null;

/** What must hold after every move: the points of a round scored from marks once counted, none before; final answers stay. */
function assertSolo(before: GameState, state: GameState, action: GameAction, reached: Reached): void {
  if (!isSolo(state)) expect(state).not.toHaveProperty("solo");
  const team = state.teams[0]?.id ?? "";
  for (const roundId of roundIds(state)) {
    const round = QUIZ.rounds.get(roundId);
    if (!round || !isScoredFromMarks(state, roundId, QUIZ)) continue;
    const isCounted = state.index >= NAMES.indexOf(`score ${roundId}`);
    if (isCounted) reached?.add(roundId);
    const points = soloRoundPoints(round, state.solo?.answers ?? {}, state.solo?.marks ?? {}, QUIZ.rules);
    if (isCounted) expect(roundScore(state, roundId, team)).toBe(cleanScore(points ?? Number.NaN));
    else if (reached?.has(roundId) === false) expect(state.scores[roundId]?.[team]).toBeUndefined();
  }
  // "Start the game again" clears every answer; a team coming or going ends the solo game.
  if (!isSolo(state) || !isSolo(before) || action.type === "restart") return;
  for (const id of before.solo?.locked ?? []) {
    expect(state.solo?.locked).toContain(id);
    expect(answerOf(state, id)).toEqual(answerOf(before, id));
  }
  for (const roundId of before.solo?.closed ?? []) {
    expect(state.solo?.closed).toContain(roundId);
    for (const question of QUIZ.rounds.get(roundId)?.questions ?? []) expect(markOf(state, question.id)).toBe(markOf(before, question.id));
  }
  // A round whose score screen was left is closed; points typed in a solo game keep their round by hand.
  for (const roundId of roundIds(state)) if (isScoredFromMarks(state, roundId, QUIZ) && state.index > NAMES.indexOf(`score ${roundId}`)) expect(state.solo?.closed).toContain(roundId);
  if (action.type === "setScore" && state !== before) expect(state.solo?.byHand).toContain(action.roundId);
}

describe("solo game properties", () => {
  it("a round's score is its points from the marks from its score screen on, nothing before; a final answer never changes; a save comes back the same", () => {
    fc.assert(fc.property(fc.integer({ min: 1, max: 2 }), fc.array(anyStep, { minLength: 5, maxLength: 60 }).map((steps) => steps.flat()), (teams, actions) => {
      let state = soloGame(teams);
      let reached: Reached = teams === 1 ? new Set() : null;
      for (const action of actions) {
        const before = state;
        state = move(state, action);
        if (state.teams.length !== before.teams.length) reached = null;
        if (action.type === "restart" && isSolo(state)) reached = new Set();
        assertSolo(before, state, action, reached);
      }
      const back = restore(soloGame(teams), JSON.parse(JSON.stringify(toSaved(state))), QUIZ);
      expect(back.solo).toEqual(state.solo);
      expect(back.scores).toEqual(state.scores);
    }), { numRuns: 300 });
  });
});
