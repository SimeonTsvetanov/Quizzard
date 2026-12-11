// TIEBREAK-PLAN §1.2-1.4: the tiebreak round — added once with three Number questions, kept apart from the
// played rounds by the ops (never counted, moved, copied or passed), and kept single and last by
// `normalizeTiebreak` without losing a question.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import * as core from "../src/index.ts";
import * as play from "../src/play.ts";
import { NOW, deepFreeze, sampleQuiz, testEnv } from "./helpers.ts";

const NAME = "Tiebreak";

/** A frozen quiz of rounds `x2` (2 questions) and `x5` (1 question), then a tiebreak; its own ids source. */
function withTiebreak(): { quiz: core.Quiz; env: core.Env } {
  const env = testEnv();
  const quiz = deepFreeze(core.addTiebreak(sampleQuiz([2, 1], env), NAME, env));
  return { quiz, env };
}

function tiebreak(quiz: core.Quiz): core.Round {
  const round = core.tiebreakOf(quiz);
  if (!round) throw new Error("no tiebreak");
  return round;
}

const kinds = (quiz: core.Quiz): string[] => quiz.rounds.map((round) => round.kind);
const ids = (quiz: core.Quiz): string[] => quiz.rounds.map((round) => round.id);

/** A tiebreak round of the given questions, for the pure helpers. */
function roundOf(questions: readonly core.Question[]): core.Round {
  return { id: "t", kind: core.TIEBREAK_KIND, name: NAME, defaults: { seconds: 30, points: { value: 1 }, questionKind: "text", answerType: "open" }, questions };
}

describe("the round kind", () => {
  it("is registered last, apart, with at least one question, new ones a Number, and no screens in the round flow", () => {
    const kind = core.createRegistries().rounds.get(core.TIEBREAK_KIND);
    expect(kind).toMatchObject({ apart: true, minQuestions: 1, newAnswerType: "number" });
    expect(kind?.shape).toBeUndefined();
    expect(core.screensOf(roundOf([]))).toEqual([]);
    expect(core.createRegistries().rounds.list().at(-1)?.id).toBe(core.TIEBREAK_KIND);
  });

  it("the player reaches the helpers without the creator's modules", () => {
    expect(play.tiebreakOf).toBe(core.tiebreakOf);
    expect(play.playedRounds).toBe(core.playedRounds);
    expect(play.shootoutPlaces).toBe(core.shootoutPlaces);
    expect(play.SHOOTOUT_SCREENS).toEqual({ intro: "shootout", question: "shootout-question", answer: "shootout-answer" });
  });
});

describe("addTiebreak and removeTiebreak", () => {
  it("adds one at the end: three text questions of type Number, 30 s, round defaults Open for older apps", () => {
    const { quiz } = withTiebreak();
    const round = tiebreak(quiz);
    expect(quiz.rounds.at(-1)).toBe(round);
    expect(round).toMatchObject({ kind: "tiebreak", name: NAME, defaults: { seconds: 30, points: { value: 1 }, questionKind: "text", answerType: "open" } });
    expect(round.rules).toBeUndefined();
    expect(round.questions.map((question) => [question.kind, question.answer])).toEqual(Array.from({ length: core.TIEBREAK_START }, () => ["text", { type: "number" }]));
  });

  it("adds it only once, cuts the name and keeps the input", () => {
    const { quiz, env } = withTiebreak();
    expect(core.addTiebreak(quiz, "Again", env)).toBe(quiz);
    const long = core.addTiebreak(deepFreeze(core.createQuiz({ name: "Q", language: "en", now: NOW })), "N".repeat(500), testEnv());
    expect(long.rounds[0]?.name).toHaveLength(core.ROUND_NAME_MAX);
  });

  it("a question added without a choice is a Number; a choice still wins", () => {
    const { quiz, env } = withTiebreak();
    const roundId = tiebreak(quiz).id;
    const added = tiebreak(core.addQuestion(quiz, roundId, {}, env)).questions.at(-1);
    expect(added?.answer).toEqual({ type: "number" });
    const chosen = tiebreak(core.addQuestion(quiz, roundId, { answerType: "choice" }, env)).questions.at(-1);
    expect(chosen?.answer.type).toBe("choice");
    const played = core.addQuestion(quiz, "x2", {}, env).rounds[0]?.questions.at(-1);
    expect(played?.answer.type).toBe("open");
  });

  it("removes it with its questions; the same quiz when there is none", () => {
    const { quiz } = withTiebreak();
    const removed = core.removeTiebreak(quiz);
    expect(kinds(removed)).toEqual(["standard", "standard"]);
    expect(core.removeTiebreak(removed)).toBe(removed);
  });
});

