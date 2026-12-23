// The draft an AI assistant writes (src/draft): it becomes a quiz the creator could have made, and
// what is wrong with it comes back as issues an assistant can act on.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import * as core from "../src/index.ts";
import { DRAFT_EXAMPLE, type DraftIssue, type DraftOptions, type QuizWishes, type RoundWishes, addQuestionsPrompt, addRoundPrompt, articleTitle, checkPrompt, commonsTitle, pictureFrom, picturesNeeded, draftGuide, fromDraft, issueText, issuesForAssistant, newQuizPrompt, questionsFromDraft, readCheck, readPasted, roundFromDraft } from "../src/draft/index.ts";
import { testEnv } from "./helpers.ts";

const OPTIONS: DraftOptions = { now: "2026-11-28T10:00:00.000Z", language: "en", quizName: "New quiz", roundName: (number) => `Round ${String(number)}` };

const make = (draft: unknown): ReturnType<typeof fromDraft> => fromDraft(draft, OPTIONS, testEnv());
const errors = (draft: unknown): readonly string[] => make(draft).issues.filter((issue) => issue.level === "error").map((issue) => `${issue.path}:${issue.code}`);
const roundOf = (questions: readonly unknown[], more: object = {}): object => ({ name: "Q", rounds: [{ name: "R", questions, ...more }] });
/** The choices of "Add a round with AI" for a standard round of `questions` questions. */
const oneRound = (questions = 5, more: Partial<RoundWishes> = {}): RoundWishes => ({ topic: "", audience: "friends", difficulty: "medium", language: "en", answers: ["open", "choice"], pictures: false, extra: "", round: { kind: "standard", questions, seconds: 30, points: 1 }, ...more });

describe("fromDraft: the guide's own example", () => {
  const result = make(DRAFT_EXAMPLE);
  const quiz = result.quiz;

  it("becomes a valid quiz file with no issue at all", () => {
    expect(result.issues).toEqual([]);
    expect(quiz).toBeDefined();
    if (quiz) expect(core.isQuizFile(core.toFile(quiz))).toBe(true);
  });

  it("has nothing left to finish: every question of every round is complete", () => {
    if (!quiz) throw new Error("no quiz");
    expect(core.unfinishedQuestions(quiz, core.defaultRegistries)).toEqual([]);
    expect(quiz.rounds.map((round) => round.kind)).toEqual(["standard", "pyramid", "safe", "laugh", "tiebreak"]);
  });

  it("reads each kind of answer of a standard round", () => {
    const [open, several, choice, truth, scored] = quiz?.rounds[0]?.questions ?? [];
    expect(open?.answer).toEqual({ type: "open", text: "The Seine" });
    expect(open?.explanation).toBe("It splits around two islands in the city centre.");
    expect(choice?.answer.type).toBe("choice");
    const options = choice?.answer["options"] as readonly { id: string; text: string }[];
    expect(options.map((option) => option.text)).toEqual(["World Cup", "Water Closet", "Wash Corner", "West Coast"]);
    expect(choice?.answer["correct"]).toEqual([options[1]?.id]);
    const severalOptions = several?.answer["options"] as readonly { id: string; text: string }[];
    expect(several?.answer["correct"]).toEqual([severalOptions[0]?.id, severalOptions[2]?.id]);
    expect(truth?.answer).toEqual({ type: "trueFalse", correct: false });
    expect(scored?.points).toEqual({ value: 2, note: "1 for the band, 1 for the song" });
    expect(scored?.seconds).toBe(45);
  });

  it("gives the special rounds the shape the creator gives them", () => {
    const [, pyramid, safe, laugh] = quiz?.rounds ?? [];
    expect(pyramid?.defaults).toEqual({ seconds: 60, points: { value: 1 }, questionKind: "text", answerType: "list" });
    expect(pyramid?.questions.map((question) => question.points?.value ?? 1)).toEqual([1, 2, 3, 4]);
    expect(safe?.data).toEqual({ bonus: 3 });
    expect(safe ? core.safeCode(safe) : []).toEqual([3, 4, 5, 6, 7]);
    expect(laugh?.questions).toHaveLength(1);
    expect(laugh?.questions[0]?.answer).toEqual({ type: "none" });
    expect(laugh ? core.laughPrizes(laugh) : null).toEqual({ first: 3, second: 1 });
    expect(laugh?.questions[0]?.points).toEqual({ value: 3 });
  });
});

describe("fromDraft: what stops a quiz", () => {
  it("something that is not an object, or has no rounds", () => {
    expect(errors("a quiz")).toEqual([":not-object"]);
    expect(errors({ name: "Q" })).toEqual(["rounds:no-rounds"]);
    expect(errors({ name: "Q", rounds: "many" })).toEqual(["rounds:wrong-type", "rounds:no-rounds"]);
  });

  it("a round of an unknown type, with the known ones named", () => {
    const result = make({ name: "Q", rounds: [{ type: "lightning", name: "R", questions: [] }] });
    expect(result.quiz).toBeUndefined();
    expect(issueText(result.issues[0] ?? { level: "error", path: "", code: "not-object", values: {} })).toBe('Round 1: Unknown round type "lightning". Use one of: standard, pyramid, safe, laugh, task. (rounds[0].type)');
  });

  it("a question without its text or without an answer — every one is reported, not only the first", () => {
    expect(errors(roundOf([{ a: "x" }, { q: "Why?" }, { q: "Fine?", a: "Yes" }]))).toEqual(["rounds[0].questions[0].q:question-no-text", "rounds[0].questions[1].a:answer-missing"]);
  });

  it("a multiple choice with too few options, an empty option, no right one, or a right one that is not there", () => {
    expect(errors(roundOf([{ q: "?", options: ["only"], correct: 1 }]))).toEqual(["rounds[0].questions[0].options:options-count"]);
    expect(errors(roundOf([{ q: "?", options: ["a", " "], correct: 1 }]))).toEqual(["rounds[0].questions[0].options[1]:option-empty"]);
    expect(errors(roundOf([{ q: "?", options: ["a", "b"] }]))).toEqual(["rounds[0].questions[0].correct:correct-missing"]);
    expect(errors(roundOf([{ q: "?", options: ["a", "b"], correct: 3 }]))).toEqual(["rounds[0].questions[0].correct:correct-unknown"]);
    expect(errors(roundOf([{ q: "?", options: ["a", "b"], correct: 0 }]))).toEqual(["rounds[0].questions[0].correct:correct-unknown"]);
  });

  it("a Golden pyramid or a Safe with the wrong number of questions", () => {
    expect(errors({ name: "Q", rounds: [{ type: "pyramid", name: "P", questions: [{ q: "?", accepted: ["a"] }] }] })).toEqual(["rounds[0].questions:wrong-count"]);
    expect(errors({ name: "Q", rounds: [{ type: "safe", name: "S", questions: [] }] })).toEqual(["rounds[0].questions:wrong-count"]);
  });

  it("a pyramid question with fewer accepted answers than it asks for, and a Safe answer that is not one digit", () => {
    const pyramid = { type: "pyramid", name: "P", questions: [{ q: "1", accepted: ["a"] }, { q: "2", accepted: ["a", "a"] }, { q: "3", accepted: ["a", "b", "c"] }, { q: "4", accepted: ["a", "b", "c", "d"] }] };
    const result = make({ name: "Q", rounds: [pyramid] });
    expect(result.issues.map((issue) => issue.code)).toEqual(["accepted-too-few"]);
    expect(issueText(result.issues[0] ?? { level: "error", path: "", code: "not-object", values: {} })).toContain("Answers this Golden pyramid question asks for: 2,");
    const safe = { type: "safe", name: "S", questions: [{ q: "1", digit: 1 }, { q: "2", digit: 12 }, { q: "3", digit: "7" }, { q: "4", a: 4 }, { q: "5" }] };
    expect(errors({ name: "Q", rounds: [safe] })).toEqual(["rounds[0].questions[1].digit:digit-invalid", "rounds[0].questions[4].digit:digit-invalid"]);
  });

  it("a free game without its task; a laugh round needs none", () => {
    expect(errors({ name: "Q", rounds: [{ type: "task", name: "T" }] })).toEqual(["rounds[0].text:task-no-text"]);
    expect(errors({ name: "Q", rounds: [{ type: "laugh", name: "L" }] })).toEqual([]);
  });

  it("more rounds or questions than a quiz holds", () => {
    const round = { name: "R", questions: [{ q: "?", a: "!" }] };
    expect(errors({ name: "Q", rounds: Array.from({ length: core.MAX_ROUNDS + 1 }, () => round) })).toEqual(["rounds:too-many-rounds"]);
    expect(errors(roundOf(Array.from({ length: core.MAX_QUESTIONS_PER_ROUND + 1 }, () => ({ q: "?", a: "!" }))))).toEqual(["rounds[0].questions:too-many-questions"]);
  });
});

