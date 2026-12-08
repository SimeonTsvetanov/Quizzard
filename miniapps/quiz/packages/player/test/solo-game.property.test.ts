// Properties of a solo game over any sequence of moves (SOLO-PLAN SO-02): the score of every round scored from
// marks is its points from the marks, answers live only in a game of one team, and a saved game comes back as it was.
import fc from "fast-check";
import { type Given, soloRoundPoints } from "@simeonts/quizzard-quiz-core/play";
import { describe, expect, it } from "vitest";
import { restore, toSaved } from "../src/game/save.ts";
import { cleanScore, roundIds, roundScore } from "../src/game/scores.ts";
import { isScoredFromMarks } from "../src/game/solo.ts";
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

/** What must hold after every move. */
function assertSolo(state: GameState): void {
  if (!isSolo(state)) expect(state).not.toHaveProperty("solo");
  const team = state.teams[0]?.id ?? "";
  for (const roundId of roundIds(state)) {
    const round = QUIZ.rounds.get(roundId);
    if (!round || !isScoredFromMarks(state, roundId, QUIZ)) continue;
    const points = soloRoundPoints(round, state.solo?.answers ?? {}, state.solo?.marks ?? {}, QUIZ.rules);
    expect(roundScore(state, roundId, team)).toBe(cleanScore(points ?? Number.NaN));
  }
}

describe("solo game properties", () => {
  it("the stored score of a round scored from marks is always its points from the marks; a save comes back the same", () => {
    fc.assert(fc.property(fc.integer({ min: 1, max: 2 }), fc.array(anyStep, { minLength: 5, maxLength: 60 }).map((steps) => steps.flat()), (teams, actions) => {
      let state = soloGame(teams);
      for (const action of actions) {
        state = move(state, action);
        assertSolo(state);
      }
      const back = restore(soloGame(teams), JSON.parse(JSON.stringify(toSaved(state))), QUIZ);
      expect(back.solo).toEqual(state.solo);
      expect(back.scores).toEqual(state.scores);
    }), { numRuns: 300 });
  });
});
