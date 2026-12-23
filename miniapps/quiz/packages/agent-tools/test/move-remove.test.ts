import { MAX_QUESTIONS_PER_ROUND, type Quiz } from "@simeonts/quizzard-quiz-core";
import { describe, expect, it } from "vitest";
import { type FakeWorkspace, fakeWorkspace } from "../src/fake.ts";
import type { Workspace } from "../src/index.ts";
import { call, dataOf, draftQuestions, exampleQuiz, exampleWorkspace, refusalOf, textIn } from "./helpers.ts";

/** The kinds of a quiz's rounds, in order. */
const kinds = (workspace: FakeWorkspace, quizId: string): string[] => workspace.quiz(quizId).rounds.map((round) => round.kind);

describe("move_item: rounds", () => {
  it("moves a round to a position, counted from 1", async () => {
    const { workspace, quizId, round } = await exampleWorkspace();
    const result = await call(workspace, "move_item", { quizId, id: round("safe").id, position: 1 });
    expect(result.text).toBe("The round is now at position 1.");
    expect(dataOf(result)).toEqual({ roundId: round("safe").id, position: 1 });
    expect(kinds(workspace, quizId)).toEqual(["safe", "standard", "pyramid", "laugh", "tiebreak"]);
  });

  it("never moves a round after the tiebreak, and says where it went", async () => {
    const { workspace, quizId, round } = await exampleWorkspace();
    const result = await call(workspace, "move_item", { quizId, id: round("standard").id, position: 99 });
    expect(result.text).toBe("The round is now at position 4 (not 99: the quiz has 5 rounds, and no round goes after the tiebreak).");
    expect(kinds(workspace, quizId)).toEqual(["pyramid", "safe", "laugh", "standard", "tiebreak"]);
  });

  it("refuses to move the tiebreak, and a round into a round", async () => {
    const { workspace, quizId, round } = await exampleWorkspace();
    expect(refusalOf(await call(workspace, "move_item", { quizId, id: round("tiebreak").id, position: 1 }))).toBe("Nothing was changed: the tiebreak always stays last, after the played rounds.");
    expect(refusalOf(await call(workspace, "move_item", { quizId, id: round("safe").id, toRoundId: round("standard").id }))).toContain("\"toRoundId\" is for moving a question into another round, and this id is a round's.");
    expect(workspace.writes).toBe(0);
  });

  it("says when the round is already there", async () => {
    const { workspace, quizId, round } = await exampleWorkspace();
    expect((await call(workspace, "move_item", { quizId, id: round("pyramid").id, position: 2 })).text).toBe("Nothing to change: the round is already at position 2.");
    expect(workspace.writes).toBe(0);
  });
});

