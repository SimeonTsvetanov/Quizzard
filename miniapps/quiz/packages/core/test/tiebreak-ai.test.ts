// The tiebreak questions an AI writes after a quiz is made (DECISIONS 2026-12-02): "Write rounds with AI" asks
// for the ones a quiz lacks to have 5 (as the list's last item) and reads them; "Write tiebreak questions with
// AI" asks for them alone; both fill the tiebreak's empty questions first (core fillTiebreak).
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import * as core from "../src/index.ts";
import { type DraftOptions, type QuizWishes, addRoundsPrompt, addTiebreakPrompt, issueText, issuesForAssistant, readPasted, roundsFromDraft, tiebreakFromDraft } from "../src/draft/index.ts";
import { testEnv } from "./helpers.ts";

const OPTIONS: DraftOptions = { now: "2026-12-02T10:00:00.000Z", language: "en", quizName: "New quiz", roundName: (number) => `Round ${String(number)}` };
const WISHES: QuizWishes = { topic: "", audience: "friends", difficulty: "medium", name: "", language: "en", rounds: 2, perRound: 3, answers: ["open"], seconds: 30, points: 1, specials: [], pictures: true, extra: "" };

/** A finished tiebreak question: a text and a number. */
const written = (prompt: string, value = 1): core.Question => ({ id: `w-${prompt}`, kind: "text", prompt, answer: { type: "number", value } });

/** The tiebreak of a quiz. */
const tiebreakIn = (quiz: core.Quiz): core.Round | undefined => core.tiebreakOf(quiz, core.createRegistries().rounds);

/** A quiz with one round, named "Краставица"; with a tiebreak of the given questions when they are given. */
function quizWith(questions?: readonly core.Question[], env: core.Env = testEnv("q")): core.Quiz {
  const quiz = core.addRound(core.createQuiz({ name: "Краставица", language: "bg", now: OPTIONS.now }, env), "Round 1", env);
  const withRound = core.addQuestion(quiz, quiz.rounds[0]?.id ?? "", {}, env);
  if (questions === undefined) return withRound;
  const made = core.addTiebreak(withRound, "Дузпи", env);
  return { ...made, rounds: made.rounds.map((round) => (round.kind === "tiebreak" ? { ...round, questions } : round)) };
}

/** `count` empty Number questions, as Add question leaves them. */
function blanks(count: number, env: core.Env = testEnv("b")): core.Question[] {
  return Array.from({ length: count }, () => core.newQuestion("text", "number", env) ?? written("never"));
}

/** What a draft reading noted, as `level:path:code`. */
const notes = (result: { readonly issues: readonly { level: string; path: string; code: string }[] }): readonly string[] => result.issues.map((issue) => `${issue.level}:${issue.path}:${issue.code}`);

/** A pasted answer, as the creator reads it. */
function draftOf(text: string): Readonly<Record<string, unknown>> {
  const read = readPasted(text);
  if (!read.ok) throw new Error(read.reason);
  return read.draft;
}

describe("how many tiebreak questions a quiz lacks, and which are empty", () => {
  it("counts the ones the shootout can play: none = 5, 3 of 5 written = 2, 6 = 0", () => {
    expect(core.missingTiebreak(quizWith())).toBe(5);
    expect(core.missingTiebreak(quizWith([written("A"), written("B"), written("C"), ...blanks(2)]))).toBe(2);
    expect(core.missingTiebreak(quizWith(["A", "B", "C", "D", "E", "F"].map((prompt) => written(prompt))))).toBe(0);
  });

  it("a question is empty only as Add question leaves it: a Number with nothing written", () => {
    const [blank] = blanks(1);
    if (!blank) throw new Error("no blank");
    expect(core.isBlankTiebreakQuestion(blank)).toBe(true);
    expect(core.isBlankTiebreakQuestion({ ...blank, prompt: "Begun" })).toBe(false);
    expect(core.isBlankTiebreakQuestion({ ...blank, answer: { type: "number", unit: "m" } })).toBe(false);
    expect(core.isBlankTiebreakQuestion({ ...blank, answer: { type: "number", value: 0 } })).toBe(false);
    expect(core.isBlankTiebreakQuestion({ ...blank, note: "host" })).toBe(false);
    expect(core.isBlankTiebreakQuestion({ ...blank, answer: { type: "open", text: "" } })).toBe(false);
  });
});