describe("the ops keep it apart and last", () => {
  it("a new round goes before it and copies the last PLAYED free round's defaults", () => {
    const { quiz: start, env } = withTiebreak();
    const quiz = core.setRoundDefaults(start, "x5", { seconds: 45 });
    const next = core.addRound(quiz, "Round 3", env);
    expect(kinds(next)).toEqual(["standard", "standard", "standard", "tiebreak"]);
    expect(next.rounds[2]?.defaults).toEqual(quiz.rounds[1]?.defaults);
    expect(next.rounds[2]?.defaults.seconds).toBe(45);
  });

  it("a round of a kind goes before it; a second tiebreak is never added that way", () => {
    const { quiz, env } = withTiebreak();
    const standard = core.addRoundOfKind(quiz, { kind: "standard", name: "Std", rules: "Go" }, env);
    expect(standard.rounds.map((round) => [round.kind, round.name])).toEqual([["standard", "Round 1"], ["standard", "Round 2"], ["standard", "Std"], ["tiebreak", NAME]]);
    expect(standard.rounds[2]?.rules).toBe("Go");
    expect(kinds(core.addRoundOfKind(quiz, { kind: "safe", name: "Safe" }, env))).toEqual(["standard", "standard", "safe", "tiebreak"]);
    expect(core.addRoundOfKind(quiz, { kind: "tiebreak", name: "Two" }, env)).toBe(quiz);
  });

  it("insertRound puts a round at the end when there is no tiebreak", () => {
    const quiz = sampleQuiz([1]);
    const round = { ...roundOf([]), id: "new", kind: "standard" };
    expect(ids(core.insertRound(quiz, round))).toEqual(["x2", "new"]);
  });

  it("moveRound: the tiebreak never moves, and no round moves past it", () => {
    const { quiz } = withTiebreak();
    const tiebreakId = tiebreak(quiz).id;
    expect(core.moveRound(quiz, tiebreakId, 0)).toBe(quiz);
    expect(ids(core.moveRound(quiz, "x2", 99))).toEqual(["x5", "x2", tiebreakId]);
    expect(ids(core.moveRound(quiz, "x2", 2))).toEqual(["x5", "x2", tiebreakId]);
    expect(ids(core.moveRound(quiz, "x5", 0))).toEqual(["x5", "x2", tiebreakId]);
    expect(ids(core.moveRound(quiz, "x5", -4))).toEqual(["x5", "x2", tiebreakId]);
  });

  it("duplicateRound: refused for the tiebreak; another round's copy lands before it", () => {
    const { quiz } = withTiebreak();
    expect(core.duplicateRound(quiz, tiebreak(quiz).id, testEnv("d"))).toBe(quiz);
    expect(kinds(core.duplicateRound(quiz, "x5", testEnv("d")))).toEqual(["standard", "standard", "standard", "tiebreak"]);
    expect(ids(core.duplicateRound(quiz, "x5", testEnv("d"))).at(-1)).toBe(tiebreak(quiz).id);
  });

  it("canAddRound and totals count the played rounds only", () => {
    const { quiz } = withTiebreak();
    expect(core.totals(quiz)).toEqual(core.totals(core.removeTiebreak(quiz)));
    expect(core.totals(quiz)).toMatchObject({ rounds: 2, questions: 3 });
    const env = testEnv("f");
    let full = core.createQuiz({ name: "Full", language: "en", now: NOW }, env);
    for (let n = 0; n < core.MAX_ROUNDS - 1; n += 1) full = core.addRound(full, "R", env);
    full = core.addTiebreak(full, NAME, env);
    expect(core.canAddRound(full)).toBe(true);
    full = core.addRound(full, "Last", env);
    expect(full.rounds).toHaveLength(core.MAX_ROUNDS + 1);
    expect(full.rounds.at(-1)?.kind).toBe("tiebreak");
    expect(core.canAddRound(full)).toBe(false);
    expect(core.addRound(full, "Too many", env)).toBe(full);
  });

  it("duplicateQuiz copies it with new ids", () => {
    const { quiz } = withTiebreak();
    const copy = core.duplicateQuiz(quiz, { name: "Copy", now: NOW }, testEnv("c"));
    expect(kinds(copy)).toEqual(kinds(quiz));
    expect(tiebreak(copy).questions).toHaveLength(core.TIEBREAK_START);
    expect(tiebreak(copy).id).not.toBe(tiebreak(quiz).id);
  });
});

