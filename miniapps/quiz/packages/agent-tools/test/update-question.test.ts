import { type Answer, type ChoiceAnswer, type MediaEntry, type Quiz, addQuestion, createRegistries, editQuestion, isChoiceAnswer, sequentialIds } from "@simeonts/quizzard-quiz-core";
import { describe, expect, it } from "vitest";
import { FAKE_NOW, fakeWorkspace } from "../src/fake.ts";
import { call, dataOf, exampleQuiz, exampleWorkspace, refusalOf } from "./helpers.ts";

/** An answer as a multiple-choice one; throws when it is another. */
function choiceOf(answer: Answer | undefined): ChoiceAnswer {
  if (!answer || !isChoiceAnswer(answer)) throw new Error("not a multiple-choice answer");
  return answer;
}

describe("update_question: texts, time and points", () => {
  it("changes only the fields sent", async () => {
    const { workspace, quizId, round } = await exampleWorkspace();
    const before = round("standard").questions[0];
    const questionId = before?.id;
    const result = await call(workspace, "update_question", { quizId, questionId, q: "  Which river flows through Rome?  ", note: "Accept Tevere", seconds: 40, points: 3, pointsNote: "bonus" });
    expect(result.text).toBe("The question was changed.");
    expect(dataOf(result)).toEqual({ questionId, roundId: round("standard").id });
    const after = round("standard").questions[0];
    expect(after).toEqual({ ...before, prompt: "Which river flows through Rome?", note: "Accept Tevere", seconds: 40, points: { value: 3, note: "bonus" } });
    expect(workspace.quiz(quizId).updatedAt).toBe(FAKE_NOW);
    expect(workspace.writes).toBe(1);
  });

  it("keeps the points' number when only the note comes, and the note when only the number", async () => {
    const { workspace, quizId, round } = await exampleWorkspace();
    const questionId = round("standard").questions[4]?.id;
    await call(workspace, "update_question", { quizId, questionId, pointsNote: "one each" });
    expect(round("standard").questions[4]?.points).toEqual({ value: 2, note: "one each" });
    await call(workspace, "update_question", { quizId, questionId, points: 4 });
    expect(round("standard").questions[4]?.points).toEqual({ value: 4, note: "one each" });
  });

  it("takes fields back to none with clear", async () => {
    const { workspace, quizId, round } = await exampleWorkspace();
    const questionId = round("standard").questions[4]?.id;
    await call(workspace, "update_question", { quizId, questionId, explanation: "Because.", note: "Host only" });
    const result = await call(workspace, "update_question", { quizId, questionId, clear: ["seconds", "points", "explanation", "note"] });
    expect(result.ok).toBe(true);
    const after = round("standard").questions[4];
    for (const field of ["seconds", "points", "explanation", "note"]) expect(after).not.toHaveProperty(field);
    expect((await call(workspace, "update_question", { quizId, questionId, explanation: "" })).ok).toBe(true);
  });

  it("cuts long texts and brings numbers into range, and says each", async () => {
    const { workspace, quizId, round } = await exampleWorkspace();
    const questionId = round("standard").questions[0]?.id;
    const result = await call(workspace, "update_question", { quizId, questionId, q: "word ".repeat(120), explanation: "e".repeat(701), note: "n".repeat(501), seconds: 2, points: 500, pointsNote: "p".repeat(81) });
    const after = round("standard").questions[0];
    expect(after?.prompt.length).toBeLessThanOrEqual(500);
    expect(after?.prompt.endsWith("…")).toBe(true);
    expect(after).toMatchObject({ seconds: 5, points: { value: 100 } });
    expect(result.text).toContain("Put right while reading:");
    for (const field of ["q", "explanation", "note", "pointsNote"]) expect(result.text).toMatch(new RegExp(`The text was longer than \\d+ characters and was cut\\. Shorten it\\. \\(${field}\\)`));
    expect(result.text).toContain("2 is not allowed here (whole numbers from 5 to 600, in steps of 1); 5 was used. (seconds)");
    expect(result.text).toContain("500 is not allowed here (whole numbers from 0 to 100, in steps of 1); 100 was used. (points)");
    expect((await call(workspace, "update_question", { quizId, questionId, seconds: 601 })).text).toContain("600 was used");
  });

  it("refuses a call with nothing to change, wrong types, and a field both set and cleared", async () => {
    const { workspace, quizId, round } = await exampleWorkspace();
    const questionId = round("standard").questions[0]?.id;
    expect(refusalOf(await call(workspace, "update_question", { quizId, questionId }))).toContain("Give at least one field to change");
    const text = refusalOf(await call(workspace, "update_question", { quizId, questionId, q: 5, seconds: "40", points: Number.NaN, clear: ["seconds", "everything"], note: null }));
    expect(text).toContain("\"q\" must be a text.");
    expect(text).toContain("\"seconds\" must be a number, without quotes.");
    expect(text).toContain("\"points\" must be a number, without quotes.");
    expect(text).toContain("\"clear\" may list only: seconds, points, explanation, note, picture, answerPicture; not \"everything\".");
    expect(refusalOf(await call(workspace, "update_question", { quizId, questionId, seconds: 30, clear: "seconds" }))).toContain("\"seconds\" is both set and listed in \"clear\": choose one.");
    expect(refusalOf(await call(workspace, "update_question", { quizId, questionId: "nope", q: "x" }))).toBe("The quiz has no question with id \"nope\". Call get_round for the ids of a round's questions.");
    expect(refusalOf(await call(workspace, "update_question", { quizId, questionId, q: "" }))).toBe("Nothing was changed: \"q\" is empty, and a text question needs its text.");
    expect(workspace.writes).toBe(0);
  });

  it("refuses own points in a special round and an own time in a round without questions", async () => {
    const { workspace, quizId, round } = await exampleWorkspace();
    const pyramid = round("pyramid").questions[1]?.id;
    for (const fields of [{ points: 5 }, { pointsNote: "x" }, { clear: ["points"] }]) expect(refusalOf(await call(workspace, "update_question", { quizId, questionId: pyramid, ...fields }))).toBe("Nothing was changed: a \"pyramid\" round fixes the points of its questions, so a question has none of its own there.");
    expect((await call(workspace, "update_question", { quizId, questionId: pyramid, seconds: 90, q: "Name 2 colours." })).ok).toBe(true);
    expect(round("pyramid").questions[1]).toMatchObject({ seconds: 90, points: { value: 2 }, prompt: "Name 2 colours." });
    const laugh = round("laugh").questions[0]?.id;
    for (const fields of [{ seconds: 60 }, { clear: ["seconds"] }]) expect(refusalOf(await call(workspace, "update_question", { quizId, questionId: laugh, ...fields }))).toBe("Nothing was changed: a \"laugh\" round has one time for the whole round. Set it with update_round \"seconds\".");
    expect(refusalOf(await call(workspace, "update_question", { quizId, questionId: laugh, a: "x" }))).toBe("Nothing was changed: A \"laugh\" round has no answers: its one question is the task the teams do. Change its text with \"q\".");
    expect((await call(workspace, "update_question", { quizId, questionId: laugh, q: "Only puns." })).ok).toBe(true);
    expect((await call(workspace, "update_question", { quizId, questionId: laugh, q: "" })).ok).toBe(true);
  });

  it("refuses a question of a kind this version does not know", async () => {
    const quiz = await exampleQuiz();
    const questionId = quiz.rounds[0]?.questions[0]?.id ?? "";
    const strange = editQuestion(quiz, questionId, { answer: { type: "mystery" } });
    expect(refusalOf(await call(fakeWorkspace({ quizzes: [strange] }), "update_question", { quizId: quiz.id, questionId, q: "x" }))).toBe("Nothing was changed: the question is of a kind this version of Quizmage does not know.");
  });

  it("says why when the app does not take the change", async () => {
    const quiz = await exampleQuiz();
    const workspace = fakeWorkspace({ quizzes: [quiz], refuses: "busy" });
    expect(refusalOf(await call(workspace, "update_question", { quizId: quiz.id, questionId: quiz.rounds[0]?.questions[0]?.id, q: "x" }))).toContain("the app cannot take a change right now");
  });
});