describe("move_item: questions", () => {
  it("moves a question within its round", async () => {
    const { workspace, quizId, round } = await exampleWorkspace();
    const first = round("standard").questions[0]?.id;
    const result = await call(workspace, "move_item", { quizId, id: first, position: 3 });
    expect(result.text).toBe("The question is now number 3 of 5 in its round.");
    expect(dataOf(result)).toEqual({ questionId: first, roundId: round("standard").id, position: 3 });
    expect(round("standard").questions[2]?.id).toBe(first);
    expect((await call(workspace, "move_item", { quizId, id: first, position: 99 })).text).toBe("The question is now number 5 of 5 in its round.");
    expect((await call(workspace, "move_item", { quizId, id: first, position: 5 })).text).toBe("Nothing to change: the question is already at position 5.");
  });

  it("moves a question into another round, at its end unless a position is given", async () => {
    const { workspace, quizId, round } = await exampleWorkspace();
    const added = dataOf(await call(workspace, "add_round", { quizId, round: { name: "Second", questions: draftQuestions(2) } }));
    const target = textIn(added, "roundId");
    const [first, second] = round("standard").questions.map((question) => question.id);
    expect((await call(workspace, "move_item", { quizId, id: first, toRoundId: target })).text).toBe("The question is now number 3 of 3 in the target round.");
    expect(dataOf(await call(workspace, "move_item", { quizId, id: second, toRoundId: target, position: 1 }))).toEqual({ questionId: second, roundId: target, position: 1 });
    expect(round("standard").questions).toHaveLength(3);
    // Into the tiebreak and out of it, while it keeps one question.
    const tiebreak = round("tiebreak").id;
    expect((await call(workspace, "move_item", { quizId, id: first, toRoundId: tiebreak })).ok).toBe(true);
    expect(round("tiebreak").questions.at(-1)?.id).toBe(first);
  });

  it("refuses to move questions of special rounds: in, out or around", async () => {
    const { workspace, quizId, round } = await exampleWorkspace();
    const standard = round("standard").questions[0]?.id;
    expect(refusalOf(await call(workspace, "move_item", { quizId, id: round("pyramid").questions[0]?.id, position: 2 }))).toBe("Nothing was changed: the questions of a \"pyramid\" round keep their places (each place has its own rule).");
    expect(refusalOf(await call(workspace, "move_item", { quizId, id: standard, toRoundId: round("safe").id }))).toBe("Nothing was changed: a \"safe\" round has a fixed shape — exactly 5 questions, so no question can be moved into it.");
    expect(refusalOf(await call(workspace, "move_item", { quizId, id: round("safe").questions[0]?.id, toRoundId: round("standard").id }))).toBe("Nothing was changed: a \"safe\" round has a fixed shape — exactly 5 questions, so no question can be moved out of it.");
    expect((await call(workspace, "move_item", { quizId, id: round("safe").questions[0]?.id, position: 3 })).ok).toBe(true);
    expect(workspace.writes).toBe(1);
  });

  it("refuses a full target round and the tiebreak's last question", async () => {
    const { workspace, quizId, round } = await exampleWorkspace();
    const added = dataOf(await call(workspace, "add_round", { quizId, round: { name: "Full", questions: draftQuestions(MAX_QUESTIONS_PER_ROUND) } }));
    expect(refusalOf(await call(workspace, "move_item", { quizId, id: round("standard").questions[0]?.id, toRoundId: textIn(added, "roundId") }))).toBe("Nothing was changed: the target round already has 50 questions, the most a round holds.");
    const tiebreak = round("tiebreak").questions.map((question) => question.id);
    for (const id of tiebreak.slice(1)) expect((await call(workspace, "move_item", { quizId, id, toRoundId: round("standard").id })).ok).toBe(true);
    expect(refusalOf(await call(workspace, "move_item", { quizId, id: tiebreak[0], toRoundId: round("standard").id }))).toBe("Nothing was changed: the round keeps at least 1 question, so its last one cannot be moved out.");
  });

  it("refuses an id that is neither, a bad position, a missing target and a call without a place", async () => {
    const { workspace, quizId, round } = await exampleWorkspace();
    const id = round("standard").questions[0]?.id;
    expect(refusalOf(await call(workspace, "move_item", { quizId, id: "nope", position: 1 }))).toBe("The quiz has no round and no question with id \"nope\". Call get_quiz for round ids and get_round for question ids.");
    for (const position of [0, -1, 1.5]) expect(refusalOf(await call(workspace, "move_item", { quizId, id, position }))).toContain("\"position\" must be a whole number from 1.");
    expect(refusalOf(await call(workspace, "move_item", { quizId, id, position: "2" }))).toContain("\"position\" must be a number, without quotes.");
    expect(refusalOf(await call(workspace, "move_item", { quizId, id }))).toContain("Give \"position\" (where it should be, from 1), or \"toRoundId\"");
    expect(refusalOf(await call(workspace, "move_item", { quizId, id, toRoundId: "nope" }))).toContain("The quiz has no round with id \"nope\".");
    const quiz = await exampleQuiz();
    const busy = fakeWorkspace({ quizzes: [quiz], refuses: "busy" });
    expect(refusalOf(await call(busy, "move_item", { quizId: quiz.id, id: quiz.rounds[0]?.questions[0]?.id, position: 2 }))).toContain("the app cannot take a change right now");
    expect(refusalOf(await call(busy, "move_item", { quizId: quiz.id, id: quiz.rounds[0]?.id, position: 2 }))).toContain("the app cannot take a change right now");
  });
});