describe("minQuestions: the tiebreak keeps its last question", () => {
  it("delete and move out stop at one question; moving in and within are free", () => {
    const { quiz: start } = withTiebreak();
    const [first, second, third] = tiebreak(start).questions.map((question) => question.id);
    let quiz = core.deleteQuestion(core.deleteQuestion(start, first ?? ""), second ?? "");
    expect(tiebreak(quiz).questions.map((question) => question.id)).toEqual([third]);
    expect(core.canRemoveQuestion(tiebreak(quiz))).toBe(false);
    expect(core.deleteQuestion(quiz, third ?? "")).toBe(quiz);
    expect(core.moveQuestion(quiz, third ?? "", "x2")).toBe(quiz);
    quiz = core.moveQuestion(quiz, "x3", tiebreak(quiz).id, 0);
    expect(tiebreak(quiz).questions.map((question) => question.id)).toEqual(["x3", third]);
    expect(core.canRemoveQuestion(tiebreak(quiz))).toBe(true);
    quiz = core.moveQuestion(quiz, "x3", tiebreak(quiz).id, 1);
    expect(tiebreak(quiz).questions.map((question) => question.id)).toEqual([third, "x3"]);
  });

  it("a standard round still gives up its last question", () => {
    const quiz = sampleQuiz([1]);
    expect(core.canRemoveQuestion(quiz.rounds[0] ?? roundOf([]))).toBe(true);
    expect(core.deleteQuestion(quiz, "x3").rounds[0]?.questions).toEqual([]);
  });
});

describe("the shootout's questions and screens", () => {
  const question = (id: string, prompt: string, answer: core.Answer): core.Question => ({ id, kind: "text", prompt, answer });
  const round = roundOf([
    question("a", "In what year?", { type: "number", value: 1989 }),
    question("b", "  ", { type: "number", value: 7 }),
    question("c", "How many?", { type: "number" }),
    question("d", "Who?", { type: "open", text: "Ada" }),
    question("e", "How far?", { type: "number", value: -3.5, unit: "km" }),
  ]);

  it("plays only questions with a text and, as a Number, the number", () => {
    expect(core.shootoutQuestions(round).map((one) => one.id)).toEqual(["a", "d", "e"]);
  });

  it("plays what the creator counts as finished: a picture question without a text, never an Open one without its answer", () => {
    const picture: core.Question = { id: "p", kind: "picture", prompt: "", media: { id: "m1" }, answer: { type: "number", value: 12 } };
    const noPicture: core.Question = { id: "n", kind: "picture", prompt: "Whose face?", answer: { type: "number", value: 12 } };
    const noAnswer = question("o", "Who?", { type: "open", text: " " });
    const played = core.shootoutQuestions(roundOf([picture, noPicture, noAnswer])).map((one) => one.id);
    expect(played).toEqual(["p"]);
    for (const one of [picture, noPicture, noAnswer, ...round.questions]) expect(core.isQuestionReady(one)).toBe(core.isComplete(one));
  });

  it("the Zod-free check always agrees with the registries' isComplete", () => {
    const answers: readonly core.Answer[] = [
      { type: "open", text: "" }, { type: "open", text: "Ada" }, { type: "number" }, { type: "number", value: 0 }, { type: "trueFalse", correct: false },
      { type: "choice", options: [{ id: "a", text: "A" }, { id: "b", text: "B" }], correct: ["a"] }, { type: "choice", options: [{ id: "a", text: "A" }, { id: "b", text: "" }], correct: ["a"] },
      { type: "list", items: [] }, { type: "list", items: ["x"] }, { type: "digit" }, { type: "digit", digit: 7 }, { type: "none" }, { type: "hologram" },
    ];
    const anyQuestion = fc.record({
      kind: fc.constantFrom("text", "picture", "audio", "video", "smell"),
      prompt: fc.constantFrom("", "  ", "Why?"),
      hasMedia: fc.boolean(),
      answer: fc.constantFrom(...answers),
    }).map(({ hasMedia, ...rest }): core.Question => ({ id: "q", ...rest, ...(hasMedia ? { media: { id: "m" } } : {}) }));
    fc.assert(fc.property(anyQuestion, (one) => core.isQuestionReady(one) === core.isComplete(one)));
    // What is missing is said exactly when a question is not ready (audit 2026-12-11, A-10).
    fc.assert(fc.property(anyQuestion, (one) => (core.missingParts(one).length === 0) === core.isQuestionReady(one)));
  });

  it("says what an unfinished question lacks, its text or file first (audit 2026-12-11, A-10)", () => {
    const choice = (correct: readonly string[], second = "B"): core.Answer => ({ type: "choice", options: [{ id: "a", text: "A" }, { id: "b", text: second }], correct });
    expect(core.missingParts(question("q", "Which?", choice([])))).toEqual(["correct"]);
    expect(core.missingParts(question("q", "Which?", choice([], "")))).toEqual(["options", "correct"]);
    expect(core.missingParts(question("q", "", { type: "open", text: "" }))).toEqual(["text", "answer"]);
    expect(core.missingParts({ id: "p", kind: "picture", prompt: "What?", answer: { type: "number" } })).toEqual(["file", "number"]);
    expect(core.missingParts(question("q", "Why?", { type: "open", text: "Because" }))).toEqual([]);
    expect(core.missingParts({ id: "s", kind: "smell", prompt: "", answer: { type: "open", text: "" } })).toEqual([]);
  });

  it("the intro, then each played question and its answer", () => {
    expect(core.shootoutPlaces(round)).toEqual([
      { screen: "shootout", roundId: "t" },
      { screen: "shootout-question", roundId: "t", questionId: "a" },
      { screen: "shootout-answer", roundId: "t", questionId: "a" },
      { screen: "shootout-question", roundId: "t", questionId: "d" },
      { screen: "shootout-answer", roundId: "t", questionId: "d" },
      { screen: "shootout-question", roundId: "t", questionId: "e" },
      { screen: "shootout-answer", roundId: "t", questionId: "e" },
    ]);
  });

  it("no screens at all when nothing can be played", () => {
    expect(core.shootoutPlaces(roundOf([question("c", "How many?", { type: "number" })]))).toEqual([]);
    expect(core.shootoutPlaces(roundOf([]))).toEqual([]);
  });

  it("isApart, playedRounds and tiebreakOf ask the round kind; an unknown kind is played", () => {
    const { quiz } = withTiebreak();
    expect(core.playedRounds(quiz).map((one) => one.id)).toEqual(["x2", "x5"]);
    expect(core.isApart(tiebreak(quiz))).toBe(true);
    expect(core.isApart({ ...roundOf([]), kind: "wheel" })).toBe(false);
    expect(core.tiebreakOf(sampleQuiz([1]))).toBeUndefined();
  });
});