describe("fillTiebreak: the new questions into the quiz's tiebreak", () => {
  const news = ["N1", "N2", "N3", "N4", "N5"].map((prompt) => written(prompt));

  it("a quiz without a tiebreak gets one, named in its language, holding only them", () => {
    const filled = core.fillTiebreak(quizWith(), news.slice(0, 2), "Дузпи", testEnv("f"));
    const round = tiebreakIn(filled);
    expect([round?.name, round?.questions.map((question) => question.prompt)]).toEqual(["Дузпи", ["N1", "N2"]]);
    expect(filled.rounds.at(-1)).toBe(round);
  });

  it("they take the empty questions' places first, in order, then follow; what the author wrote stays", () => {
    const quiz = quizWith([...blanks(1), written("Own"), ...blanks(2)]);
    const round = tiebreakIn(core.fillTiebreak(quiz, news, "Дузпи", testEnv("f")));
    expect(round?.questions.map((question) => question.prompt)).toEqual(["N1", "Own", "N2", "N3", "N4", "N5"]);
    expect(round?.id).toBe(tiebreakIn(quiz)?.id);
    expect(core.missingTiebreak(core.fillTiebreak(quizWith(blanks(5)), news, "Дузпи"))).toBe(0);
  });

  it("no new question changes nothing; past 50 the rest are left out", () => {
    const quiz = quizWith([written("Own")]);
    expect(core.fillTiebreak(quiz, [], "Дузпи")).toBe(quiz);
    const full = quizWith(Array.from({ length: core.MAX_QUESTIONS_PER_ROUND - 1 }, (_unused, index) => written(`O${String(index)}`)));
    expect(tiebreakIn(core.fillTiebreak(full, news, "Дузпи"))?.questions).toHaveLength(core.MAX_QUESTIONS_PER_ROUND);
  });

  it("any mix: never more than 50, the author's questions kept in order, every new one used while there is room", () => {
    const question = fc.oneof(fc.constant("blank"), fc.constant("own"));
    fc.assert(fc.property(fc.array(question, { maxLength: 55 }), fc.integer({ min: 0, max: 8 }), (kinds, count) => {
      const env = testEnv("p");
      const own = kinds.map((kind, index) => (kind === "own" ? written(`O${String(index)}`) : blanks(1, env)[0] ?? written("x")));
      const quiz = quizWith(own.slice(0, core.MAX_QUESTIONS_PER_ROUND));
      const added = Array.from({ length: count }, (_unused, index) => written(`N${String(index)}`));
      const after = tiebreakIn(core.fillTiebreak(quiz, added, "Дузпи", env))?.questions ?? [];
      const authors = (list: readonly core.Question[]): string[] => list.filter((one) => one.prompt.startsWith("O")).map((one) => one.prompt);
      expect(after.length).toBeLessThanOrEqual(core.MAX_QUESTIONS_PER_ROUND);
      expect(authors(after)).toEqual(authors(tiebreakIn(quiz)?.questions ?? []));
      const room = core.MAX_QUESTIONS_PER_ROUND - authors(tiebreakIn(quiz)?.questions ?? []).length;
      expect(after.filter((one) => one.prompt.startsWith("N"))).toHaveLength(Math.min(count, room));
    }), { seed: 20261202 });
  });
});