describe("fromDraft: what it puts right and reports", () => {
  it("missing names, a long text, numbers outside their range and an unknown language", () => {
    const result = make({ language: "fr", teams: 40, rounds: [{ seconds: 2, points: 500, questions: [{ q: "x".repeat(core.PROMPT_MAX + 10), a: "y" }] }] });
    const quiz = result.quiz;
    expect(result.issues.every((issue) => issue.level === "fixed")).toBe(true);
    expect(result.issues.map((issue) => issue.code).sort()).toEqual(["language-unknown", "name-missing", "name-missing", "number-out-of-range", "number-out-of-range", "number-out-of-range", "text-too-long"]);
    expect(quiz?.name).toBe("New quiz");
    expect(quiz?.language).toBe("en");
    expect(quiz?.settings.teams).toBe(core.MAX_TEAMS);
    expect(quiz?.rounds[0]?.name).toBe("Round 1");
    expect(quiz?.rounds[0]?.defaults).toMatchObject({ seconds: core.MIN_SECONDS, points: { value: core.MAX_POINTS } });
    expect(quiz?.rounds[0]?.questions[0]?.prompt).toHaveLength(core.PROMPT_MAX);
  });

  it("takes the other names assistants use, numbers written as texts, and a right option named by letter or text", () => {
    const quiz = make({ title: "Q", rounds: [{ name: "R", seconds: "45", questions: [
      { question: "Year?", answer: 1969 },
      { q: "Pick", choices: ["Red", "Blue", "Green"], correct: "B" },
      { q: "Pick two", options: ["Red", "Blue", "Green"], correct: ["red", 3] },
    ] }] }).quiz;
    const [year, letter, two] = quiz?.rounds[0]?.questions ?? [];
    expect(quiz?.name).toBe("Q");
    expect(quiz?.rounds[0]?.defaults.seconds).toBe(45);
    expect(year?.answer).toEqual({ type: "open", text: "1969" });
    const texts = (question: core.Question | undefined): readonly string[] => {
      const options = (question?.answer["options"] ?? []) as readonly { id: string; text: string }[];
      const correct = (question?.answer["correct"] ?? []) as readonly string[];
      return options.filter((option) => correct.includes(option.id)).map((option) => option.text);
    };
    expect(texts(letter)).toEqual(["Blue"]);
    expect(texts(two)).toEqual(["Red", "Green"]);
  });

  it("a round's time for a task goes in half minutes; a laugh round's prizes follow the draft", () => {
    const quiz = make({ name: "Q", rounds: [{ type: "laugh", name: "L", seconds: 140, first: 5, second: 2, text: "About the host" }, { type: "task", name: "T", text: "Draw a cat", points: 4 }] }).quiz;
    const [laugh, task] = quiz?.rounds ?? [];
    expect(laugh?.defaults.seconds).toBe(150);
    expect(laugh ? core.laughPrizes(laugh) : null).toEqual({ first: 5, second: 2 });
    expect(laugh?.questions[0]).toMatchObject({ prompt: "About the host", points: { value: 5 } });
    expect(task ? core.taskPoints(task) : null).toBe(4);
    expect(task?.questions[0]).toMatchObject({ prompt: "Draw a cat", points: { value: 4 } });
    if (quiz) expect(core.isQuizFile(core.toFile(quiz))).toBe(true);
  });
});

