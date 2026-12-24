import { MAX_QUESTIONS_PER_ROUND, MAX_ROUNDS, type Quiz, removeTiebreak } from "@simeonts/quizzard-quiz-core";
import { DRAFT_EXAMPLE } from "@simeonts/quizzard-quiz-core/draft";
import { describe, expect, it } from "vitest";
import { FAKE_NOW, fakeWorkspace } from "../src/fake.ts";
import { INPUT_MAX, type JsonObject, isFailure, readNewQuiz, runTool } from "../src/index.ts";
import { call, dataOf, draftQuestions, exampleQuiz, exampleWorkspace, refusalOf, textIn } from "./helpers.ts";

const PYRAMID = DRAFT_EXAMPLE.rounds[1];
const SAFE = DRAFT_EXAMPLE.rounds[2];

/** A workspace whose one quiz has `count` standard rounds of one question each. */
async function quizWithRounds(count: number): Promise<{ readonly workspace: ReturnType<typeof fakeWorkspace>; readonly quizId: string }> {
  const workspace = fakeWorkspace();
  const rounds = Array.from({ length: count }, (_unused, index) => ({ name: `R${String(index + 1)}`, questions: draftQuestions(1) }));
  const quizId = textIn(dataOf(await call(workspace, "create_quiz", { quiz: { name: "Many", rounds } })), "quizId");
  return { workspace, quizId };
}