describe("normalizeTiebreak", () => {
  /** The test quiz with a copy of its tiebreak (new ids, `n` questions) and a round after both. */
  function messy(n: number): core.Quiz {
    const { quiz } = withTiebreak();
    const source = tiebreak(quiz);
    const model = source.questions[0];
    if (!model) throw new Error("no question");
    const questions = Array.from({ length: n }, (_, index) => ({ ...model, id: `copy${String(index)}` }));
    const copy: core.Round = { ...source, id: "copy", name: "Tiebreak (copy)", questions };
    const late: core.Round = { ...roundOf([]), id: "late", kind: "standard", name: "Late" };
    return deepFreeze({ ...quiz, rounds: [...quiz.rounds, copy, late] });
  }
  const questionIds = (quiz: core.Quiz): string[] => quiz.rounds.flatMap((round) => round.questions.map((question) => question.id)).sort();

  it("the same quiz object when it is already single and last, or has none", () => {
    const { quiz } = withTiebreak();
    expect(core.normalizeTiebreak(quiz)).toBe(quiz);
    const none = sampleQuiz([1, 2]);
    expect(core.normalizeTiebreak(none)).toBe(none);
  });

  it("two are merged into the first, which moves last; a round after them stays among the played", () => {
    const quiz = messy(2);
    const next = core.normalizeTiebreak(quiz);
    const first = tiebreak(quiz);
    expect(next.rounds.map((round) => round.id)).toEqual(["x2", "x5", "late", first.id]);
    expect(tiebreak(next).questions.map((question) => question.id)).toEqual([...first.questions.map((question) => question.id), "copy0", "copy1"]);
    expect(questionIds(next)).toEqual(questionIds(quiz));
    expect(core.normalizeTiebreak(next)).toBe(next);
  });

  it("one whose questions do not fit (past 50) becomes a standard round where it stands; nothing is dropped", () => {
    const quiz = messy(core.MAX_QUESTIONS_PER_ROUND - core.TIEBREAK_START + 1);
    const next = core.normalizeTiebreak(quiz);
    expect(next.rounds.map((round) => [round.id, round.kind])).toEqual([["x2", "standard"], ["x5", "standard"], ["copy", "standard"], ["late", "standard"], [tiebreak(quiz).id, "tiebreak"]]);
    expect(tiebreak(next).questions).toHaveLength(core.TIEBREAK_START);
    expect(questionIds(next)).toEqual(questionIds(quiz));
    expect(core.isQuizFile(core.toFile(next))).toBe(true);
  });

  it("exactly 50 still fit", () => {
    const next = core.normalizeTiebreak(messy(core.MAX_QUESTIONS_PER_ROUND - core.TIEBREAK_START));
    expect(tiebreak(next).questions).toHaveLength(core.MAX_QUESTIONS_PER_ROUND);
    expect(next.rounds.filter((round) => core.isApart(round))).toHaveLength(1);
  });

  it("a single tiebreak before other rounds moves last", () => {
    const { quiz } = withTiebreak();
    const first = deepFreeze({ ...quiz, rounds: [tiebreak(quiz), ...core.playedRounds(quiz)] });
    expect(ids(core.normalizeTiebreak(first))).toEqual(ids(quiz));
  });
});