describe("remove_item", () => {
  it("removes a question at once, without asking the person", async () => {
    const { workspace, quizId, round } = await exampleWorkspace();
    const id = round("standard").questions[0]?.id;
    const result = await call(workspace, "remove_item", { quizId, what: "question", id });
    expect(result.text).toBe("The question was removed; the round now has 4.");
    expect(dataOf(result)).toEqual({ roundId: round("standard").id });
    expect(round("standard").questions.map((question) => question.id)).not.toContain(id);
    expect(workspace.asked).toEqual([]);
  });

  it("refuses to remove a question of a special round, and the tiebreak's last one", async () => {
    const { workspace, quizId, round } = await exampleWorkspace();
    expect(refusalOf(await call(workspace, "remove_item", { quizId, what: "question", id: round("pyramid").questions[0]?.id }))).toBe("Nothing was removed: a \"pyramid\" round has a fixed shape — exactly 4 questions — so none can be removed. Change it with update_question, or remove the whole round.");
    expect(refusalOf(await call(workspace, "remove_item", { quizId, what: "question", id: round("laugh").questions[0]?.id }))).toContain("exactly 1 question —");
    const tiebreak = round("tiebreak").questions.map((question) => question.id);
    for (const id of tiebreak.slice(1)) expect((await call(workspace, "remove_item", { quizId, what: "question", id })).ok).toBe(true);
    expect(refusalOf(await call(workspace, "remove_item", { quizId, what: "question", id: tiebreak[0] }))).toBe("Nothing was removed: this round keeps at least 1 question. Remove the whole round instead (\"what\": \"round\"), or change the question with update_question.");
    expect(refusalOf(await call(workspace, "remove_item", { quizId, what: "question", id: "nope" }))).toContain("The quiz has no question with id \"nope\".");
  });

  it("deletes a round only after the person said yes in the app", async () => {
    const { workspace, quizId, round } = await exampleWorkspace();
    const roundId = round("pyramid").id;
    const result = await call(workspace, "remove_item", { quizId, what: "round", id: roundId });
    expect(result.text).toBe("The person agreed: the round was deleted with its questions (4).");
    expect(workspace.asked).toEqual([{ what: "round", quizId, roundId }]);
    expect(kinds(workspace, quizId)).toEqual(["standard", "safe", "laugh", "tiebreak"]);
    expect((await call(workspace, "remove_item", { quizId, what: "round", id: round("tiebreak").id })).ok).toBe(true);
    expect(kinds(workspace, quizId)).toEqual(["standard", "safe", "laugh"]);
  });

  const SAID_NO = "Nothing was deleted: the person said no in the app. Do not ask again: the app will not ask them about this a second time while you are connected. If they change their mind, they delete it themselves in the app.";

  it("deletes nothing when the person says no, and tells the assistant so", async () => {
    const { workspace, quizId, round } = await exampleWorkspace({ confirms: false });
    expect(refusalOf(await call(workspace, "remove_item", { quizId, what: "round", id: round("safe").id }))).toBe(SAID_NO);
    expect(refusalOf(await call(workspace, "remove_item", { quizId, what: "quiz" }))).toBe(SAID_NO);
    expect(workspace.asked).toEqual([{ what: "round", quizId, roundId: round("safe").id }, { what: "quiz", quizId }]);
    expect(workspace.quiz(quizId).rounds).toHaveLength(5);
    expect(workspace.writes).toBe(0);
  });

  it("deletes the round as the quiz is after the person answered, not as it was before", async () => {
    const quiz = await exampleQuiz();
    const inner = fakeWorkspace({ quizzes: [quiz] });
    const roundId = quiz.rounds[1]?.id ?? "";
    // While the sheet is open the person renames the quiz and removes the round themselves.
    const meanwhile = (change: (now: Quiz) => Quiz): Workspace => {
      const fresh = fakeWorkspace({ quizzes: [quiz] });
      return { ...fresh, confirm: async () => { await fresh.replace(change(fresh.quiz(quiz.id))); return "yes" as const; }, replace: (next, pictures) => inner.replace(next, pictures), read: (id) => fresh.read(id) };
    };
    const renamed = meanwhile((now) => ({ ...now, name: "Renamed meanwhile" }));
    expect((await call(renamed, "remove_item", { quizId: quiz.id, what: "round", id: roundId })).ok).toBe(true);
    expect(inner.quiz(quiz.id)).toMatchObject({ name: "Renamed meanwhile" });
    expect(inner.quiz(quiz.id).rounds).toHaveLength(4);
    const removed = meanwhile((now) => ({ ...now, rounds: now.rounds.filter((round) => round.id !== roundId) }));
    expect((await call(removed, "remove_item", { quizId: quiz.id, what: "round", id: roundId })).text).toBe("The round is already gone.");
    const gone: Workspace = { ...fakeWorkspace({ quizzes: [quiz] }), confirm: () => Promise.resolve("yes" as const), read: (() => { let reads = 0; return () => Promise.resolve((reads += 1) === 1 ? { quiz, media: [], isOpen: true } : undefined); })() };
    expect(refusalOf(await call(gone, "remove_item", { quizId: quiz.id, what: "round", id: roundId }))).toContain("There is no quiz with id");
  });

  it("deletes a whole quiz only after the person said yes", async () => {
    const { workspace, quizId } = await exampleWorkspace();
    const result = await call(workspace, "remove_item", { quizId, what: "quiz", id: quizId });
    expect(result.text).toBe("The person agreed: the quiz was deleted.");
    expect(workspace.asked).toEqual([{ what: "quiz", quizId }]);
    expect(dataOf(await call(workspace, "list_quizzes", {}))).toEqual({ quizzes: [] });
  });

  it("refuses a call that does not say what, or names the wrong thing", async () => {
    const { workspace, quizId, round } = await exampleWorkspace();
    expect(refusalOf(await call(workspace, "remove_item", { quizId, what: "everything" }))).toContain("\"what\" must be one of: question, round, quiz; not \"everything\".");
    expect(refusalOf(await call(workspace, "remove_item", { quizId, what: "round" }))).toContain("\"id\" is required: the id of the round to remove.");
    expect(refusalOf(await call(workspace, "remove_item", { quizId, what: "quiz", id: round("safe").id }))).toContain("\"what\" is \"quiz\", but \"id\" is not the quiz's id.");
    expect(refusalOf(await call(workspace, "remove_item", { quizId, what: "round", id: "nope" }))).toContain("The quiz has no round with id \"nope\".");
    expect(workspace.asked).toEqual([]);
  });

  it("says why when the app does not take the change", async () => {
    const quiz = await exampleQuiz();
    const busy = fakeWorkspace({ quizzes: [quiz], refuses: "busy" });
    expect(refusalOf(await call(busy, "remove_item", { quizId: quiz.id, what: "quiz" }))).toContain("the app cannot take a change right now");
    expect(refusalOf(await call(busy, "remove_item", { quizId: quiz.id, what: "round", id: quiz.rounds[0]?.id }))).toContain("the app cannot take a change right now");
    expect(refusalOf(await call(busy, "remove_item", { quizId: quiz.id, what: "question", id: quiz.rounds[0]?.questions[0]?.id }))).toContain("the app cannot take a change right now");
    const pictures = fakeWorkspace({ quizzes: [quiz], refuses: "pictures" });
    expect((await call(pictures, "remove_item", { quizId: quiz.id, what: "quiz" })).ok).toBe(true);
  });
});

