// Building the game's screens with a tiebreak (TIEBREAK-PLAN §5.1): the shootout after the last round,
// its screens marked and carrying the right number, media and music from the screen kinds' flags.
import type { MediaEntry, Question, QuizFile } from "@simeonts/quizzard-quiz-core/play";
import { describe, expect, it } from "vitest";
import { buildScreens, roundStart, startAt } from "../src/game/create.ts";
import { at, newGame, quizFile, tiebreakFile, tiebreakQuestion } from "./helpers.ts";

const MEDIA: readonly MediaEntry[] = [
  { id: "song", type: "audio", mime: "audio/mpeg", name: "s.mp3", bytes: 10, seconds: 4 },
  { id: "film", type: "video", mime: "video/mp4", name: "f.mp4", bytes: 10, seconds: 3 },
  { id: "pic", type: "image", mime: "image/jpeg", name: "p.jpg", bytes: 10, width: 400, height: 300 },
];

const names = (file: QuizFile): string[] => buildScreens(file).map((screen) => [screen.screen, screen.questionId ?? screen.roundId].filter((part) => part !== undefined).join(" "));

describe("the shootout's screens", () => {
  it("no tiebreak, or none it can play: exactly today's screens", () => {
    const today = buildScreens(quizFile([2, 1]));
    const unplayable: Question = { id: "tb1", kind: "text", prompt: "Unfinished", answer: { type: "number" } };
    expect(buildScreens(tiebreakFile([2, 1], [unplayable]))).toEqual(today);
    expect(buildScreens(tiebreakFile([2, 1], []))).toEqual(today);
  });

  it("after the last round: the intro, then each played question and its answer, then the tie screen and the podium", () => {
    const file = tiebreakFile([1], [tiebreakQuestion(1, 1989), { ...tiebreakQuestion(2, 5), prompt: "" }, tiebreakQuestion(3, null)]);
    expect(names(file).slice(-8)).toEqual(["board r1", "shootout tb", "shootout-question tb1", "shootout-answer tb1", "shootout-question tb3", "shootout-answer tb3", "tie", "final"]);
  });

  it("every shootout screen is marked and carries the tiebreak's id; a Number's answer screen carries its number", () => {
    const screens = buildScreens(tiebreakFile([1], [tiebreakQuestion(1, 8848.86), tiebreakQuestion(2, null)]));
    const shootout = screens.filter((screen) => screen.shootout === true);
    expect(shootout.map((screen) => [screen.screen, screen.roundId, screen.target])).toEqual([
      ["shootout", "tb", undefined],
      ["shootout-question", "tb", undefined],
      ["shootout-answer", "tb", 8848.86],
      ["shootout-question", "tb", undefined],
      ["shootout-answer", "tb", undefined],
    ]);
    expect(shootout.map((screen) => [screen.seconds, screen.steps])).toEqual([[0, 0], [30, 0], [0, 1], [30, 0], [0, 1]]);
  });

  it("a tiebreak question with a clip and music: the question screen has them, the answer screen no media at all", () => {
    const clip = { ...tiebreakQuestion(1, 1989), media: { id: "film" }, answerMedia: { id: "pic" } };
    const song = { ...tiebreakQuestion(2, 206), media: { id: "pic" }, music: { id: "song" } };
    const file = { ...tiebreakFile([1], [clip, song]), media: MEDIA };
    const [, question1, answer1, question2, answer2] = buildScreens(file).filter((screen) => screen.shootout === true);
    expect(question1).toMatchObject({ media: "clip", clipMs: 3000, zoom: true, clipFirst: true });
    expect(question2).toMatchObject({ media: "still", zoom: true, music: "song" });
    for (const answer of [answer1, answer2]) {
      expect(answer).toBeDefined();
      for (const key of ["media", "clipMs", "zoom", "clipFirst", "music", "silent"]) expect(answer).not.toHaveProperty(key);
    }
  });
});

describe("startAt (\"Play from here\")", () => {
  it("moves a new game to a question's first screen, else a round's, else leaves it as it is", () => {
    const game = newGame([2, 1]);
    expect(at(startAt(game, "q1.2"))).toBe("question q1.2");
    expect(startAt(game, "r2").screens[startAt(game, "r2").index]?.roundId).toBe("r2");
    expect(startAt(game, "r2").index).toBe(roundStart(game, "r2"));
    expect(startAt(game, "nothing")).toBe(game);
    expect(startAt(game, undefined)).toBe(game);
  });
});