describe("readPasted: the JSON inside what a person pastes", () => {
  const draft = { name: "Q", rounds: [{ name: "R", questions: [{ q: "?", a: "!" }] }] };

  it("plain JSON, JSON in a fence, and JSON with sentences around it", () => {
    for (const text of [JSON.stringify(draft), `Here is your quiz:\n\n\`\`\`json\n${JSON.stringify(draft, null, 2)}\n\`\`\`\n\nCopy the block.`, `Sure! ${JSON.stringify(draft)} Enjoy.`]) {
      expect(readPasted(text)).toEqual({ ok: true, draft });
    }
  });

  it("forgives a comma before a closing bracket and curly quotes", () => {
    expect(readPasted('{ "name": "Q", "rounds": [ { "name": "R", "questions": [ { "q": "?", "a": "!" }, ], }, ], }')).toEqual({ ok: true, draft });
    expect(readPasted("{ “name”: “Q”, “rounds”: [] }")).toEqual({ ok: true, draft: { name: "Q", rounds: [] } });
  });

  it("puts several blocks together: the quiz first, then lists of rounds or single rounds", () => {
    const second = { name: "R2", questions: [{ q: "2?", a: "2" }] };
    const third = { type: "laugh", name: "L" };
    const text = `\`\`\`json\n${JSON.stringify(draft)}\n\`\`\`\nNext:\n\`\`\`json\n${JSON.stringify([second])}\n\`\`\`\n\`\`\`\n${JSON.stringify(third)}\n\`\`\``;
    const read = readPasted(text);
    expect(read.ok && (read.draft["rounds"] as readonly unknown[]).length).toBe(3);
    expect(read.ok && read.draft["name"]).toBe("Q");
  });

  it("says when there is nothing, or nothing it can read", () => {
    expect(readPasted("  \n ")).toEqual({ ok: false, reason: "empty" });
    expect(readPasted("I could not make the quiz, sorry.")).toEqual({ ok: false, reason: "no-json" });
  });

  it("says when the JSON it found has no rounds or questions, apart from finding none (audit 2026-12-11, A-05)", () => {
    for (const text of ['{"name":"Only a name"}', '{"rounds":[]}', "[1,2,3]", 'Here:\n```json\n{ "title": "Pub", "language": "en" }\n```']) {
      expect(readPasted(text)).toEqual({ ok: false, reason: "no-rounds" });
    }
    // With a name, an empty list of rounds is a quiz: the reader says "The quiz has no rounds" with its place.
    expect(readPasted('{"name":"Q","rounds":[]}')).toEqual({ ok: true, draft: { name: "Q", rounds: [] } });
  });

  it("a text without any JSON value is never said to have JSON without rounds", () => {
    fc.assert(fc.property(fc.string().filter((text) => !/[[{]/.test(text)), (text) => {
      const read = readPasted(text);
      expect(read.ok || read.reason !== "no-rounds").toBe(true);
    }));
  });
});

describe("the guide and the message back", () => {
  it("the guide names the limits the reader checks and carries the example", () => {
    const guide = draftGuide();
    expect(guide).toContain(`at most ${String(core.MAX_ROUNDS)} rounds`);
    expect(guide).toContain(`up to ${String(core.PROMPT_MAX)} characters`);
    expect(guide).toContain('"type": "pyramid"');
    // 12,000 until the tiebreak section and example (13,381 at TB-03; DECISIONS 2026-12-01).
    expect(guide.length).toBeLessThan(14_000);
  });

  it("the message for the assistant lists every error and asks for the whole quiz again; none when only fixes were made", () => {
    const broken = make(roundOf([{ q: "?" }, { a: "!" }]));
    const message = issuesForAssistant(broken.issues);
    expect(message.split("\n")).toHaveLength(3);
    expect(message.split("\n")[0]).toContain("send the whole quiz again, in one code block as before:");
    expect(message).toContain("Round 1, question 1: The question has no answer.");
    expect(message).toContain("send the whole quiz again");
    expect(issuesForAssistant(make({ rounds: [{ questions: [{ q: "?", a: "!" }] }] }).issues)).toBe("");
  });
});

// Found by the review of 2026-11-28 (assistants simulated from the guide, then reviewers): each is a
// text or a draft a real assistant writes.
describe("readPasted: what assistants and people really paste", () => {
  const round = (name: string): object => ({ name, questions: [{ q: `${name}?`, a: "yes" }] });
  const quiz = (name: string, rounds: readonly object[]): object => ({ name, rounds });
  const names = (text: string): readonly unknown[] => {
    const read = readPasted(text);
    return read.ok ? [read.draft["name"], ...(read.draft["rounds"] as readonly { name: string }[]).map((one) => one.name)] : [read.reason];
  };

  it("parts without fences — the chat's Copy button gives the code only — are joined in order", () => {
    expect(names(`${JSON.stringify(quiz("Q", [round("A")]))}\n\n${JSON.stringify([round("B"), round("C")])}\n${JSON.stringify(round("D"))}`)).toEqual(["Q", "A", "B", "C", "D"]);
    expect(names(`\`\`\`json\n${JSON.stringify(quiz("Q", [round("A")]))}\n\`\`\`\nPart 2 of 2:\n${JSON.stringify([round("B")])}`)).toEqual(["Q", "A", "B"]);
  });

  it("a part that is not valid JSON, or an answer cut off in the middle, is said — never dropped in silence", () => {
    const good = JSON.stringify(quiz("Q", [round("A")]));
    expect(readPasted(`${good}\n[{ "name": "B", "questions": [{ "q": "?" "a": "!" }] }]`)).toEqual({ ok: false, reason: "broken" });
    expect(readPasted(good.slice(0, -12))).toEqual({ ok: false, reason: "cut", parts: 1 });
  });

  it("the last whole quiz wins: the instructions' example above the answer, or a refused version above the corrected one", () => {
    const example = JSON.stringify(DRAFT_EXAMPLE, null, 2);
    expect(names(`# How to make a quiz\n\`\`\`json\n${example}\n\`\`\`\n…\nHere it is:\n\`\`\`json\n${JSON.stringify(quiz("Mine", [round("A")]))}\n\`\`\``)).toEqual(["Mine", "A"]);
    expect(names(`${JSON.stringify(quiz("Old", [round("A"), round("B")]))}\n\n${JSON.stringify([round("C")])}\n\n${JSON.stringify(quiz("New", [round("A2")]))}\n${JSON.stringify([round("B2")])}`)).toEqual(["New", "A2", "B2"]);
  });

  it("leaves every text as written: commas before brackets, backtick fences and curly quotes inside a question", () => {
    const tricky = { name: "Q", rounds: [{ name: "R", questions: [{ q: "What is ```code```? Pick [a, ] or {b, }", a: "„Тихият Дон“ — “quoted”" }] }] };
    const read = readPasted(`Sure:\n\`\`\`json\n${JSON.stringify(tricky, null, 2).replace(/\n(\s*)\}/g, ",\n$1}")}\n\`\`\``);
    expect(read).toEqual({ ok: true, draft: tricky });
  });

  it("takes a BOM, CRLF, no-break spaces as indentation, and sentences with brackets around the JSON", () => {
    const text = `\uFEFFHere you go (5 questions) [draft]:\r\n{\r\n\u00A0\u00A0"name": "Q",\r\n\u00A0\u00A0"rounds": [{ "name": "R", "questions": [{ "q": "?", "a": "!" }] }]\r\n}\r\nEnjoy {really}!`;
    expect(names(text)).toEqual(["Q", "R"]);
  });

  it("ignores small JSON that is not a quiz, and refuses a text too long to be one", () => {
    expect(names(`Settings: {"theme":"dark"}\n${JSON.stringify(quiz("Q", [round("A")]))}\n[1, 2, 3]`)).toEqual(["Q", "A"]);
    expect(readPasted("x".repeat(1_000_001))).toEqual({ ok: false, reason: "too-long" });
  });

  it("reads 200,000 characters of nested brackets without hanging", () => {
    readPasted(`${"[{".repeat(50_000)}"questions": 1`);
    readPasted("```".repeat(60_000));
  }, 2000);
});

describe("fromDraft: slips of real assistants", () => {
  const first = (question: object, more: object = {}): core.Question | undefined => make({ name: "Q", rounds: [{ name: "R", points: 3, seconds: 40, ...more, questions: [question] }] }).quiz?.rounds[0]?.questions[0];

  it("a points note alone keeps the round's points; points and time equal to the round's are not the question's own", () => {
    expect(first({ q: "?", a: "!", pointsNote: "1 each" })?.points).toEqual({ value: 3, note: "1 each" });
    const same = first({ q: "?", a: "!", points: 3, seconds: 40 });
    expect(same?.points).toBeUndefined();
    expect(same?.seconds).toBeUndefined();
    expect(first({ q: "?", a: "!", points: 5, seconds: 20 })).toMatchObject({ points: { value: 5 }, seconds: 20 });
  });

  it("a Golden pyramid's and a Safe's points are fixed by their place: a draft's own are left out and said", () => {
    const result = make({ name: "Q", rounds: [{ type: "safe", name: "S", questions: [1, 2, 3, 4, 5].map((digit) => ({ q: "?", digit, points: 5 })) }] });
    expect(result.quiz?.rounds[0]?.questions.every((question) => question.points === undefined)).toBe(true);
    expect(result.issues.map((issue) => `${issue.level}:${issue.code}`)).toEqual(Array.from({ length: 5 }, () => "fixed:field-ignored"));
  });

  it("the right option: a number is its place, a number that is no place may be its text, a quoted number that could be either is refused", () => {
    const right = (options: readonly string[], correct: unknown): readonly string[] | string => {
      const result = make({ name: "Q", rounds: [{ name: "R", questions: [{ q: "?", options, correct }] }] });
      const answer = result.quiz?.rounds[0]?.questions[0]?.answer;
      if (!answer) return result.issues[0]?.code ?? "";
      const list = answer["options"] as readonly { id: string; text: string }[];
      return list.filter((option) => (answer["correct"] as readonly string[]).includes(option.id)).map((option) => option.text);
    };
    expect(right(["2", "4", "6"], 4)).toEqual(["4"]);
    expect(right(["2", "4", "6"], 2)).toEqual(["4"]);
    expect(right(["3", "1", "2"], "1")).toBe("correct-unknown");
    expect(right(["1", "2", "3"], "2")).toEqual(["2"]);
    expect(right(["Red", "Blue"], "2")).toEqual(["Blue"]);
  });

  it("true / false in quotes is true / false; a language may be written as a word", () => {
    expect(first({ q: "The Moon is a planet.", a: "False" })?.answer).toEqual({ type: "trueFalse", correct: false });
    for (const [written, language] of [["Bulgarian", "bg"], ["български", "bg"], ["bg-BG", "bg"], ["English", "en"], ["EN", "en"], ["de", "de"], ["de-AT", "de"], ["German", "de"], ["Deutsch", "de"], ["deu", "de"], ["немски", "de"]] as const) {
      expect(make({ name: "Q", language: written, rounds: [{ name: "R", questions: [{ q: "?", a: "!" }] }] }).quiz?.language).toBe(language);
    }
  });

  it("a word that only looks like a language's is not one: Dutch, Danish, dansk, nl stay unknown", () => {
    for (const written of ["Dutch", "Danish", "dansk", "nl", "default"]) {
      const result = make({ name: "Q", language: written, rounds: [{ name: "R", questions: [{ q: "?", a: "!" }] }] });
      expect(result.quiz?.language, written).toBe("en");
      expect(result.issues.map((issue) => issue.code), written).toEqual(["language-unknown"]);
    }
  });

  it("the same accepted answer twice counts once, and more than a question holds are cut and said", () => {
    const pyramid = (accepted: readonly string[]): object => ({ name: "Q", rounds: [{ type: "pyramid", name: "P", questions: [{ q: "1", accepted }, { q: "2", accepted: ["a", "b"] }, { q: "3", accepted: ["a", "b", "c"] }, { q: "4", accepted: ["a", "b", "c", "d"] }] }] });
    expect(make(pyramid(["Everest", "everest", " EVEREST "])).quiz?.rounds[0]?.questions[0]?.answer).toEqual({ type: "list", items: ["Everest"] });
    const many = make(pyramid([...Array(core.LIST_ITEMS_MAX + 5).keys()].map((index) => `answer ${String(index)}`)));
    expect((many.quiz?.rounds[0]?.questions[0]?.answer["items"] as readonly string[]).length).toBe(core.LIST_ITEMS_MAX);
    expect(many.issues.map((issue) => issue.code)).toEqual(["list-too-long"]);
  });

  it("a very long list of accepted answers is read in a moment: each answer is compared once, not with every other", () => {
    const pyramid = (accepted: readonly string[]): object => ({ name: "Q", rounds: [{ type: "pyramid", name: "P", questions: [{ q: "1", accepted }, { q: "2", accepted: ["a", "b"] }, { q: "3", accepted: ["a", "b", "c"] }, { q: "4", accepted: ["a", "b", "c", "d"] }] }] });
    // 60,000 different answers, each sent again in capitals: the first of each pair is kept, in order.
    const answers = Array.from({ length: 60_000 }, (_unused, index) => `answer ${String(index)}`);
    const started = Date.now();
    const read = make(pyramid([...answers, ...answers.map((answer) => answer.toUpperCase())]));
    // Seconds of headroom on a slow runner; comparing every pair took more than half a minute.
    expect(Date.now() - started).toBeLessThan(5_000);
    expect(read.quiz?.rounds[0]?.questions[0]?.answer["items"]).toEqual(answers.slice(0, core.LIST_ITEMS_MAX));
    expect(read.issues.map((issue) => issue.code)).toEqual(["list-too-long"]);
  });

  it("a wrong number of questions does not hide what is wrong inside them", () => {
    expect(errors({ name: "Q", rounds: [{ type: "safe", name: "S", questions: [{ q: "?", digit: 12 }, { digit: 1 }] }] })).toEqual(["rounds[0].questions:wrong-count", "rounds[0].questions[0].digit:digit-invalid", "rounds[0].questions[1].q:question-no-text"]);
  });

  it("a task written where a question goes is taken as the task; a laugh round's stray points are left out and said", () => {
    const result = make({ name: "Q", rounds: [{ type: "task", name: "T", questions: [{ q: "Draw a cat" }] }, { type: "laugh", name: "L", points: 5 }] });
    expect(result.quiz?.rounds[0]?.questions[0]?.prompt).toBe("Draw a cat");
    expect(result.issues.map((issue) => `${issue.path}:${issue.code}`)).toEqual(["rounds[1].points:field-ignored"]);
  });

  it("a number that was rounded says so, with the step it goes in", () => {
    const result = make({ name: "Q", rounds: [{ type: "laugh", name: "L", seconds: 100 }] });
    expect(result.quiz?.rounds[0]?.defaults.seconds).toBe(90);
    expect(issueText(result.issues[0] ?? { level: "fixed", path: "", code: "not-object", values: {} })).toBe("Round 1: 100 is not allowed here (whole numbers from 30 to 600, in steps of 30); 90 was used. (rounds[0].seconds)");
  });
});

/** CPU time in microseconds, as Node counts it. */
interface CpuUsage {
  readonly user: number;
  readonly system: number;
}

/** Node's `process`, as far as a timing test needs it: the core is typed without Node (it runs in the browser). */
const NODE = Reflect.get(globalThis, "process") as { threadCpuUsage(since?: CpuUsage): CpuUsage };

/** The value, or a failed test when it is missing. */
function must<T>(value: T | undefined): T {
  if (value === undefined) throw new Error("missing");
  return value;
}

// Moni 2026-11-28: pictures from Wikimedia Commons, rounds and questions added to a quiz, a check of the
// answers, the person's choices in the prompt, and the messages in Bulgarian.
describe("pictures: only files of Wikimedia Commons, one media file per file", () => {
  it("reads a file name, a page and a file address; refuses another website and a name without an ending", () => {
    expect(commonsTitle("File:Eiffel Tower.jpg")).toBe("File:Eiffel Tower.jpg");
    expect(commonsTitle("eiffel_Tower.JPG")).toBe("File:Eiffel Tower.JPG");
    expect(commonsTitle("Image: Flag of Bulgaria.svg")).toBe("File:Flag of Bulgaria.svg");
    expect(commonsTitle("https://commons.wikimedia.org/wiki/File:Tour_Eiffel_Wikimedia_Commons.jpg")).toBe("File:Tour Eiffel Wikimedia Commons.jpg");
    expect(commonsTitle("https://commons.m.wikimedia.org/wiki/File:%D0%A1%D0%BE%D1%84%D0%B8%D1%8F.jpg")).toBe("File:София.jpg");
    expect(commonsTitle("https://upload.wikimedia.org/wikipedia/commons/thumb/9/9a/Flag_of_Bulgaria.svg/1280px-Flag_of_Bulgaria.svg.png")).toBe("File:Flag of Bulgaria.svg");
    expect(commonsTitle("https://upload.wikimedia.org/wikipedia/commons/a/a8/Tour_Eiffel.jpg")).toBe("File:Tour Eiffel.jpg");
    for (const wrong of ["https://example.com/eiffel.jpg", "https://commons.wikimedia.org/wiki/Category:Paris", "Eiffel Tower", "", "File:a|b.jpg"]) expect(commonsTitle(wrong)).toBeUndefined();
  });

  it("a picture makes a picture question; an answer's picture goes with the answer; the same file is one media file", () => {
    const result = make({ name: "Q", rounds: [{ name: "R", questions: [
      { q: "Which city?", a: "Paris", picture: "File:Paris.jpg" },
      { q: "Which tower?", a: "Eiffel", answerPicture: "https://commons.wikimedia.org/wiki/File:Paris.jpg" },
      { q: "No picture", a: "x" },
    ] }] });
    const [city, tower, plain] = result.quiz?.rounds[0]?.questions ?? [];
    expect(city).toMatchObject({ kind: "picture", media: { id: expect.any(String) as string } });
    expect(tower?.kind).toBe("text");
    expect(tower?.answerMedia).toEqual(city?.media);
    expect(plain?.media).toBeUndefined();
    expect(result.pictures).toEqual([{ id: city?.media?.id, ref: { from: "file", title: "File:Paris.jpg" }, path: "rounds[0].questions[0].picture", place: { round: 1, question: 1 } }]);
  });

  it("a Wikipedia article's title or address names its main picture; the same article is one file", () => {
    const result = make({ name: "Q", rounds: [{ name: "R", questions: [
      { q: "Who is this?", a: "Adele", picture: "Adele" },
      { q: "Which tower?", a: "Eiffel", picture: "https://en.wikipedia.org/wiki/Eiffel_Tower" },
      { q: "Again?", a: "Adele", answerPicture: "adele" },
      { q: "Флаг?", a: "България", picture: "https://bg.wikipedia.org/wiki/%D0%A4%D0%BB%D0%B0%D0%B3" },
    ] }] });
    expect(result.quiz).toBeDefined();
    expect(result.pictures.map((one) => one.ref)).toEqual([
      { from: "article", wiki: "en", title: "Adele", show: "photo" },
      { from: "article", wiki: "en", title: "Eiffel Tower", show: "photo" },
      { from: "article", wiki: "bg", title: "Флаг", show: "photo" },
    ]);
    expect(result.quiz?.rounds[0]?.questions[2]?.answerMedia?.id).toBe(result.pictures[0]?.id);
    expect(articleTitle("www.example.com/x.jpg")).toBeUndefined();
    expect(articleTitle("Special:Random")).toBeUndefined();
    expect(articleTitle("Star Wars: The Mandalorian")).toEqual({ wiki: "en", title: "Star Wars: The Mandalorian" });
  });

  it("German Wikipedia by an article's address or by \"wiki\": \"de\"; a Wikipedia not listed is not asked", () => {
    expect(articleTitle("https://de.wikipedia.org/wiki/K%C3%B6lner_Dom")).toEqual({ wiki: "de", title: "Kölner Dom" });
    expect(articleTitle("https://de.m.wikipedia.org/wiki/Zugspitze")).toEqual({ wiki: "de", title: "Zugspitze" });
    expect(pictureFrom({ of: "Köln", show: "coat of arms", wiki: "de" })).toEqual({ from: "article", wiki: "de", title: "Köln", show: "arms" });
    expect(pictureFrom({ of: "Köln", wiki: "fr" })).toEqual({ from: "article", wiki: "en", title: "Köln", show: "photo" });
    expect(articleTitle("https://fr.wikipedia.org/wiki/Paris")).toBeUndefined();
  });

  it("a flag by its code, another picture of an article, an artwork, a file — each read as what it names", () => {
    expect(pictureFrom({ flag: "JP" })).toEqual({ from: "flag", code: "jp" });
    expect(pictureFrom({ flag: "us-ca" })).toEqual({ from: "flag", code: "us-ca" });
    expect(pictureFrom({ flag: "Japan" })).toBeUndefined();
    expect(pictureFrom({ of: "Barcelona", show: "Flag" })).toEqual({ from: "article", wiki: "en", title: "Barcelona", show: "flag" });
    expect(pictureFrom({ of: "NASA", show: "logo" })).toEqual({ from: "article", wiki: "en", title: "NASA", show: "logo" });
    expect(pictureFrom({ of: "Sofia", show: "coat of arms", wiki: "bg" })).toEqual({ from: "article", wiki: "bg", title: "Sofia", show: "arms" });
    expect(pictureFrom({ of: "Varna", show: "something" })).toEqual({ from: "article", wiki: "en", title: "Varna", show: "photo" });
    expect(pictureFrom({ artwork: "A Sunday on La Grande Jatte", artist: "Georges Seurat" })).toEqual({ from: "artwork", title: "A Sunday on La Grande Jatte", artist: "Georges Seurat" });
    expect(pictureFrom({ file: "File:Paris.jpg" })).toEqual({ from: "file", title: "File:Paris.jpg" });
    expect(pictureFrom(["Adele"])).toBeUndefined();
    const result = make({ name: "Q", rounds: [{ name: "R", questions: [
      { q: "Whose flag?", a: "Japan", picture: { flag: "jp" } },
      { q: "Same flag?", a: "Japan", answerPicture: { flag: "jp" } },
      { q: "Which painter?", a: "Seurat", picture: { artwork: "A Sunday on La Grande Jatte", artist: "Georges Seurat" } },
    ] }] });
    expect(result.pictures).toHaveLength(2);
    const no = (code: DraftIssue["code"], values: Record<string, string | number>): string => issueText({ level: "error", path: "x", code, values });
    expect(no("picture-no-article", { title: "Sofia", wiki: "bg", show: "arms" })).toContain('has no article "Sofia" with a free coat of arms');
    expect(issueText({ level: "error", path: "x", code: "picture-no-article", values: { title: "София", wiki: "bg", show: "arms" } }, "bg")).toContain('няма статия "София" със свободен герб');
    expect(no("picture-no-artwork", { title: "A Sunday on La Grande Jatte", artist: "Georges Seurat" })).toContain('no public-domain artwork "A Sunday on La Grande Jatte" (Georges Seurat)');
    expect(no("picture-no-flag", { code: "xx" })).toContain('FlagCDN has no flag "xx"');
  });

  it("a name that is no Commons file stops the quiz with a message that says how to find one", () => {
    const result = make({ name: "Q", rounds: [{ name: "R", questions: [{ q: "?", a: "!", picture: "https://example.com/x.jpg" }] }] });
    expect(result.quiz).toBeUndefined();
    expect(issueText(result.issues[0] ?? { level: "error", path: "", code: "not-object", values: {} })).toContain("names no picture Quizmage can fetch");
  });
});

describe("rounds and questions added to a quiz", () => {
  const quiz = (rounds: number): core.Quiz => must(make({ name: "Q", rounds: Array.from({ length: rounds }, (_unused, index) => ({ name: `R${String(index + 1)}`, questions: [{ q: "?", a: "!" }] })) }).quiz);

  it("a round sent as a list is read like a quiz's; its default name counts on from the quiz's", () => {
    const read = readPasted(`\`\`\`json\n${JSON.stringify([{ questions: [{ q: "New?", a: "yes" }] }, { type: "safe", name: "S", questions: [1, 2, 3, 4, 5].map((digit) => ({ q: "?", digit })) }])}\n\`\`\``);
    if (!read.ok) throw new Error("not read");
    const standard = roundFromDraft(read.draft, quiz(2), { kind: "standard", tiebreak: 3 }, OPTIONS, testEnv("n"));
    expect([standard.round?.kind, standard.round?.name, standard.leftOut]).toEqual(["standard", "Round 3", 1]);
    expect(roundFromDraft(read.draft, quiz(2), { kind: "safe", tiebreak: 3 }, OPTIONS, testEnv("n")).round?.name).toBe("S");
  });

  it("no round when the quiz has 20", () => {
    const result = roundFromDraft({ rounds: [{ name: "A", questions: [{ q: "?", a: "!" }] }] }, quiz(core.MAX_ROUNDS), { kind: "standard", tiebreak: 3 }, OPTIONS, testEnv("n"));
    expect(result.round).toBeUndefined();
    expect(issueText(result.issues[0] ?? { level: "error", path: "", code: "not-object", values: {} })).toBe("New rounds that still fit in the quiz: 0 (at most 20 in all); sent: 1. Send fewer. (rounds)");
  });

  it("questions take the round's time and points unless they have their own, and wherever the assistant put them", () => {
    const target = { ...must(quiz(1).rounds[0]), defaults: { seconds: 40, points: { value: 2 }, questionKind: "text", answerType: "open" } };
    for (const input of [{ questions: [{ q: "A?", a: "a" }, { q: "B?", a: "b", seconds: 20 }] }, { rounds: [{ name: "x", questions: [{ q: "A?", a: "a" }, { q: "B?", a: "b", seconds: 20 }] }] }]) {
      const result = questionsFromDraft(input, target, testEnv("n"));
      expect(result.questions?.map((question) => [question.prompt, question.seconds, question.points])).toEqual([["A?", undefined, undefined], ["B?", 20, undefined]]);
    }
    const full = questionsFromDraft({ questions: Array.from({ length: core.MAX_QUESTIONS_PER_ROUND }, () => ({ q: "?", a: "!" })) }, target, testEnv("n"));
    expect(full.issues.map((issue) => issue.code)).toEqual(["questions-room"]);
    expect(issueText(questionsFromDraft({ questions: [{ q: "?" }] }, target, testEnv("n")).issues[0] ?? { level: "error", path: "", code: "not-object", values: {} })).toBe("Question 1: The question has no answer. Give \"a\" (a text, or true / false), or \"options\" with \"correct\". (questions[0].a)");
  });
});

describe("the check of the answers", () => {
  const quiz = must(make(DRAFT_EXAMPLE).quiz);

  it("the prompt lists every question with the answer taken as right, and skips rounds without answers", () => {
    const prompt = checkPrompt(quiz, "bg");
    expect(prompt).toContain("1. Which river flows through Paris? → The Seine");
    expect(prompt).toContain("1) World Cup; 2) Water Closet (right); 3) Wash Corner; 4) West Coast");
    expect(prompt).toContain("Round 3 · Safe (Safe)\n1. How many sides does a triangle have? → 3");
    expect(prompt).toContain("Round 4 · Make the quizmaster laugh (Make the quizmaster laugh — no questions)\n\nRound 5 · Tiebreak (tiebreak: closest number wins)\n");
    expect(prompt).toContain("3. How high is Mount Everest? → 8848.86 m\n   explanation shown: The height China and Nepal announced together in 2020.");
    expect(prompt).toContain("a tiebreak answer is not the right number");
    expect(prompt).toContain("in Bulgarian");
    expect(checkPrompt(quiz, "de")).toContain("Write `problem` (what is wrong, with the right fact) and `suggestion` (the corrected answer or question) in German.");
    // One block and nothing around it; a cut-off answer goes on where it stopped; quotes in a text never end it.
    expect(prompt).toContain("Answer with ONE ```json code block and nothing before or after it");
    expect(prompt).toContain("go on in a new ```json block exactly where you stopped");
    expect(prompt).toContain("never with a plain \"");
  });

  it("reads the doubted questions and ties each to the quiz's question; an empty list means all is right", () => {
    const answer = `Sure.\n\`\`\`json\n{ "check": [ { "round": 1, "question": "2", "problem": "Europa is a moon.", "suggestion": "Only Mars and Venus." }, { "round": 9, "question": 1, "problem": "x" }, { "round": 1, "question": 1 } ] }\n\`\`\``;
    const read = readCheck(answer, quiz);
    expect(read.ok && read.items.map((item) => [item.round, item.question, item.found?.prompt, item.suggestion])).toEqual([[1, 2, "Which of these are planets?", "Only Mars and Venus."], [9, 1, undefined, ""]]);
    expect(readCheck('{ "check": [] }', quiz)).toEqual({ ok: true, items: [] });
    expect(readCheck("All good!", quiz)).toEqual({ ok: false, reason: "no-json" });
    expect(readCheck(" ", quiz)).toEqual({ ok: false, reason: "empty" });
  });
});

describe("the prompts with the person's choices", () => {
  const wishes: QuizWishes = { topic: "Bulgarian history", audience: "family", difficulty: "easy", name: "", language: "bg", rounds: 2, perRound: 5, answers: ["open", "choice"], seconds: 45, points: 2, specials: ["safe"], pictures: true, extra: "One question about Ivo" };

  it("say what was chosen and that nothing is asked again; only the chosen special rounds are explained", () => {
    const prompt = newQuizPrompt(wishes);
    expect(prompt).toContain("Do not ask about them: write the quiz now. Talk to the person in Bulgarian.");
    expect(prompt).toContain("- 2 standard rounds of 5 questions each, 45 seconds and 2 points a question; answers: open answers, multiple choice (mix them)");
    expect(prompt).toContain("- Special rounds: Safe");
    expect(prompt).toContain("### Round type `safe`");
    expect(prompt).not.toContain("### Round type `pyramid`");
    expect(prompt).toContain("## Pictures");
    expect(prompt).toContain("You do NOT need to open any web page for them.");
    expect(prompt).toContain('{ "flag": "jp" }');
    expect(prompt).toContain("NEVER invent or guess a file name.");
    expect(prompt).toContain("Write nothing before or after the block.");
    expect(prompt).not.toContain("Постави");
    expect(newQuizPrompt({ ...wishes, pictures: false })).not.toContain("## Pictures");
  });

  it("a German quiz: the questions in German, the person talked to in the app's language, the codes include \"de\"", () => {
    const german = newQuizPrompt({ ...wishes, language: "de", ui: "de" });
    expect(german).toContain("- Language of the questions: German (\"de\")");
    expect(german).toContain("Talk to the person in German.");
    expect(newQuizPrompt({ ...wishes, language: "de", ui: "en" })).toContain("Talk to the person in English.");
    expect(draftGuide()).toContain("`language`: `\"en\"`, `\"bg\"` or `\"de\"`, that of your questions");
    expect(draftGuide()).toContain("the language of the questions (English, Bulgarian or German)");
  });

  it("with pictures ticked, require one round of pictures and about a quarter of the other questions with one", () => {
    const prompt = newQuizPrompt({ ...wishes, rounds: 3, perRound: 6 });
    expect(prompt).toContain("- Pictures: YES — required");
    expect(prompt).toContain("REQUIRED: ONE of the 3 standard rounds is a picture round: EVERY one of its 6 questions has a `picture`");
    expect(prompt).toContain("REQUIRED: in the other standard rounds, at least 3 questions (about one in four) have a picture too");
    expect(newQuizPrompt({ ...wishes, rounds: 1, perRound: 6 })).toContain("REQUIRED: at least 2 of the 6 questions of the standard round have a picture");
    const quiz = must(make(DRAFT_EXAMPLE).quiz);
    const round = must(quiz.rounds[0]);
    expect(addQuestionsPrompt(quiz, round, { ...wishes, perRound: 8 })).toContain("REQUIRED: at least 2 of the 8 new questions have a picture");
    expect(addRoundPrompt(quiz, oneRound(8, { pictures: true }))).toContain("REQUIRED: at least 3 of the 8 questions of the standard round have a picture");
    expect(newQuizPrompt({ ...wishes, pictures: false })).not.toContain("REQUIRED");
    expect(picturesNeeded({ target: "quiz", rounds: 3, perRound: 6 })).toBe(9);
    expect(picturesNeeded({ target: "quiz", rounds: 1, perRound: 6 })).toBe(2);
    expect(picturesNeeded({ target: "questions", rounds: 1, perRound: 8 })).toBe(2);
    expect(picturesNeeded({ target: "quiz", rounds: 0, perRound: 6 })).toBe(0);
  });

  it("for a new round and more questions, name what the quiz already has so nothing is asked twice", () => {
    const quiz = must(make(DRAFT_EXAMPLE).quiz);
    const rounds = addRoundPrompt(quiz, oneRound());
    expect(rounds).toContain("Round 1 · Warm-up\n1. Which river flows through Paris?");
    expect(rounds).not.toContain("→");
    expect(rounds).toContain("the new round and the tiebreak questions as one LIST");
    const questions = addQuestionsPrompt(quiz, must(quiz.rounds[0]), wishes);
    expect(questions).toContain("Its questions get 30 seconds and 1 point(s) each");
    expect(questions).toContain("- 5 new questions; answers: open answers, multiple choice (mix them)");
    expect(questions).not.toContain("Special rounds");
    for (const one of [rounds, questions]) expect(one).toContain("If you are cut off and the person writes \"continue\"");
  });

  it("the guide on the site explains every special round and pictures, with the buttons in every language", () => {
    const guide = draftGuide();
    for (const part of ["`pyramid`", "`safe`", "`laugh`", "`task`", "## Pictures", "## Ask first", "(in Bulgarian: \"Постави\" and \"Направи куиза\"; in German: \"Einfügen\" and \"Quiz erstellen\")"]) expect(guide).toContain(part);
  });
});

describe("messages in Bulgarian, and the reading's last slips", () => {
  it("the same issue in Bulgarian, with the place in Bulgarian, and the message for the assistant", () => {
    const result = make({ name: "Q", rounds: [{ name: "R", questions: [{ q: "?" }] }] });
    expect(issueText(result.issues[0] ?? { level: "error", path: "", code: "not-object", values: {} }, "bg")).toBe("Рунд 1, въпрос 1: Въпросът няма отговор. Дай \"a\" (текст или true / false) или \"options\" с \"correct\". (rounds[0].questions[0].a)");
    expect(issuesForAssistant(result.issues, "bg").split("\n")[0]).toContain("Quizmage не можа да приеме куиза.");
    expect(issuesForAssistant(result.issues, "en", "round").split("\n")[0]).toBe("Quizmage could not take the quiz. Fix these problems and send the new round and its tiebreak questions again, as one list in one code block — not the quiz's own rounds:");
  });

  it("a one-round quiz written flat keeps its name, language and teams", () => {
    const read = readPasted(JSON.stringify({ name: "Friday quiz", language: "bg", teams: 6, questions: [{ q: "?", a: "!" }] }));
    const quiz = read.ok ? make(read.draft).quiz : undefined;
    expect([quiz?.name, quiz?.language, quiz?.settings.teams, quiz?.rounds.length]).toEqual(["Friday quiz", "bg", 6, 1]);
  });

  it("JSON typed with curly quotes keeps the quotes of a title inside a text", () => {
    const read = readPasted("{ \u201Ename\u201C: \u201EКуиз\u201C, \u201Crounds\u201D: [ { \u201Cname\u201D: \u201CR\u201D, \u201Cquestions\u201D: [ { \u201Cq\u201D: \u201CКой е написал \u201EПод игото\u201C?\u201D, \u201Ca\u201D: \u201CВазов\u201D } ] } ] }");
    expect(read.ok && (read.draft["rounds"] as readonly { questions: readonly { q: string }[] }[])[0]?.questions[0]?.q).toBe("Кой е написал \u201EПод игото\u201C?");
  });
});

// Found by the review of the AI windows (2026-11-28, 54 findings re-checked).
describe("the second review's findings", () => {
  const quiz = must(make(DRAFT_EXAMPLE).quiz);

  it("a stray [] or an empty check after the real one never hides what the assistant found; a broken answer is said", () => {
    const real = '```json\n{ "check": [ { "round": 1, "question": 2, "problem": "Wrong", "suggestion": "c" } ] }\n```';
    for (const after of ["Press Copy, then - [ ] fix it", "If all is right the check returns [].", 'Else send { "check": [] }.']) {
      const read = readCheck(`${real}\n${after}`, quiz);
      expect(read.ok && read.items.length).toBe(1);
    }
    // A plain " inside a text is read as text (2026-12-06); two values with no comma between them are not.
    const quoted = readCheck('{ "check": [ { "round": 1, "question": 2, "problem": "He said "no" here" } ] }', quiz);
    expect(quoted.ok && quoted.items[0]?.problem).toBe('He said "no" here');
    expect(readCheck('{ "check": [ { "round": 1, "question": 2, "problem": "Wrong" "suggestion": "c" } ] }', quiz)).toEqual({ ok: false, reason: "broken" });
  });

  it("a problem with a whole round or the quiz, or a place written in words, is kept — never an all-clear", () => {
    const read = readCheck('{ "check": [ { "round": "Round 1", "question": "Q2", "problem": "p" }, { "round": 2, "question": 0, "problem": "two the same" }, { "round": 0, "problem": "too easy" } ] }', quiz);
    expect(read.ok && read.items.map((item) => [item.round, item.question, item.found?.prompt])).toEqual([[1, 2, "Which of these are planets?"], [2, 0, undefined], [0, 0, undefined]]);
  });

  it("curly-quoted JSON keeps a title followed by a comma or a colon inside its text", () => {
    for (const q of ["\u201CIn \u201CHamlet\u201D, who dies first?\u201D", "\u201EВ \u201EПод игото\u201C, кой е Бай Марко?\u201C", "\u201CFinish the line \u201CTo be or not to be\u201D: what comes next?\u201D"]) {
      const read = readPasted(`{\u201Cname\u201D: \u201CQ\u201D, \u201Crounds\u201D: [{\u201Cquestions\u201D: [{\u201Cq\u201D: ${q}, \u201Ca\u201D: \u201Cx\u201D}]}]}`);
      expect(read.ok).toBe(true);
    }
  });

  it("a later part written as { rounds } continues the quiz; a round in a list keeps its name", () => {
    const read = readPasted(`${JSON.stringify({ name: "Big", language: "en", rounds: [{ name: "R1", questions: [{ q: "?", a: "!" }] }] })}\n${JSON.stringify({ rounds: [{ name: "R2", questions: [{ q: "?", a: "!" }] }] })}`);
    expect(read.ok && [read.draft["name"], (read.draft["rounds"] as readonly { name: string }[]).map((round) => round.name)]).toEqual(["Big", ["R1", "R2"]]);
    const listed = readPasted(JSON.stringify([{ name: "Music", language: "bg", questions: [{ q: "?", a: "!" }] }]));
    expect(listed.ok && (listed.draft["rounds"] as readonly { name: string }[])[0]?.name).toBe("Music");
  });

  it("pictures only where they can be shown: a pyramid's and a task's are left out and said", () => {
    const result = make({ name: "Q", rounds: [{ type: "pyramid", name: "P", questions: [{ q: "1", accepted: ["a"], picture: "File:A.jpg" }, { q: "2", accepted: ["a", "b"] }, { q: "3", accepted: ["a", "b", "c"] }, { q: "4", accepted: ["a", "b", "c", "d"] }] }, { type: "task", name: "T", text: "Draw", picture: "File:B.jpg" }] });
    expect(result.pictures).toEqual([]);
    expect(result.issues.map((issue) => `${issue.path}:${issue.code}`)).toEqual(["rounds[0].questions[0].picture:field-ignored", "rounds[1].picture:field-ignored"]);
  });

  it("language codes with an underscore; the prompt talks in the screen's language and names the room left", () => {
    expect(make({ name: "Q", language: "bg_BG", rounds: [{ name: "R", questions: [{ q: "?", a: "!" }] }] }).quiz?.language).toBe("bg");
    const wishes: QuizWishes = { topic: "", audience: "friends", difficulty: "medium", name: "", language: "bg", rounds: 1, perRound: 5, answers: ["open"], seconds: 30, points: 1, specials: [], pictures: false, extra: "", ui: "en" };
    const prompt = newQuizPrompt(wishes);
    expect(prompt).toContain("Talk to the person in English.");
    expect(prompt).toContain("## Hand it over\n\n- Put the WHOLE quiz as one object in ONE ```json code block");
    expect(prompt).not.toContain("\"type\": \"pyramid\"");
    expect(prompt).toContain("Special rounds: none — write no special round");
    expect(addRoundPrompt(quiz, oneRound(5, { language: "bg", ui: "en" }))).toContain("It has 4 of at most 20 rounds. Do not repeat a question it already has.");
  });
});

// TIEBREAK-PLAN §3 (TB-03): a whole quiz brings exactly 5 tiebreak questions in `tiebreak`; reading them never
// stops a quiz — a question that cannot be played is left out and said — and a quiz never gets two.
describe("tiebreak questions in a draft", () => {
  const base = { name: "Q", rounds: [{ name: "R", questions: [{ q: "?", a: "!" }] }] };
  const withTiebreak = (tiebreak: unknown, more: object = {}): ReturnType<typeof fromDraft> => make({ ...base, ...more, tiebreak });
  const tiebreakIn = (quiz: core.Quiz | undefined): core.Round | undefined => quiz?.rounds.find((round) => round.kind === "tiebreak");
  const notes = (result: { readonly issues: readonly DraftIssue[] }): readonly string[] => result.issues.map((issue) => `${issue.level}:${issue.path}:${issue.code}`);

  it("the example's five become the tiebreak, last, named by the caller, every question a finished Number", () => {
    const result = fromDraft(DRAFT_EXAMPLE, { ...OPTIONS, tiebreakName: "Дузпи" }, testEnv());
    const quiz = must(result.quiz);
    const tiebreak = must(quiz.rounds.at(-1));
    expect([tiebreak.kind, tiebreak.name, tiebreak.rules, tiebreak.defaults]).toEqual(["tiebreak", "Дузпи", undefined, { seconds: 30, points: { value: 1 }, questionKind: "text", answerType: "open" }]);
    expect(tiebreak.questions.map((question) => question.answer)).toEqual([{ type: "number", value: 1989 }, { type: "number", value: 206 }, { type: "number", value: 8848.86, unit: "m" }, { type: "number", value: 88 }, { type: "number", value: 1971 }]);
    expect(tiebreak.questions[4]).toMatchObject({ prompt: "In which year was the first e-mail sent between two computers?", explanation: "Ray Tomlinson sent it over ARPANET." });
    expect(core.shootoutQuestions(tiebreak)).toHaveLength(core.TIEBREAK_AI);
    expect(core.playedRounds(quiz)).toHaveLength(4);
    expect(tiebreakIn(make(DRAFT_EXAMPLE).quiz)?.name).toBe("Tiebreak");
  });

  it("no tiebreak, an empty one or one that is not a list: no tiebreak round, and only the wrong type is said", () => {
    expect(tiebreakIn(make(base).quiz)).toBeUndefined();
    expect(make(base).issues).toEqual([]);
    expect(tiebreakIn(withTiebreak([]).quiz)).toBeUndefined();
    expect(withTiebreak([]).issues).toEqual([]);
    const wrong = withTiebreak({ q: "Year?", number: 1989 });
    expect(wrong.quiz?.rounds).toHaveLength(1);
    expect(notes(wrong)).toEqual(["fixed:tiebreak:wrong-type"]);
  });

  it("reads a number written as a text with a dot; a number written with a comma or in words is left out and said", () => {
    const result = withTiebreak([{ q: "Everest?", number: "8848.86", unit: "m" }, { q: "Bones?", number: "1,500" }, { q: "Keys?", a: "88" }, { q: "Year?", number: "about 1989" }, { q: "Neg?", a: -40 }]);
    expect(tiebreakIn(result.quiz)?.questions.map((question) => [question.prompt, question.answer])).toEqual([["Everest?", { type: "number", value: 8848.86, unit: "m" }], ["Keys?", { type: "number", value: 88 }], ["Neg?", { type: "number", value: -40 }]]);
    expect(notes(result)).toEqual(["fixed:tiebreak[1].number:number-invalid", "fixed:tiebreak[3].number:number-invalid"]);
    expect(issueText(must(result.issues[0]))).toBe("Question 2: A tiebreak answer is one number: a JSON number with a dot for decimals (1989, 8848.86); this question was left out. (tiebreak[1].number)");
  });

  it("a question without text or answer, or not an object, is left out — the rest are made and the quiz is not stopped", () => {
    const result = withTiebreak([{ number: 1 }, { q: "No answer?" }, "Year?", { q: "Fine?", number: 7 }]);
    expect(result.quiz).toBeDefined();
    expect(tiebreakIn(result.quiz)?.questions.map((question) => question.prompt)).toEqual(["Fine?"]);
    expect(notes(result)).toEqual(["fixed:tiebreak[0].q:question-no-text", "fixed:tiebreak[1].a:answer-missing", "fixed:tiebreak[2]:wrong-type"]);
    const none = withTiebreak([{ q: "No answer?" }]);
    expect(none.quiz?.rounds.map((round) => round.kind)).toEqual(["standard"]);
  });

  it("an open, multiple-choice or true / false answer is kept: by hand every answer type is allowed; a broken one is left out", () => {
    const result = withTiebreak([{ q: "Capital?", a: "Paris" }, { q: "Pick", options: ["a", "b"], correct: 2 }, { q: "True?", a: true }, { q: "Bad pick", options: ["only"], correct: 1 }]);
    expect(tiebreakIn(result.quiz)?.questions.map((question) => question.answer.type)).toEqual(["open", "choice", "trueFalse"]);
    expect(notes(result)).toEqual(["fixed:tiebreak[3].options:options-count"]);
  });

  it("pictures, points and its own time are left out and said; a number out of range or with more than 3 decimals is brought in", () => {
    const result = withTiebreak([{ q: "Far?", number: 1e15, picture: "File:A.jpg", answerPicture: "Adele", points: 3, pointsNote: "x", seconds: 60 }, { q: "Pi?", number: 3.14159 }]);
    const [far, pi] = tiebreakIn(result.quiz)?.questions ?? [];
    expect(far).toEqual({ id: far?.id, kind: "text", prompt: "Far?", answer: { type: "number", value: core.NUMBER_MAX_ABS } });
    expect(pi?.answer).toEqual({ type: "number", value: 3.142 });
    expect(result.pictures).toEqual([]);
    expect(notes(result)).toEqual(["fixed:tiebreak[0].number:number-out-of-range", "fixed:tiebreak[0].picture:field-ignored", "fixed:tiebreak[0].answerPicture:field-ignored", "fixed:tiebreak[0].seconds:field-ignored", "fixed:tiebreak[0].points:field-ignored", "fixed:tiebreak[0].pointsNote:field-ignored", "fixed:tiebreak[1].number:number-out-of-range"]);
    expect(issueText(must(result.issues[6]))).toBe("Question 2: 3.14159 is not allowed here (numbers from -1000000000000 to 1000000000000, with at most 3 decimals); 3.142 was used. (tiebreak[1].number)");
    expect(issueText(must(result.issues[1]))).toContain('"picture" is not used in a "tiebreak" round');
  });

  it("more than 50 are cut to 50 and said", () => {
    const result = withTiebreak(Array.from({ length: core.MAX_QUESTIONS_PER_ROUND + 3 }, (_unused, index) => ({ q: `Q${String(index)}?`, number: index })));
    expect(tiebreakIn(result.quiz)?.questions).toHaveLength(core.MAX_QUESTIONS_PER_ROUND);
    expect(notes(result)).toEqual(["fixed:tiebreak:too-many-questions"]);
  });

  it("a round of type tiebreak in rounds is moved to the tiebreak; a second one, or one beside the list, is left out — never two", () => {
    const round = (q: string): object => ({ type: "tiebreak", name: "TB", questions: [{ q, number: 1 }] });
    const moved = make({ name: "Q", rounds: [{ name: "A", questions: [{ q: "?", a: "!" }] }, round("Moved?"), { questions: [{ q: "?", a: "!" }] }, round("Second?")] });
    expect(moved.quiz?.rounds.map((one) => `${one.kind}:${one.name}`)).toEqual(["standard:A", "standard:Round 2", "tiebreak:Tiebreak"]);
    expect(tiebreakIn(moved.quiz)?.questions.map((question) => question.prompt)).toEqual(["Moved?"]);
    expect(notes(moved)).toEqual(["fixed:rounds[2].name:name-missing", "fixed:rounds[1]:tiebreak-moved", "fixed:rounds[3]:tiebreak-twice"]);
    expect(issueText(must(moved.issues[0]))).toBe('Round 3: The name was missing; "Round 2" was used. (rounds[2].name)');
    const both = make({ ...base, rounds: [...base.rounds, round("In rounds?")], tiebreak: [{ q: "In the list?", number: 2 }] });
    expect(both.quiz?.rounds.filter((one) => one.kind === "tiebreak").map((one) => one.questions.map((question) => question.prompt))).toEqual([["In the list?"]]);
    expect(issueText(must(both.issues[0]), "bg")).toBe("Рунд 2: Куизът вече има въпроси за дузпи; този рунд \"tiebreak\" в \"rounds\" е пропуснат. (rounds[1])");
    expect(errors({ name: "Q", rounds: [round("Only?")] })).toEqual(["rounds:no-rounds"]);
  });

  it("a round added to a quiz with a tiebreak: the room and the default name count the played rounds only; none asked = left out, said", () => {
    const quiz = must(make(DRAFT_EXAMPLE).quiz);
    const answer = { rounds: [{ questions: [{ q: "New?", a: "yes" }] }, { type: "tiebreak", questions: [{ q: "?", number: 1 }] }], tiebreak: [{ q: "?", number: 1 }] };
    const result = roundFromDraft(answer, quiz, { kind: "standard", tiebreak: 0 }, OPTIONS, testEnv("n"));
    expect(`${String(result.round?.kind)}:${String(result.round?.name)}`).toBe("standard:Round 5");
    expect(notes(result)).toEqual(["fixed:rounds[0].name:name-missing", "fixed:tiebreak:tiebreak-ignored", "fixed:rounds[1]:tiebreak-ignored"]);
    const full = { ...quiz, rounds: [...Array.from({ length: core.MAX_ROUNDS - 1 }, () => must(quiz.rounds[0])), must(quiz.rounds.at(-1))] };
    expect(roundFromDraft({ rounds: [{ questions: [{ q: "?", a: "!" }] }] }, full, { kind: "standard", tiebreak: 3 }, OPTIONS, testEnv("n")).round).toBeDefined();
    const prompt = addRoundPrompt(quiz, oneRound());
    expect(prompt).toContain("It has 4 of at most 20 rounds. Do not repeat a question it already has.");
    // The list says as many rounds as the count: the tiebreak is no "Round 5".
    expect(prompt).toContain("Round 4 · ");
    expect(prompt).not.toContain("Round 5 · ");
  });

  it("a long text in a tiebreak answer is read at once: no pattern backtracks on a run of digits", () => {
    const answer = (a: string): core.Answer | undefined => tiebreakIn(make({ ...base, tiebreak: [{ q: "How many?", a }] }).quiz)?.questions[0]?.answer;
    // Meant as a number but not written with a dot: left out (said), never taken as an open answer.
    expect(answer("1 989")).toBeUndefined();
    expect(answer("1.5")).toEqual({ type: "number", value: 1.5 });
    expect(answer("…")?.type).toBe("open");
    // The CPU time of this thread, not the wall clock: a busy machine stretches the clock (the bound failed under
    // load) but not the work done here; a pattern that backtracks would take seconds of it on 200,000 digits.
    const cpuMs = (since: CpuUsage): number => {
      const used = NODE.threadCpuUsage(since);
      return (used.user + used.system) / 1000;
    };
    fc.assert(fc.property(fc.integer({ min: 1000, max: 200_000 }), fc.constantFrom("x", "", " ,."), (length, end) => {
      const started = NODE.threadCpuUsage();
      answer(`${"9".repeat(length)}${end}`);
      return cpuMs(started) < 200;
    }), { numRuns: 20 });
  });

  it("a tiebreak list in a later part is lifted into the quiz that has none; the quiz's own wins, and the last later one", () => {
    const head = { name: "Q", rounds: [{ name: "A", questions: [{ q: "?", a: "!" }] }] };
    const read = (...parts: readonly unknown[]): unknown => {
      const pasted = readPasted(parts.map((part) => JSON.stringify(part)).join("\n\n"));
      return pasted.ok ? pasted.draft["tiebreak"] : pasted.reason;
    };
    expect(read(head, { tiebreak: [{ q: "1?", number: 1 }] })).toEqual([{ q: "1?", number: 1 }]);
    expect(read(head, { rounds: [{ name: "B", questions: [] }], tiebreak: [{ q: "2?", number: 2 }] }, { tiebreak: [{ q: "3?", number: 3 }] })).toEqual([{ q: "3?", number: 3 }]);
    expect(read({ ...head, tiebreak: [{ q: "own?", number: 0 }] }, { tiebreak: [{ q: "later?", number: 1 }] })).toEqual([{ q: "own?", number: 0 }]);
    expect(read({ tiebreak: [{ q: "before?", number: 1 }] }, head)).toBeUndefined();
    // Only loose rounds (made into a quiz): a tiebreak part written with them still comes along.
    expect(read([{ name: "A", questions: [{ q: "?", a: "!" }] }], { tiebreak: [{ q: "loose?", number: 4 }] })).toEqual([{ q: "loose?", number: 4 }]);
    expect(readPasted(`${JSON.stringify(head)}\n{ "tiebreak": [ { "q": "cut`)).toEqual({ ok: false, reason: "cut", parts: 1 });
  });

  it("the whole quiz's prompt and the site's guide ask for exactly 5; the prompt for questions never mentions them", () => {
    const wishes: QuizWishes = { topic: "", audience: "friends", difficulty: "medium", name: "", language: "en", rounds: 2, perRound: 5, answers: ["open"], seconds: 30, points: 1, specials: [], pictures: false, extra: "" };
    for (const text of [newQuizPrompt(wishes), draftGuide()]) {
      expect(text).toContain("All numbers are whole numbers, except a tiebreak `number`.");
      expect(text).toContain("- `tiebreak` (required): exactly 5 tiebreak questions, see \"Tiebreak questions\".");
      expect(text).toContain("### Tiebreak questions\n\n`tiebreak`: a list of exactly 5 questions");
      expect(text).toContain('"number": 8848.86');
    }
    expect(newQuizPrompt(wishes)).toContain("- Special rounds: none — write no special round\n- Tiebreak: exactly 5 tiebreak questions in \"tiebreak\" (always)\n");
    const quiz = must(make(DRAFT_EXAMPLE).quiz);
    for (const text of [addQuestionsPrompt(quiz, must(quiz.rounds[0]), wishes)]) {
      expect(text).toContain("All numbers are whole numbers.");
      expect(text).not.toContain("### Tiebreak questions");
      expect(text).not.toContain('"tiebreak"');
    }
  });

  it("the new rules have their words in English and Bulgarian", () => {
    const codes = ["number-invalid", "tiebreak-missing", "tiebreak-moved", "tiebreak-twice", "tiebreak-ignored"] as const;
    for (const code of codes) {
      for (const lang of ["en", "bg"] as const) expect(issueText({ level: "error", path: "tiebreak", code, values: { expected: 5, found: 3 } }, lang)).not.toMatch(/\{\w+\}/);
    }
    expect(issueText({ level: "error", path: "tiebreak", code: "tiebreak-missing", values: { expected: 5, found: 3 } })).toBe("The quiz needs exactly 5 tiebreak questions in \"tiebreak\", each with \"q\" and \"number\"; it has 3. (tiebreak)");
    expect(issueText({ level: "error", path: "tiebreak", code: "tiebreak-missing", values: { expected: 5, found: 3 } }, "bg")).toBe("Куизът трябва да има точно 5 въпроса за дузпи в \"tiebreak\", всеки с \"q\" и \"number\"; има 3. (tiebreak)");
  });
});

describe("tiebreak questions in a draft: any value", () => {
  it("never throws, never stops the quiz, and gives at most one tiebreak, last, of playable Numbers in range", () => {
    const question = fc.record({ q: fc.oneof(fc.string(), fc.constant("Year?")), number: fc.oneof(fc.double(), fc.integer(), fc.string(), fc.constant(null)), unit: fc.option(fc.string()), picture: fc.option(fc.string()) }, { requiredKeys: [] });
    const tiebreak = fc.oneof(fc.array(fc.oneof(question, fc.anything())), fc.anything());
    const round = fc.oneof(fc.constant({ name: "R", questions: [{ q: "?", a: "!" }] }), fc.record({ type: fc.constant("tiebreak"), questions: fc.array(question) }));
    fc.assert(fc.property(tiebreak, fc.array(round, { minLength: 1, maxLength: 4 }), (list, rounds) => {
      const result = make({ name: "Q", rounds: [{ name: "R", questions: [{ q: "?", a: "!" }] }, ...rounds], tiebreak: list });
      const quiz = must(result.quiz);
      const apart = quiz.rounds.filter((one) => one.kind === "tiebreak");
      expect(apart.length).toBeLessThanOrEqual(1);
      if (apart[0]) expect(quiz.rounds.at(-1)).toBe(apart[0]);
      for (const one of apart[0]?.questions ?? []) {
        expect(one.prompt.trim()).not.toBe("");
        const value = core.numberValue(one.answer);
        if (value !== null) expect(Math.abs(value) <= core.NUMBER_MAX_ABS && Math.round(value * 1000) / 1000 === value).toBe(true);
      }
    }));
  });
});