describe("open_in_app", () => {
  it("shows a quiz, a round or a question — a question with its round", async () => {
    const { workspace, quizId, round } = await exampleWorkspace();
    const roundId = round("standard").id;
    const questionId = round("standard").questions[1]?.id;
    expect((await call(workspace, "open_in_app", { quizId })).text).toBe("It is on the person's screen now.");
    expect(dataOf(await call(workspace, "open_in_app", { quizId, roundId }))).toEqual({ quizId, roundId });
    expect(dataOf(await call(workspace, "open_in_app", { quizId, questionId }))).toEqual({ quizId, roundId, questionId });
    expect((await call(workspace, "open_in_app", { quizId, roundId, questionId })).ok).toBe(true);
    expect(workspace.opened).toEqual([{ quizId }, { quizId, roundId }, { quizId, roundId, questionId }, { quizId, roundId, questionId }]);
    expect(workspace.writes).toBe(0);
  });

  it("refuses what is not there, a question of another round, and says when the app cannot show it", async () => {
    const { workspace, quizId, round } = await exampleWorkspace();
    expect(refusalOf(await call(workspace, "open_in_app", { quizId, roundId: "nope" }))).toContain("The quiz has no round with id \"nope\".");
    expect(refusalOf(await call(workspace, "open_in_app", { quizId, questionId: "nope" }))).toContain("The quiz has no question with id \"nope\".");
    expect(refusalOf(await call(workspace, "open_in_app", { quizId, roundId: round("safe").id, questionId: round("standard").questions[0]?.id }))).toContain("the question is not in that round");
    expect(workspace.opened).toEqual([]);
    const quiz = await exampleQuiz();
    const playing = fakeWorkspace({ quizzes: [quiz], canOpen: false });
    expect(refusalOf(await call(playing, "open_in_app", { quizId: quiz.id }))).toBe("Nothing was shown: the app cannot change its screen right now (a game is being played, or a window is open). The person can open it themselves.");
  });
});

describe("the fake workspace", () => {
  it("throws when a test asks for a quiz it does not hold, and gives new ids no seeded quiz uses", async () => {
    const quiz = await exampleQuiz();
    const workspace = fakeWorkspace({ quizzes: [quiz] });
    expect(() => workspace.quiz("nope")).toThrow("fake workspace: no quiz nope");
    const used = new Set([quiz.id, ...quiz.rounds.flatMap((round) => [round.id, ...round.questions.map((question) => question.id)])]);
    expect(used.has(workspace.ids())).toBe(false);
    expect(await workspace.replace({ ...quiz, id: "other" })).toEqual({ ok: false, reason: "gone" });
    expect(await workspace.remove("other")).toEqual({ ok: false, reason: "gone" });
    expect(await workspace.names.tiebreak("de")).toBe("Tiebreak");
    expect(workspace.mediaOf("other")).toEqual([]);
  });
});