describe("create_quiz", () => {
  it("makes the whole quiz of the draft example and returns its ids", async () => {
    const workspace = fakeWorkspace();
    const result = await call(workspace, "create_quiz", { quiz: DRAFT_EXAMPLE });
    expect(result.text).toBe("The quiz was made: 5 rounds, 20 questions. It is in the person's list; open_in_app shows it on their screen.");
    const data = dataOf(result);
    const quiz = workspace.quiz(textIn(data, "quizId"));
    expect(quiz).toMatchObject({ name: "Friday quiz", language: "en", createdAt: FAKE_NOW, updatedAt: FAKE_NOW, settings: { teams: 4 } });
    expect(quiz.rounds.map((round) => round.kind)).toEqual(["standard", "pyramid", "safe", "laugh", "tiebreak"]);
    const rounds = data["rounds"] as readonly JsonObject[];
    expect(rounds[1]).toEqual({ roundId: quiz.rounds[1]?.id, position: 2, type: "pyramid", questionIds: quiz.rounds[1]?.questions.map((question) => question.id) });
    expect(workspace.writes).toBe(1);
    expect(workspace.opened).toEqual([]);
  });

  it("uses the workspace's words for what the draft leaves out, and says what it put right", async () => {
    const workspace = fakeWorkspace();
    const result = await call(workspace, "create_quiz", { quiz: { language: "bg", teams: 14, rounds: [{ questions: [{ q: "Въпрос?", a: "Да" }] }], tiebreak: [{ q: "Колко?", number: 7 }] } });
    const quiz = workspace.quiz(textIn(dataOf(result), "quizId"));
    expect(quiz).toMatchObject({ name: "New quiz", language: "bg", settings: { teams: 13 } });
    expect(quiz.rounds.map((round) => round.name)).toEqual(["Round 1", "Дузпи"]);
    expect(result.text).toContain("Put right while reading:");
    expect(result.text).toContain("The name was missing; \"New quiz\" was used. (name)");
    expect(result.text).toContain("14 is not allowed here (whole numbers from 1 to 13, in steps of 1); 13 was used. (teams)");
  });

  it("makes nothing and lists every problem with its place", async () => {
    const workspace = fakeWorkspace();
    const quiz = { rounds: [{ type: "safe", name: "S", questions: [{ q: "a", digit: 11 }] }, { name: "R", questions: [{ q: "q", options: ["a"], correct: 3 }, { a: "no text" }] }, { type: "pyramid", name: "P", questions: [] }, { type: "task", name: "T" }] };
    const text = refusalOf(await call(workspace, "create_quiz", { quiz }));
    expect(text).toContain("Nothing was changed. Fix these problems and call create_quiz again with the whole quiz:");
    expect(text).toContain("- Round 1: Questions in a \"safe\" round: exactly 5; this one has 1. (rounds[0].questions)");
    expect(text).toContain("- Round 1, question 1: A Safe question is answered with one digit.");
    expect(text).toContain("- Round 2, question 1: Options of a multiple-choice question: 2 to 8; this one has 1.");
    expect(text).toContain("- Round 2, question 2: The question has no text.");
    expect(text).toContain("- Round 3: Questions in a \"pyramid\" round: exactly 4; this one has 0.");
    expect(text).toContain("- Round 4: A free game needs its task.");
    expect(workspace.writes).toBe(0);
  });

  it("refuses what is not a quiz object, a quiz without rounds, too many rounds and too many questions", async () => {
    const workspace = fakeWorkspace();
    for (const quiz of ["{\"rounds\":[]}", ["a"], 5]) expect(refusalOf(await call(workspace, "create_quiz", { quiz }))).toContain("The quiz must be one JSON object with a \"rounds\" list. (quiz)");
    expect(refusalOf(await call(workspace, "create_quiz", { quiz: { name: "Empty" } }))).toContain("The quiz has no rounds. Add at least one round to \"rounds\".");
    const rounds = Array.from({ length: MAX_ROUNDS + 1 }, () => ({ name: "R", questions: draftQuestions(1) }));
    expect(refusalOf(await call(workspace, "create_quiz", { quiz: { rounds } }))).toContain("Rounds in a quiz: at most 20; this one has 21.");
    const tooMany = { rounds: [{ name: "R", questions: draftQuestions(MAX_QUESTIONS_PER_ROUND + 1) }] };
    expect(refusalOf(await call(workspace, "create_quiz", { quiz: tooMany }))).toContain("Questions in a round: at most 50; this one has 51.");
    expect((await call(workspace, "create_quiz", { quiz: { rounds: [{ name: "R", questions: draftQuestions(MAX_QUESTIONS_PER_ROUND) }] } })).ok).toBe(true);
    expect(workspace.writes).toBe(1);
  });

  it("hands the pictures it names to the workspace, one file per picture", async () => {
    const workspace = fakeWorkspace();
    const questions = [{ q: "What is this?", a: "A tower", picture: "Eiffel Tower" }, { q: "And this?", a: "The same", picture: "Eiffel Tower", answerPicture: { flag: "fr" } }];
    const result = await call(workspace, "create_quiz", { quiz: { name: "Pictures", rounds: [{ name: "R", questions }] } });
    expect(result.text).toContain("Pictures fetched: 2.");
    const quizId = textIn(dataOf(result), "quizId");
    const [first, second] = workspace.quiz(quizId).rounds[0]?.questions ?? [];
    expect(first).toMatchObject({ kind: "picture", media: { id: second?.media?.id } });
    expect(workspace.mediaOf(quizId).map((entry) => entry.id).sort()).toEqual([first?.media?.id, second?.answerMedia?.id].sort());
  });

  it("makes nothing when a picture does not exist, and says which", async () => {
    const workspace = fakeWorkspace({ missingPicture: (picture) => (picture.ref.from === "article" ? { level: "error", path: picture.path, code: "picture-no-article", values: { ...picture.place, title: picture.ref.title, wiki: picture.ref.wiki, show: picture.ref.show } } : undefined) });
    const text = refusalOf(await call(workspace, "create_quiz", { quiz: { rounds: [{ name: "R", questions: [{ q: "?", a: "x", picture: "No Such Article Xyz" }] }] } }));
    expect(text).toContain("Nothing was changed: these pictures could not be had.");
    expect(text).toContain("Round 1, question 1: Wikipedia (en) has no article \"No Such Article Xyz\" with a free main picture.");
    expect(refusalOf(await call(workspace, "create_quiz", { quiz: { rounds: [{ name: "R", questions: [{ q: "?", a: "x", picture: "https://example.com/a.jpg" }] }] } }))).toContain("names no picture Quizmage can fetch");
    expect(workspace.writes).toBe(0);
  });

  it.each([
    ["busy", "the app cannot take a change right now"],
    ["offline", "the device is offline"],
    ["space", "there is no room for the pictures (the device is full, or the quiz has reached its 250 MB of media)"],
    ["gone", "the quiz is no longer in the app"],
    ["pictures", "these pictures could not be had"],
  ] as const)("says why when the app answers \"%s\"", async (refuses, words) => {
    const text = refusalOf(await call(fakeWorkspace({ refuses }), "create_quiz", { quiz: DRAFT_EXAMPLE }));
    expect(text).toContain("Nothing was changed: ");
    expect(text).toContain(words);
  });
});