describe("Write rounds with AI: the tiebreak questions the quiz lacks", () => {
  it("an empty quiz is asked for 5, as the list's last item; their numbers may have decimals", () => {
    const prompt = addRoundsPrompt(quizWith(), WISHES);
    expect(prompt).toContain("- Tiebreak: exactly 5 new tiebreak questions, as the list's last item (see \"Tiebreak questions\")");
    expect(prompt).toContain("The quiz has 0 of the 5 tiebreak questions it needs: write exactly 5 new ones, in the same list as its LAST item: `{ \"type\": \"tiebreak\", \"questions\": [ { \"q\": \"…\", \"number\": 1989 } ] }`");
    expect(prompt).toContain("It is no round: do not count it among the new rounds.");
    expect(prompt).toContain("It has no tiebreak questions yet.");
    expect(prompt).toContain("All numbers are whole numbers, except a tiebreak `number`.");
  });

  it("a quiz with 3 is asked for the 2 it lacks, and its 3 are listed so none is repeated (its empty ones are not)", () => {
    const prompt = addRoundsPrompt(quizWith([written("Year of the moon landing?"), ...blanks(2), written("Bones?"), written("Piano keys?")]), WISHES);
    expect(prompt).toContain("write exactly 2 new ones");
    expect(prompt).toContain("Its tiebreak questions so far — do not repeat one:\n\n1. Year of the moon landing?\n2. Bones?\n3. Piano keys?");
    expect(addRoundsPrompt(quizWith([written("A"), written("B"), written("C"), written("D")]), WISHES)).toContain("exactly 1 new tiebreak question, as");
  });

  it("a quiz with 5 is asked nothing about them, as before", () => {
    const prompt = addRoundsPrompt(quizWith(["A", "B", "C", "D", "E"].map((one) => written(one))), WISHES);
    expect(prompt.toLowerCase()).not.toContain("tiebreak");
    expect(prompt).toContain("All numbers are whole numbers.");
  });

  it("reads the list's tiebreak item (no note: that is where it was asked for), or a `tiebreak` list beside the rounds", () => {
    const answer = [{ name: "A", questions: [{ q: "?", a: "!" }] }, { type: "tiebreak", questions: [1989, 206, 88, 1971, 8848.86].map((number) => ({ q: `${String(number)}?`, number })) }];
    const result = roundsFromDraft(draftOf(JSON.stringify(answer)), quizWith(), OPTIONS, testEnv("r"));
    expect(result.rounds?.map((round) => round.name)).toEqual(["A"]);
    expect(result.tiebreak?.map((question) => question.answer)).toEqual([1989, 206, 88, 1971, 8848.86].map((value) => ({ type: "number", value })));
    expect(notes(result)).toEqual([]);
    const object = roundsFromDraft(draftOf(JSON.stringify({ rounds: [answer[0]], tiebreak: [{ q: "Year?", number: 1989 }] })), quizWith(), OPTIONS, testEnv("r"));
    expect(object.tiebreak?.map((question) => question.prompt)).toEqual(["Year?"]);
  });

  it("an answer of rounds only still works: no tiebreak questions, nothing said", () => {
    const result = roundsFromDraft(draftOf(JSON.stringify([{ name: "A", questions: [{ q: "?", a: "!" }] }])), quizWith(), OPTIONS, testEnv("r"));
    expect([result.rounds?.length, result.tiebreak, notes(result)]).toEqual([1, undefined, []]);
  });

  it("a second tiebreak item is left out (said); one that cannot be played is left out too", () => {
    const item = (q: string, number: unknown): object => ({ type: "tiebreak", questions: [{ q, number }] });
    const result = roundsFromDraft({ rounds: [{ name: "A", questions: [{ q: "?", a: "!" }] }, item("Kept?", "about 5"), item("Second?", 2)] }, quizWith(), OPTIONS, testEnv("r"));
    expect(result.tiebreak).toBeUndefined();
    expect(notes(result)).toEqual(["fixed:rounds[1].questions[0].number:number-invalid", "fixed:rounds[2]:tiebreak-twice"]);
  });
});