describe("update_question: the answer", () => {
  it("sets an open answer, true / false and multiple choice in a standard round", async () => {
    const { workspace, quizId, round } = await exampleWorkspace();
    const questionId = round("standard").questions[0]?.id;
    await call(workspace, "update_question", { quizId, questionId, a: "The Tiber" });
    expect(round("standard").questions[0]?.answer).toEqual({ type: "open", text: "The Tiber" });
    await call(workspace, "update_question", { quizId, questionId, a: false });
    expect(round("standard").questions[0]?.answer).toEqual({ type: "trueFalse", correct: false });
    await call(workspace, "update_question", { quizId, questionId, options: ["Seine", "Tiber", "Po"], correct: "B" });
    const choice = choiceOf(round("standard").questions[0]?.answer);
    expect(choice.options.map((option) => option.text)).toEqual(["Seine", "Tiber", "Po"]);
    expect(choice.correct).toEqual([choice.options[1]?.id]);
    expect(new Set(choice.options.map((option) => option.id)).size).toBe(3);
  });

  it("marks other options right with correct alone, keeping the texts", async () => {
    const { workspace, quizId, round } = await exampleWorkspace();
    const questionId = round("standard").questions[1]?.id;
    expect((await call(workspace, "update_question", { quizId, questionId, correct: [2, 4] })).ok).toBe(true);
    const choice = choiceOf(round("standard").questions[1]?.answer);
    expect(choice.options.map((option) => option.text)).toEqual(["Mars", "Europa", "Venus", "Titan"]);
    expect(choice.correct).toEqual([choice.options[1]?.id, choice.options[3]?.id]);
  });

  it("refuses an answer that cannot be, in the draft's words, and changes nothing", async () => {
    const { workspace, quizId, round } = await exampleWorkspace();
    const open = round("standard").questions[0]?.id;
    const cases: readonly (readonly [Record<string, unknown>, string])[] = [
      [{ options: ["a", "b"], correct: 5 }, "Round 1, question 1: \"correct\" is \"5\", which does not name one option."],
      [{ options: ["only"], correct: 1 }, "Round 1, question 1: Options of a multiple-choice question: 2 to 8; this one has 1. (options)"],
      [{ options: ["1", "2", "3", "4", "5", "6", "7", "8", "9"], correct: 1 }, "Options of a multiple-choice question: 2 to 8; this one has 9."],
      [{ options: ["a", ""], correct: 1 }, "Option 2 is empty. Every option needs a text. (options[1])"],
      [{ options: ["a", "b"] }, "No option is marked as right."],
      [{ a: "   " }, "The question has no answer."],
      [{ a: ["x"] }, "This must be a text. (a)"],
    ];
    for (const [fields, words] of cases) {
      const text = refusalOf(await call(workspace, "update_question", { quizId, questionId: open, ...fields }));
      expect(text).toContain("Nothing was changed. Fix these problems and call update_question again:");
      expect(text).toContain(words);
    }
    const own: readonly (readonly [Record<string, unknown>, string])[] = [
      [{ correct: 2 }, "\"correct\" marks the right option of a multiple-choice question, and this question is not one."],
      [{ a: "x", options: ["a", "b"], correct: 1 }, "Give one answer: \"a\" (a text, or true / false), or \"options\" with \"correct\", or \"number\" (with \"unit\")."],
      [{ a: "x", number: 3 }, "Give one answer:"],
      [{ accepted: ["a"] }, "\"accepted\" belongs to a Golden pyramid round and \"digit\" to a Safe round."],
      [{ digit: 3 }, "\"accepted\" belongs to a Golden pyramid round and \"digit\" to a Safe round."],
      [{ unit: "m" }, "\"unit\" goes with \"number\": this question's answer is not a number."],
      [{ number: "1989" }, "\"number\" must be one JSON number"],
      [{ number: 5, unit: 7 }, "\"unit\" must be a text"],
    ];
    for (const [fields, words] of own) {
      const text = refusalOf(await call(workspace, "update_question", { quizId, questionId: open, ...fields }));
      expect(text).toContain("Nothing was changed: ");
      expect(text).toContain(words);
    }
    expect(round("standard").questions[0]?.answer).toEqual({ type: "open", text: "The Seine" });
    expect(workspace.writes).toBe(0);
  });

  it("cuts a long answer and says so", async () => {
    const { workspace, quizId, round } = await exampleWorkspace();
    const result = await call(workspace, "update_question", { quizId, questionId: round("standard").questions[0]?.id, a: "long ".repeat(100) });
    expect(result.text).toContain("Round 1, question 1: The text was longer than 300 characters and was cut. Shorten it. (a)");
    expect((round("standard").questions[0]?.answer["text"] as string).length).toBeLessThanOrEqual(300);
  });

  it("sets a number with its unit, in any free round", async () => {
    const { workspace, quizId, round } = await exampleWorkspace();
    const tiebreak = round("tiebreak").questions[0]?.id;
    await call(workspace, "update_question", { quizId, questionId: tiebreak, number: 1990.12345, unit: " AD " });
    expect(round("tiebreak").questions[0]?.answer).toEqual({ type: "number", value: 1990.123, unit: "AD" });
    const note = await call(workspace, "update_question", { quizId, questionId: tiebreak, number: 1e15 });
    expect(note.text).toContain("1000000000000000 is not allowed here (numbers from -1000000000000 to 1000000000000, with at most 3 decimals); 1000000000000 was used. (number)");
    expect(round("tiebreak").questions[0]?.answer).toEqual({ type: "number", value: 1e12, unit: "AD" });
    await call(workspace, "update_question", { quizId, questionId: tiebreak, unit: "" });
    expect(round("tiebreak").questions[0]?.answer).toEqual({ type: "number", value: 1e12 });
    const long = await call(workspace, "update_question", { quizId, questionId: tiebreak, unit: "kilometres per second squared" });
    expect(long.text).toContain("The text was longer than 20 characters and was cut. Shorten it. (unit)");
    // In the tiebreak a bare number is the number to come closest to; a text is an open answer.
    await call(workspace, "update_question", { quizId, questionId: tiebreak, a: 42 });
    expect(round("tiebreak").questions[0]?.answer).toMatchObject({ type: "number", value: 42 });
    await call(workspace, "update_question", { quizId, questionId: tiebreak, a: "About forty" });
    expect(round("tiebreak").questions[0]?.answer).toEqual({ type: "open", text: "About forty" });
    const standard = round("standard").questions[0]?.id;
    await call(workspace, "update_question", { quizId, questionId: standard, number: 777, unit: "km" });
    expect(round("standard").questions[0]?.answer).toEqual({ type: "number", value: 777, unit: "km" });
    await call(workspace, "update_question", { quizId, questionId: standard, a: 42 });
    expect(round("standard").questions[0]?.answer).toEqual({ type: "open", text: "42" });
  });

  it("sets a pyramid question's accepted answers, at least as many as its place asks for", async () => {
    const { workspace, quizId, round } = await exampleWorkspace();
    const third = round("pyramid").questions[2]?.id;
    expect((await call(workspace, "update_question", { quizId, questionId: third, accepted: ["Helium", "helium", "Neon", " Argon "] })).ok).toBe(true);
    expect(round("pyramid").questions[2]?.answer).toEqual({ type: "list", items: ["Helium", "Neon", "Argon"] });
    expect(refusalOf(await call(workspace, "update_question", { quizId, questionId: third, accepted: ["a", "A", "b"] }))).toContain("Round 2, question 3: Answers this Golden pyramid question asks for: 3, so \"accepted\" must list at least that many; it lists 2. (accepted)");
    expect(refusalOf(await call(workspace, "update_question", { quizId, questionId: third, accepted: "Helium" }))).toContain("This must be a list. (accepted)");
    const many = await call(workspace, "update_question", { quizId, questionId: third, accepted: Array.from({ length: 61 }, (_unused, index) => `gas ${String(index)}`) });
    expect(many.text).toContain("Entries a list may have: 60; only the first 60 were kept. (accepted)");
    for (const fields of [{ a: "Helium" }, { accepted: ["a", "b", "c"], a: "x" }, { digit: 3 }]) expect(refusalOf(await call(workspace, "update_question", { quizId, questionId: third, ...fields }))).toContain("A question of a \"pyramid\" round is answered with \"accepted\" only");
    expect(round("pyramid").questions[2]?.points).toEqual({ value: 3 });
  });

  it("sets a Safe question's digit, 0 to 9 only", async () => {
    const { workspace, quizId, round } = await exampleWorkspace();
    const questionId = round("safe").questions[2]?.id;
    expect((await call(workspace, "update_question", { quizId, questionId, digit: 0 })).ok).toBe(true);
    expect(round("safe").questions[2]?.answer).toEqual({ type: "digit", digit: 0 });
    for (const digit of [10, -1, 2.5, "x"]) expect(refusalOf(await call(workspace, "update_question", { quizId, questionId, digit }))).toContain("Round 3, question 3: A Safe question is answered with one digit. Set \"digit\" to a whole number from 0 to 9. (digit)");
    expect(refusalOf(await call(workspace, "update_question", { quizId, questionId, a: 7 }))).toBe("Nothing was changed: A question of a \"safe\" round is answered with \"digit\" only, not with \"a\".");
  });

  it("refuses an answer in a special round that has more questions than its shape", async () => {
    const quiz = await exampleQuiz();
    const pyramid = quiz.rounds[1];
    const extra = { ...(pyramid?.questions[0] ?? { kind: "text", prompt: "", answer: { type: "list", items: [] } }), id: "extra" };
    const broken: Quiz = { ...quiz, rounds: quiz.rounds.map((round) => (round === pyramid ? { ...round, questions: [...round.questions, extra] } : round)) };
    expect(refusalOf(await call(fakeWorkspace({ quizzes: [broken] }), "update_question", { quizId: quiz.id, questionId: "extra", accepted: ["a"] }))).toBe("Nothing was changed: This question's answer cannot be changed here.");
  });
});