describe("a quiz that waits for as many files as one may", () => {
  const songs = (count: number): readonly JsonObject[] => draftQuestions(count).map((question) => ({ ...question, audio: "A song" }));

  it("takes no question and no round that asks for one more, and says why; ones that ask for none are added", async () => {
    const workspace = fakeWorkspace();
    const made = dataOf(await call(workspace, "create_quiz", { quiz: { name: "Songs", rounds: [{ name: "A", questions: songs(50) }, { name: "B", questions: songs(50) }, { name: "C", questions: draftQuestions(1) }] } }));
    const quizId = textIn(made, "quizId");
    const roundId = workspace.quiz(quizId).rounds[2]?.id ?? "";
    const before = workspace.quiz(quizId);
    const why = "Files a quiz may wait for: at most 100; this one asks for 101.";
    expect(refusalOf(await call(workspace, "add_questions", { quizId, roundId, questions: songs(1) }))).toContain(why);
    expect(refusalOf(await call(workspace, "add_round", { quizId, round: { name: "D", questions: songs(1) } }))).toContain(why);
    expect(workspace.quiz(quizId)).toBe(before);
    expect((await call(workspace, "add_questions", { quizId, roundId, questions: draftQuestions(1) })).ok).toBe(true);
    expect((await call(workspace, "add_round", { quizId, round: { name: "D", questions: draftQuestions(1) } })).ok).toBe(true);
  });
});