describe("Write tiebreak questions with AI", () => {
  const chosen: QuizWishes = { ...WISHES, language: "bg", perRound: 2, pictures: false, ui: "en", extra: "about vegetables" };

  it("asks for the chosen number in the quiz's language, without pictures, listing its tiebreak and rounds", () => {
    const prompt = addTiebreakPrompt(quizWith([written("Колко са костите?"), ...blanks(4)]), chosen);
    expect(prompt).toContain("# Add tiebreak questions to a Quizmage quiz");
    expect(prompt).toContain("- Exactly 2 new tiebreak questions\n- Pictures: no\n- More wishes, in the person's words: about vegetables");
    expect(prompt).toContain("- Language of the questions: Bulgarian (\"bg\")");
    expect(prompt).toContain("Talk to the person in English.");
    expect(prompt).toContain("Its tiebreak questions so far — do not repeat one:\n\n1. Колко са костите?");
    expect(prompt).toContain("Its rounds — do not repeat a question of them either:\n\nRound 1 · Round 1");
    expect(prompt).toContain("Tiebreak questions are played only if two or more teams end level on first place");
    expect(prompt).toContain("\"number\": 1989");
    expect(prompt).toContain("ALL the new questions as one object: `{ \"questions\": [ { question }, … ] }` in ONE ```json code block");
    expect(prompt).not.toContain("Kinds of answer");
    expect(addTiebreakPrompt(quizWith(), { ...chosen, perRound: 1 })).toContain("- Exactly 1 new tiebreak question\n");
  });

  it("asks a German quiz's questions in German and talks German to a person whose app is in German", () => {
    const prompt = addTiebreakPrompt(quizWith(), { ...chosen, language: "de", ui: "de" });
    expect(prompt).toContain("- Language of the questions: German (\"de\")");
    expect(prompt).toContain("Talk to the person in German.");
  });

  it("reads `{ questions }`, a bare `{ tiebreak }` or a round holding them", () => {
    const list = [{ q: "Year?", number: 1989 }, { q: "Height?", number: 8848.86, unit: "m" }];
    for (const text of [JSON.stringify({ questions: list }), JSON.stringify({ tiebreak: list }), JSON.stringify([{ name: "x", questions: list }])]) {
      const result = tiebreakFromDraft(draftOf(text), quizWith(), testEnv("t"));
      expect(result.questions?.map((question) => question.answer)).toEqual([{ type: "number", value: 1989 }, { type: "number", value: 8848.86, unit: "m" }]);
    }
  });

  it("nothing usable stops it with a message for the assistant; so do no questions and too many for the room", () => {
    const none = tiebreakFromDraft({ questions: [{ q: "Year?", number: "about 1989" }] }, quizWith(), testEnv("t"));
    expect([none.questions, notes(none)]).toEqual([undefined, ["fixed:questions[0].number:number-invalid", "error:questions:tiebreak-few"]]);
    expect(issuesForAssistant(none.issues, "en", "questions")).toContain("New tiebreak questions asked for: 1, each with \"q\" and one \"number\"; the answer has 0 that can be played. (questions)");
    expect(notes(tiebreakFromDraft({ questions: [] }, quizWith(), testEnv("t")))).toEqual(["error:questions:no-questions"]);
    expect(notes(tiebreakFromDraft([], quizWith(), testEnv("t")))).toEqual(["error::not-object"]);
    const full = quizWith([...Array.from({ length: core.MAX_QUESTIONS_PER_ROUND - 1 }, (_unused, index) => written(`O${String(index)}`)), ...blanks(1)]);
    expect(notes(tiebreakFromDraft({ questions: [{ q: "A?", number: 1 }, { q: "B?", number: 2 }] }, full, testEnv("t")))).toEqual(["error:questions:questions-room"]);
    expect(tiebreakFromDraft({ questions: [{ q: "A?", number: 1 }] }, full, testEnv("t")).questions).toHaveLength(1);
  });

  it("says a short answer in Bulgarian too", () => {
    expect(issueText({ level: "error", path: "tiebreak", code: "tiebreak-few", values: { expected: 5, found: 2 } }, "bg")).toBe("Поискани нови въпроса за дузпи: 5, всеки с \"q\" и едно \"number\"; в отговора има 2, които могат да се играят. (tiebreak)");
  });

  it("any value: never throws, and whatever it gives is a playable question with a text, no more than the room", () => {
    const question = fc.record({ q: fc.oneof(fc.string(), fc.constant("Year?")), number: fc.oneof(fc.double(), fc.integer(), fc.string(), fc.constant(null)), a: fc.option(fc.string()), picture: fc.option(fc.string()) }, { requiredKeys: [] });
    const answer = fc.oneof(fc.record({ questions: fc.array(fc.oneof(question, fc.anything()), { maxLength: 60 }) }), fc.record({ tiebreak: fc.anything() }), fc.anything());
    fc.assert(fc.property(answer, (value) => {
      const result = tiebreakFromDraft(value, quizWith([written("Own")]), testEnv("t"));
      expect(result.questions === undefined || result.questions.length <= core.MAX_QUESTIONS_PER_ROUND - 1).toBe(true);
      for (const one of result.questions ?? []) {
        expect(one.prompt.trim()).not.toBe("");
        expect(one.media).toBeUndefined();
      }
    }), { seed: 20261202 });
  });
});