describe("update_question: pictures by name", () => {
  it("gives a text question its picture and hands the file to the workspace", async () => {
    const { workspace, quizId, round } = await exampleWorkspace();
    const questionId = round("standard").questions[0]?.id;
    const result = await call(workspace, "update_question", { quizId, questionId, picture: "Eiffel Tower", answerPicture: { of: "France", show: "flag" } });
    expect(result.text).toBe("The question was changed. Pictures fetched: 2.");
    const after = round("standard").questions[0];
    expect(after).toMatchObject({ kind: "picture", prompt: "Which river flows through Paris?", answer: { type: "open", text: "The Seine" } });
    expect(workspace.mediaOf(quizId).map((entry) => entry.id)).toEqual([after?.media?.id, after?.answerMedia?.id]);
    // Another picture for a picture question: the kind stays.
    await call(workspace, "update_question", { quizId, questionId, picture: { flag: "fr" } });
    expect(round("standard").questions[0]).toMatchObject({ kind: "picture" });
    expect(round("standard").questions[0]?.media?.id).not.toBe(after?.media?.id);
  });

  it("removes pictures with clear: the question is a text question again", async () => {
    const { workspace, quizId, round } = await exampleWorkspace();
    const questionId = round("standard").questions[0]?.id;
    await call(workspace, "update_question", { quizId, questionId, picture: "Eiffel Tower", answerPicture: "Paris" });
    expect((await call(workspace, "update_question", { quizId, questionId, clear: ["picture", "answerPicture"] })).ok).toBe(true);
    const after = round("standard").questions[0];
    expect(after).toMatchObject({ kind: "text", prompt: "Which river flows through Paris?" });
    expect(after).not.toHaveProperty("media");
    expect(after).not.toHaveProperty("answerMedia");
    // Nothing to remove: still fine.
    expect((await call(workspace, "update_question", { quizId, questionId, clear: ["picture"] })).ok).toBe(true);
  });

  it("refuses a name that is no picture, a picture that does not exist, and rounds that show none", async () => {
    const { workspace, quizId, round } = await exampleWorkspace({ missingPicture: (picture) => (picture.ref.from === "flag" ? { level: "error", path: picture.path, code: "picture-no-flag", values: { ...picture.place, code: picture.ref.code } } : undefined) });
    const questionId = round("standard").questions[0]?.id;
    expect(refusalOf(await call(workspace, "update_question", { quizId, questionId, picture: "https://example.com/cat.jpg" }))).toContain("\"https://example.com/cat.jpg\" names no picture Quizmage can fetch.");
    expect(refusalOf(await call(workspace, "update_question", { quizId, questionId, answerPicture: { flag: "not a code" } }))).toContain("names no picture Quizmage can fetch. Write the exact title");
    const missing = refusalOf(await call(workspace, "update_question", { quizId, questionId, picture: { flag: "zz" } }));
    expect(missing).toContain("Nothing was changed: these pictures could not be had.");
    expect(missing).toContain("Round 1, question 1: FlagCDN has no flag \"zz\".");
    expect(round("standard").questions[0]?.kind).toBe("text");
    for (const kind of ["pyramid", "tiebreak", "laugh"]) expect(refusalOf(await call(workspace, "update_question", { quizId, questionId: round(kind).questions[0]?.id, picture: "Eiffel Tower" }))).toBe("Nothing was changed: pictures are shown only in standard and Safe rounds, not in this round.");
    expect((await call(workspace, "update_question", { quizId, questionId: round("safe").questions[0]?.id, picture: "Triangle" })).ok).toBe(true);
    expect(round("safe").questions[0]).toMatchObject({ kind: "picture", answer: { type: "digit", digit: 3 } });
  });

  it("never puts a picture over a question's own audio or video", async () => {
    const env = { ids: sequentialIds("a"), registries: createRegistries() };
    const quiz = await exampleQuiz();
    const withAudio = addQuestion(quiz, quiz.rounds[0]?.id ?? "", { kind: "audio" }, env);
    const audio = withAudio.rounds[0]?.questions.at(-1);
    const seeded = editQuestion(withAudio, audio?.id ?? "", { media: { id: "song" }, answer: { type: "open", text: "A song" } });
    const media: MediaEntry[] = [{ id: "song", type: "audio", mime: "audio/mpeg", name: "song.mp3", bytes: 10, seconds: 20 }];
    const workspace = fakeWorkspace({ quizzes: [seeded], media: { [quiz.id]: media } });
    expect(refusalOf(await call(workspace, "update_question", { quizId: quiz.id, questionId: audio?.id, picture: "Eiffel Tower" }))).toBe("Nothing was changed: this question plays its own audio file and cannot show a picture too. Take it off first with set_media with `remove`. An \"answerPicture\" can still be set.");
    expect(refusalOf(await call(workspace, "update_question", { quizId: quiz.id, questionId: audio?.id, clear: ["picture"] }))).toBe("Nothing was changed: this question's file is audio, not a picture. Take it off with set_media with `remove`.");
    expect((await call(workspace, "update_question", { quizId: quiz.id, questionId: audio?.id, answerPicture: "Eiffel Tower", q: "" })).ok).toBe(true);
    expect(workspace.quiz(quiz.id).rounds[0]?.questions.at(-1)).toMatchObject({ kind: "audio", media: { id: "song" }, prompt: "" });
  });
});