describe("add_round", () => {
  it("adds a standard round after the played rounds, before the tiebreak", async () => {
    const { workspace, quizId } = await exampleWorkspace();
    const result = await call(workspace, "add_round", { quizId, round: { name: "Music", seconds: 20, points: 2, questions: draftQuestions(3) } });
    expect(result.text).toBe("The round was added at position 5 with 3 questions.");
    const quiz = workspace.quiz(quizId);
    const added = quiz.rounds[4];
    expect(added).toMatchObject({ kind: "standard", name: "Music", defaults: { seconds: 20, points: { value: 2 } } });
    expect(quiz.rounds.at(-1)?.kind).toBe("tiebreak");
    expect(dataOf(result)).toEqual({ roundId: added?.id, position: 5, type: "standard", questionIds: added?.questions.map((question) => question.id) });
    expect(quiz.updatedAt).toBe(FAKE_NOW);
  });

  it("adds each special round in its fixed shape", async () => {
    const { workspace, quizId } = await exampleWorkspace();
    for (const round of [PYRAMID, SAFE, { type: "laugh", name: "Jokes", first: 5 }, { type: "task", name: "Draw", text: "Draw a cat.", points: 4 }]) expect((await call(workspace, "add_round", { quizId, round })).ok, round.type).toBe(true);
    const rounds = workspace.quiz(quizId).rounds;
    expect(rounds.map((round) => round.kind)).toEqual(["standard", "pyramid", "safe", "laugh", "pyramid", "safe", "laugh", "task", "tiebreak"]);
    expect(rounds[6]).toMatchObject({ data: { first: 5, second: 1 } });
    expect(rounds[7]).toMatchObject({ data: { points: 4 }, questions: [{ prompt: "Draw a cat.", answer: { type: "none" } }] });
  });

  it("names a round without a name after the played rounds", async () => {
    const { workspace, quizId } = await exampleWorkspace();
    const result = await call(workspace, "add_round", { quizId, round: { questions: draftQuestions(1) } });
    expect(workspace.quiz(quizId).rounds[4]?.name).toBe("Round 5");
    expect(result.text).toContain("The name was missing; \"Round 5\" was used.");
  });

  it("refuses a special round in the wrong shape, with the number it needs", async () => {
    const { workspace, quizId } = await exampleWorkspace();
    const cases: readonly (readonly [JsonObject, string])[] = [
      [{ type: "pyramid", name: "P", questions: PYRAMID.questions.slice(0, 3) }, "Questions in a \"pyramid\" round: exactly 4; this one has 3."],
      [{ type: "pyramid", name: "P", questions: [...PYRAMID.questions.slice(0, 3), { q: "Name 4.", accepted: ["a", "b"] }] }, "Answers this Golden pyramid question asks for: 4, so \"accepted\" must list at least that many; it lists 2."],
      [{ type: "safe", name: "S", questions: [...SAFE.questions, { q: "One more?", digit: 1 }] }, "Questions in a \"safe\" round: exactly 5; this one has 6."],
      [{ type: "safe", name: "S", questions: SAFE.questions.map((question) => ({ q: question.q, a: "three" })) }, "A Safe question is answered with one digit."],
      [{ type: "task", name: "T" }, "A free game needs its task. Put what the teams must do in \"text\"."],
      [{ name: "R", questions: [] }, "This round has no questions."],
      [{ name: "R", questions: draftQuestions(51) }, "Questions in a round: at most 50; this one has 51."],
    ];
    for (const [round, words] of cases) {
      const text = refusalOf(await call(workspace, "add_round", { quizId, round }));
      expect(text).toContain("Nothing was changed. Fix these problems and call add_round again:");
      expect(text).toContain(words);
    }
    expect(workspace.writes).toBe(0);
  });

  it("refuses an unknown type and a round that is not an object", async () => {
    const { workspace, quizId } = await exampleWorkspace();
    expect(refusalOf(await call(workspace, "add_round", { quizId, round: { type: "wheel", name: "W" } }))).toBe("Nothing was changed. Fix this and call add_round again:\n- Unknown round type \"wheel\". Use one of: standard, pyramid, safe, laugh, task. (round.type)");
    for (const round of ["standard", [], 3]) expect(refusalOf(await call(workspace, "add_round", { quizId, round }))).toContain("\"round\" must be one round object in the format of get_guide");
  });

  it("refuses the 21st played round with the limit", async () => {
    const { workspace, quizId } = await quizWithRounds(MAX_ROUNDS);
    const text = refusalOf(await call(workspace, "add_round", { quizId, round: { name: "One more", questions: draftQuestions(1) } }));
    expect(text).toContain("New rounds that still fit in the quiz: 0 (at most 20 in all); sent: 1.");
    expect(workspace.quiz(quizId).rounds).toHaveLength(MAX_ROUNDS);
    // The tiebreak is not a played round: it still fits.
    expect((await call(workspace, "add_round", { quizId, round: { type: "tiebreak", questions: [{ q: "How many?", number: 3 }] } })).ok).toBe(true);
    expect(workspace.quiz(quizId).rounds).toHaveLength(MAX_ROUNDS + 1);
  });

  it("adds the tiebreak once, last, and refuses a second one", async () => {
    const bare: Quiz = removeTiebreak(await exampleQuiz());
    const workspace = fakeWorkspace({ quizzes: [bare] });
    const result = await call(workspace, "add_round", { quizId: bare.id, round: { type: "tiebreak", questions: [{ q: "How high?", number: 8848.86, unit: "m" }, { q: "When?", a: 1989 }] } });
    expect(result.text).toBe("The tiebreak was added with 2 questions; it is played only when teams share first place.");
    const tiebreak = workspace.quiz(bare.id).rounds.at(-1);
    expect(tiebreak).toMatchObject({ kind: "tiebreak", name: "Tiebreak", questions: [{ answer: { type: "number", value: 8848.86, unit: "m" } }, { answer: { type: "number", value: 1989 } }] });
    expect(dataOf(result)).toMatchObject({ roundId: tiebreak?.id, position: 5, type: "tiebreak" });
    const again = refusalOf(await call(workspace, "add_round", { quizId: bare.id, round: { type: "tiebreak", questions: [{ q: "x", number: 1 }] } }));
    expect(again).toBe(`Nothing was changed: the quiz already has its tiebreak (round id "${tiebreak?.id ?? ""}"), and a quiz has only one. Add questions to it with add_questions.`);
  });

  it("names a tiebreak as the draft says, and refuses one whose questions cannot be played", async () => {
    const bare: Quiz = removeTiebreak(await exampleQuiz());
    const workspace = fakeWorkspace({ quizzes: [bare] });
    const text = refusalOf(await call(workspace, "add_round", { quizId: bare.id, round: { type: "tiebreak", questions: [{ q: "How high?", number: "very" }] } }));
    expect(text).toContain("A tiebreak answer is one number");
    expect(text).toContain("the answer has 0 that can be played");
    expect(refusalOf(await call(workspace, "add_round", { quizId: bare.id, round: { type: "tiebreak" } }))).toContain("This round has no questions.");
    expect((await call(workspace, "add_round", { quizId: bare.id, round: { type: "tiebreak", name: " Shootout ", questions: [{ q: "How many?", number: 3 }] } })).ok).toBe(true);
    expect(workspace.quiz(bare.id).rounds.at(-1)?.name).toBe("Shootout");
  });

  it("says why when the app does not take the change", async () => {
    const quiz = await exampleQuiz();
    const round = { name: "R", questions: draftQuestions(1) };
    expect(refusalOf(await call(fakeWorkspace({ quizzes: [quiz], refuses: "busy" }), "add_round", { quizId: quiz.id, round }))).toContain("the app cannot take a change right now");
    expect(refusalOf(await call(fakeWorkspace({ quizzes: [removeTiebreak(quiz)], refuses: "busy" }), "add_round", { quizId: quiz.id, round: { type: "tiebreak", questions: [{ q: "x", number: 1 }] } }))).toContain("the app cannot take a change right now");
  });
});

