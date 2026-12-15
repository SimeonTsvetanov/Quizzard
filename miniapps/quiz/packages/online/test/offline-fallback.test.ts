// A saved online game opened while the online host's chunk cannot be fetched (offline; the chunk is not precached until
// ON-10, docs/online/PLAN.md fence 2): the player starts without the extension (miniapp play/host-slot.ts `waitForHost`),
// so only its own `restore` reads the save. That is the game "play on with points by hand" (SPEC O8) makes of it: the
// same teams, points and bonus, no online part.
import type { QuizFile } from "@simeonts/quizzard-quiz-core/play";
import { type GameState, restore, toSaved } from "@simeonts/quizzard-quiz-player";
import { describe, expect, it } from "vitest";
import { onlineOf, savedPart } from "../src/host/index.ts";
import { gameOf, quizFile, quizOf } from "./quiz.ts";
import { type Table, started, tableOf } from "./walk.ts";

const DEFAULTS = { seconds: 10, points: { value: 1 }, questionKind: "text", answerType: "open" };
const FILE: QuizFile = quizFile([
  { id: "r1", kind: "standard", name: "r1", defaults: DEFAULTS, questions: [{ id: "q1", kind: "text", prompt: "?", answer: { type: "open", text: "Paris" } }, { id: "q2", kind: "text", prompt: "?", answer: { type: "trueFalse", correct: true }, points: { value: 2 } }] },
]);
const QUIZ = quizOf(FILE);

/** The teams on r1's score screen: the phones' answers to q1 frozen and the first team's marked right. */
function midGame(table: Table, names: readonly string[]): GameState {
  let game = started(table, FILE, names);
  game = table.move(game, { type: "jump", index: game.screens.findIndex((screen) => screen.questionId === "q1") });
  game = table.apply(game, { type: "frozen", q: "q1", by: { 1: { type: "open", text: "Paris" }, 2: { type: "open", text: "Lima" } } });
  game = table.move(game, { type: "jump", index: game.screens.findIndex((screen) => screen.screen === "score" && screen.roundId === "r1") });
  const first = game.teams[0]?.id ?? "";
  return table.apply(game, { type: "mark", q: "q1", teams: [first], right: true });
}

/** What the player stores for an online game: its own fields and the online part. */
function stored(state: GameState): Readonly<Record<string, unknown>> {
  return { ...toSaved(state), ...savedPart({ quiz: QUIZ, key: () => "k3y" }).write(state) };
}

/** The same save after "Play on with points by hand", with the online host there. */
function byHand(table: Table, saved: unknown, teams: number): GameState {
  const fresh = gameOf(FILE, teams);
  return table.apply(savedPart({ quiz: QUIZ, key: () => null }).read(restore(fresh, saved, QUIZ), saved), { type: "byHand" });
}

describe("a saved online game without the online host", () => {
  it("opens as the plain team game with its points: the game 'by hand' makes of it", () => {
    const table = tableOf(FILE);
    const game = midGame(table, ["Owls", "Cats"]);
    expect(Object.values(game.scores["r1"] ?? {})).toContain(1);
    const saved = stored(game);
    const alone = restore(gameOf(FILE, 2), saved, QUIZ);
    expect(onlineOf(alone)).toBeUndefined();
    expect(alone.teams).toEqual(game.teams);
    expect(alone.scores).toEqual(game.scores);
    expect(alone).toEqual(byHand(table, saved, 2));
  });

  it("one team: the points are kept as by hand", () => {
    const table = tableOf(FILE);
    const game = midGame(table, ["Owls"]);
    const saved = stored(game);
    const alone = restore(gameOf(FILE, 1), saved, QUIZ);
    expect(onlineOf(alone)).toBeUndefined();
    expect(alone.scores).toEqual(game.scores);
    expect(alone.scores).toEqual(byHand(table, saved, 1).scores);
  });
});