describe("add_questions", () => {
  it("adds questions at the end of a standard round, with the round's time and points", async () => {
    const { workspace, quizId, round } = await exampleWorkspace();
    const roundId = round("standard").id;
    const result = await call(workspace, "add_questions", { quizId, roundId, questions: [{ q: "Capital of Bulgaria?", a: "Sofia" }, { q: "2 + 2?", options: ["3", "4"], correct: 2, seconds: 30, points: 3 }, { q: "Water is wet.", a: true, picture: { flag: "bg" } }] });
    expect(result.text).toBe("Questions added: 3; the round now has 8. Pictures fetched: 1.");
    const questions = round("standard").questions;
    expect(dataOf(result)).toEqual({ roundId, questionIds: questions.slice(5).map((question) => question.id) });
    expect(questions[5]).toMatchObject({ prompt: "Capital of Bulgaria?", answer: { type: "open", text: "Sofia" } });
    expect(questions[6]).toMatchObject({ answer: { type: "choice" }, points: { value: 3 } });
    expect(questions[6]).not.toHaveProperty("seconds");
    expect(questions[7]).toMatchObject({ kind: "picture", answer: { type: "trueFalse", correct: true } });
    expect(workspace.mediaOf(quizId)).toHaveLength(1);
  });

  it("refuses the 51st question with the room there is, and adds nothing", async () => {
    const { workspace, quizId, round } = await exampleWorkspace();
    const roundId = round("standard").id;
    expect((await call(workspace, "add_questions", { quizId, roundId, questions: draftQuestions(45) })).ok).toBe(true);
    expect(round("standard").questions).toHaveLength(MAX_QUESTIONS_PER_ROUND);
    const text = refusalOf(await call(workspace, "add_questions", { quizId, roundId, questions: draftQuestions(1) }));
    expect(text).toContain("New questions that still fit in the round: 0 (at most 50 in all); sent: 1. Send fewer.");
    expect(round("standard").questions).toHaveLength(MAX_QUESTIONS_PER_ROUND);
  });

  it("adds nothing when one question has a problem", async () => {
    const { workspace, quizId, round } = await exampleWorkspace();
    const text = refusalOf(await call(workspace, "add_questions", { quizId, roundId: round("standard").id, questions: [{ q: "Fine?", a: "Yes" }, { q: "", a: "x" }, { q: "No answer?" }, "text"] }));
    expect(text).toContain("Nothing was changed. Fix these problems and call add_questions again with ALL the new questions:");
    expect(text).toContain("- Question 2: The question has no text.");
    expect(text).toContain("- Question 3: The question has no answer.");
    expect(text).toContain("- Question 4: This must be an object with \"q\" and its answer.");
    expect(round("standard").questions).toHaveLength(5);
    expect(refusalOf(await call(workspace, "add_questions", { quizId, roundId: round("standard").id, questions: [] }))).toContain("This round has no questions.");
    expect(refusalOf(await call(workspace, "add_questions", { quizId, roundId: round("standard").id, questions: { q: "One?", a: "x" } }))).toContain("\"questions\" must be a list of question objects");
  });

  it("refuses the special rounds, whose number of questions is fixed", async () => {
    const { workspace, quizId, round } = await exampleWorkspace();
    const questions = draftQuestions(1);
    expect(refusalOf(await call(workspace, "add_questions", { quizId, roundId: round("pyramid").id, questions }))).toBe("Nothing was changed: a \"pyramid\" round has a fixed shape — exactly 4 questions — so none can be added. Change the ones it has with update_question.");
    expect(refusalOf(await call(workspace, "add_questions", { quizId, roundId: round("safe").id, questions }))).toContain("a \"safe\" round has a fixed shape — exactly 5 questions");
    expect(refusalOf(await call(workspace, "add_questions", { quizId, roundId: round("laugh").id, questions }))).toContain("a \"laugh\" round has a fixed shape — exactly 1 question —");
    expect(refusalOf(await call(workspace, "add_questions", { quizId, roundId: "nope", questions }))).toContain("The quiz has no round with id \"nope\".");
    expect(workspace.writes).toBe(0);
  });

  it("refuses a round of a type this version does not know", async () => {
    const quiz = await exampleQuiz();
    const strange: Quiz = { ...quiz, rounds: quiz.rounds.map((round, index) => (index === 0 ? { ...round, kind: "wheel" } : round)) };
    const text = refusalOf(await call(fakeWorkspace({ quizzes: [strange] }), "add_questions", { quizId: quiz.id, roundId: strange.rounds[0]?.id, questions: draftQuestions(1) }));
    expect(text).toContain("the round is of a type this version of Quizmage does not know");
    // A kind this version does not know is text from a file: never shown back (SPEC R6).
    expect(text).not.toContain("wheel");
  });

  it("adds number questions to the tiebreak, and says why one cannot be played", async () => {
    const { workspace, quizId, round } = await exampleWorkspace();
    const roundId = round("tiebreak").id;
    const result = await call(workspace, "add_questions", { quizId, roundId, questions: [{ q: "How many days in a leap year?", number: 366, picture: "Calendar" }] });
    expect(result.text).toContain("Questions added: 1; the round now has 6.");
    expect(result.text).toContain("\"picture\" is not used in a \"tiebreak\" round and was left out.");
    expect(round("tiebreak").questions.at(-1)).toMatchObject({ answer: { type: "number", value: 366 } });
    const text = refusalOf(await call(workspace, "add_questions", { quizId, roundId, questions: [{ q: "How many?", number: "x" }] }));
    expect(text).toContain("A tiebreak answer is one number");
    expect(text).toContain("the answer has 0 that can be played");
    expect(refusalOf(await call(workspace, "add_questions", { quizId, roundId, questions: [{ q: "x", number: 1 }].concat(Array.from({ length: 45 }, () => ({ q: "y", number: 2 }))) }))).toContain("New questions that still fit in the round: 44 (at most 50 in all); sent: 46.");
    expect(round("tiebreak").questions).toHaveLength(6);
  });

  it("says why when the app does not take the change", async () => {
    const quiz = await exampleQuiz();
    const workspace = fakeWorkspace({ quizzes: [quiz], refuses: "gone" });
    expect(refusalOf(await call(workspace, "add_questions", { quizId: quiz.id, roundId: quiz.rounds[0]?.id, questions: draftQuestions(1) }))).toContain("the quiz is no longer in the app");
  });
});

describe("readNewQuiz: the check of create_quiz without keeping anything", () => {
  const side = fakeWorkspace();

  it("reads a quiz as the tool does, counts its questions and keeps nothing", async () => {
    const read = await readNewQuiz({ quiz: { name: "Capitals", rounds: [{ name: "One", questions: [{ q: "Capital of France?", a: "Paris" }, { q: "Capital of Italy?", a: "Rome", image: "Colosseum" }] }] } }, side);
    if (isFailure(read)) throw new Error(read.text);
    expect(read.quiz.name).toBe("Capitals");
    expect(read.questions).toBe(2);
    expect(read.pictures).toHaveLength(1);
    expect(await side.list()).toEqual([]);
  });

  it("refuses with the tool's own sentences: a problem in the draft, an unknown field, no quiz, an input too large", async () => {
    const bad = { quiz: { name: "Capitals", rounds: [{ name: "One", questions: [{ a: "Paris" }] }] } };
    const fromTool = await runTool("create_quiz", bad, fakeWorkspace());
    expect(await readNewQuiz(bad, side)).toEqual(fromTool);
    expect(fromTool.ok).toBe(false);
    for (const input of [{ quiz: {}, more: 1 }, {}, null, "text", { quiz: { name: "x".repeat(INPUT_MAX) } }]) {
      expect(await readNewQuiz(input, side)).toEqual(await runTool("create_quiz", input, fakeWorkspace()));
    }
  });
});
