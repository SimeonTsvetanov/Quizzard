// "Add a round with AI" (DECISIONS 2026-12-13): one round of the kind chosen, its settings by kind put on it in code,
// and 3 new tiebreak questions after the quiz's own every time — with an Undo that takes back exactly those. The
// whole quiz's prompt still asks for its 5, always.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import * as core from "../src/index.ts";
import { DRAFT_EXAMPLE, type DraftOptions, ROUND_CHOICES, type QuizWishes, type RoundChoice, type RoundSettings, type RoundWishes, addRoundPrompt, fromDraft, issueText, newQuizPrompt, roundDefaults, roundFromDraft, takeBackTopUp, tiebreakAsk, topUpTiebreak, withRoundSettings } from "../src/draft/index.ts";
import { testEnv } from "./helpers.ts";

const OPTIONS: DraftOptions = { now: "2026-12-13T10:00:00.000Z", language: "en", quizName: "New quiz", roundName: (number) => `Round ${String(number)}` };
const registries = core.createRegistries();

/** A finished tiebreak question. */
const written = (prompt: string, value = 1): core.Question => ({ id: `w-${prompt}`, kind: "text", prompt, answer: { type: "number", value } });

/** `count` empty Number questions, as Add question leaves them. */
function blanks(count: number, env: core.Env = testEnv("b")): core.Question[] {
  return Array.from({ length: count }, () => core.newQuestion("text", "number", env) ?? written("never"));
}

/** A quiz with one standard round of one question; with a tiebreak of these questions when they are given. */
function quizWith(questions?: readonly core.Question[], env: core.Env = testEnv("q")): core.Quiz {
  const quiz = core.addRound(core.createQuiz({ name: "Garden", language: "en", now: OPTIONS.now }, env), "Round 1", env);
  const withRound = core.addQuestion(quiz, quiz.rounds[0]?.id ?? "", {}, env);
  if (questions === undefined) return withRound;
  const made = core.addTiebreak(withRound, "Tiebreak", env);
  return { ...made, rounds: made.rounds.map((round) => (round.kind === "tiebreak" ? { ...round, questions } : round)) };
}

/** The tiebreak's questions as their texts ("" for an empty one). */
const tiebreakTexts = (quiz: core.Quiz): readonly string[] => core.tiebreakOf(quiz, registries.rounds)?.questions.map((question) => question.prompt) ?? [];

/** The choices of the form for a round of a kind, with its first settings. */
function wishesFor(kind: RoundChoice, more: Partial<RoundWishes> = {}): RoundWishes {
  return { topic: "Gardens", audience: "friends", difficulty: "medium", language: "en", answers: ["open", "choice"], pictures: true, extra: "", round: roundDefaults(kind, registries), ...more };
}

/** New tiebreak questions as an answer writes them. */
const numbers = (count: number, from = 1): object[] => Array.from({ length: count }, (_unused, index) => ({ q: `New ${String(from + index)}?`, number: from + index }));

describe("the prompt asks for one round of the kind chosen and 3 tiebreak questions", () => {
  const quiz = quizWith([written("Old one?"), written("Old two?")]);

  it.each(ROUND_CHOICES)("%s: ONE round, its shape, no other round, 3 tiebreak questions, no audio or video", (kind) => {
    const prompt = addRoundPrompt(quiz, wishesFor(kind));
    expect(prompt).toContain("# Add a round to a Quizmage quiz");
    expect(prompt).toContain("You are adding ONE round to the quiz \"Garden\"");
    expect(prompt).toMatch(/- The round: ONE /);
    expect(prompt).toContain("- Write no other round.");
    expect(prompt).toContain("- Tiebreak: exactly 3 new tiebreak questions, as the list's last item");
    expect(prompt).toContain("Write exactly 3 new ones, in the same list as its LAST item");
    expect(prompt).toContain("Its tiebreak questions so far — do not repeat one:\n\n1. Old one?\n2. Old two?");
    expect(prompt).toContain("the new round and the tiebreak questions as one LIST");
    expect(prompt.toLowerCase()).not.toMatch(/audio|video/);
    if (kind !== "standard") expect(prompt).toContain(`(type \`${kind}\`)`);
  });

  it("each kind says its own shape and frame", () => {
    expect(addRoundPrompt(quiz, wishesFor("standard", { round: { kind: "standard", questions: 8, seconds: 45, points: 2 } }))).toContain("- The round: ONE standard round of 8 questions; answers: open answers, multiple choice (mix them). Quizmage gives each question 45 seconds and 2 points.");
    expect(addRoundPrompt(quiz, wishesFor("pyramid"))).toContain("exactly 4 questions, question n asks for n answers. Quizmage gives each question 60 seconds.");
    expect(addRoundPrompt(quiz, wishesFor("safe"))).toContain("exactly 5 questions, each answered by one digit. Quizmage gives each question 45 seconds and a bonus of 3.");
    expect(addRoundPrompt(quiz, wishesFor("laugh"))).toContain("the teams get 5 minutes to think up a joke");
    expect(addRoundPrompt(quiz, wishesFor("task"))).toContain("a task the teams do in 3 minutes, for up to 3 points");
  });

  it("pictures only for a standard round and a Safe; a round without questions has no question format", () => {
    expect(addRoundPrompt(quiz, wishesFor("standard"))).toContain("REQUIRED: at least 2 of the 6 questions of the standard round have a picture");
    expect(addRoundPrompt(quiz, wishesFor("safe"))).toContain("Give pictures to some questions of the Safe round");
    for (const kind of ["pyramid", "laugh", "task"] as const) {
      const prompt = addRoundPrompt(quiz, wishesFor(kind));
      expect(prompt).toContain("- Pictures: no");
      expect(prompt).not.toContain("## Pictures");
    }
    expect(addRoundPrompt(quiz, wishesFor("task"))).not.toContain("### Every question");
  });

  it("asks for fewer when the tiebreak is nearly full, and for none when it is full", () => {
    const nearly = quizWith(Array.from({ length: core.MAX_QUESTIONS_PER_ROUND - 2 }, (_unused, index) => written(`Q${String(index)}`)));
    expect(addRoundPrompt(nearly, wishesFor("standard"))).toContain("- Tiebreak: exactly 2 new tiebreak questions");
    const full = quizWith(Array.from({ length: core.MAX_QUESTIONS_PER_ROUND }, (_unused, index) => written(`Q${String(index)}`)));
    const prompt = addRoundPrompt(full, wishesFor("standard"));
    expect(prompt).not.toContain("- Tiebreak:");
    expect(prompt).toContain("One JSON list holding the new round.");
    // A quiz without a tiebreak is asked for 3 too, and told it has none.
    expect(addRoundPrompt(quizWith(), wishesFor("standard"))).toContain("It has no tiebreak questions yet.");
  });

  it("no difficulty for a joke or a task: they have no questions to make harder", () => {
    for (const kind of ["laugh", "task"] as const) expect(addRoundPrompt(quiz, wishesFor(kind))).toContain("- Players: friends\n");
    for (const kind of ["standard", "pyramid", "safe"] as const) expect(addRoundPrompt(quiz, wishesFor(kind))).toContain("- Players: friends; difficulty: medium");
  });

  it("a question of the round has no time or points of its own: the person chose them (a whole quiz's still may)", () => {
    for (const kind of ["standard", "pyramid", "safe"] as const) {
      const prompt = addRoundPrompt(quiz, wishesFor(kind));
      expect(prompt).not.toContain("A question may have its own `seconds`");
      expect(prompt).not.toContain("\"seconds\"");
      expect(prompt).not.toContain("\"points\"");
    }
    expect(addRoundPrompt(quiz, wishesFor("standard"))).toContain("No `seconds` or `points`, on the round or on a question: Quizmage gives every question the time and points the person chose.");
    expect(newQuizPrompt({ topic: "", audience: "friends", difficulty: "medium", name: "", language: "en", rounds: 2, perRound: 3, answers: ["open"], seconds: 30, points: 1, specials: [], pictures: false, extra: "" })).toContain("A question may have its own `seconds`, `points` and `pointsNote`");
  });
});

describe("a whole quiz with AI always brings its tiebreak questions", () => {
  const wishes = fc.record({
    rounds: fc.integer({ min: 0, max: 10 }),
    perRound: fc.constantFrom(3, 6, 10),
    specials: fc.subarray(["pyramid", "safe", "laugh", "task"] as const),
    pictures: fc.boolean(),
    extra: fc.string({ maxLength: 40 }),
  });

  it("whatever is chosen, the prompt asks for exactly 5 (no choice for it)", () => {
    fc.assert(fc.property(wishes, (chosen) => {
      const all: QuizWishes = { topic: "", audience: "friends", difficulty: "medium", name: "", language: "en", answers: ["open"], seconds: 30, points: 1, ...chosen };
      const prompt = newQuizPrompt(all);
      return prompt.includes("- Tiebreak: exactly 5 tiebreak questions in \"tiebreak\" (always)") && prompt.includes("`tiebreak`: a list of exactly 5 questions");
    }), { seed: 20261213 });
  });

  it("the answer's tiebreak questions are in the quiz it makes", () => {
    const quiz = fromDraft(DRAFT_EXAMPLE, OPTIONS, testEnv()).quiz;
    expect(core.tiebreakOf(quiz ?? quizWith(), registries.rounds)?.questions).toHaveLength(5);
  });
});

describe("the answer: one round, its tiebreak questions", () => {
  const ask = { kind: "standard", tiebreak: 3 } as const;
  const standard = (name: string): object => ({ name, questions: [{ q: `${name}?`, a: "!" }] });
  const pyramid = { type: "pyramid", name: "P", questions: [1, 2, 3, 4].map((n) => ({ q: `Name ${String(n)}.`, accepted: ["a", "b", "c", "d"].slice(0, n) })) };
  const read = (input: unknown, asked: { readonly kind: RoundChoice; readonly tiebreak: number; readonly questions?: number } = ask, quiz = quizWith()): ReturnType<typeof roundFromDraft> => roundFromDraft(input, quiz, asked, OPTIONS, testEnv("r"));

  it("one round and 3 tiebreak questions as the list's last item: both read, nothing left out", () => {
    const result = read({ rounds: [standard("A"), { type: "tiebreak", questions: numbers(3) }] });
    expect([result.round?.name, result.leftOut, result.issues]).toEqual(["A", 0, []]);
    expect(result.tiebreak.map((question) => question.prompt)).toEqual(["New 1?", "New 2?", "New 3?"]);
  });

  it("several rounds: the first of the kind asked for, the others counted as left out — never read", () => {
    const result = read({ rounds: [standard("A"), pyramid, { type: "pyramid", name: "Broken", questions: [] }] }, { kind: "pyramid", tiebreak: 3 });
    expect([result.round?.kind, result.round?.name, result.leftOut]).toEqual(["pyramid", "P", 2]);
    expect(result.issues).toEqual([]);
  });

  it("no round of the kind asked for: a problem for the assistant, nothing added", () => {
    const result = read({ rounds: [standard("A"), standard("B"), { type: "tiebreak", questions: numbers(3) }] }, { kind: "safe", tiebreak: 3 });
    expect(result.round).toBeUndefined();
    expect(result.issues.map((issue) => `${issue.level}:${issue.path}:${issue.code}:${String(issue.values["kind"])}`)).toEqual(["error:rounds:round-wrong-kind:safe"]);
    expect(issueText(result.issues[0] ?? { level: "error", path: "", code: "not-object", values: {} }, "en")).toBe("No round of the kind asked for came. Send ONE round with \"type\": \"safe\". (rounds)");
    // A pyramid asked, a standard round sent without a type: the same.
    expect(read({ rounds: [standard("A")] }, { kind: "pyramid", tiebreak: 3 }).issues.map((issue) => issue.code)).toEqual(["round-wrong-kind"]);
  });

  it("no tiebreak questions, fewer, or more than asked: what came, at most as many as asked", () => {
    expect(read({ rounds: [standard("A")] }).tiebreak).toEqual([]);
    expect(read({ rounds: [standard("A")], tiebreak: numbers(2) }).tiebreak).toHaveLength(2);
    expect(read({ rounds: [standard("A"), { type: "tiebreak", questions: numbers(5) }] }).tiebreak.map((one) => one.prompt)).toEqual(["New 1?", "New 2?", "New 3?"]);
  });

  it("a problem in the round taken stops it; no round at all is a problem", () => {
    expect(read({ rounds: [{ name: "A", questions: [{ q: "?" }] }] }).round).toBeUndefined();
    expect(read({ rounds: [{ type: "tiebreak", questions: numbers(3) }] }).issues.map((issue) => issue.code)).toEqual(["no-rounds"]);
    expect(read("text").issues.map((issue) => issue.code)).toEqual(["not-object"]);
  });

  it("a standard round with more questions than asked keeps the first ones; with fewer, what came", () => {
    const many = { name: "A", questions: Array.from({ length: 8 }, (_unused, index) => ({ q: `Q${String(index + 1)}?`, a: "!", picture: { flag: ["jp", "fr", "de", "it", "es", "pt", "gr", "bg"][index] } })) };
    const cut = read({ rounds: [many] }, { kind: "standard", tiebreak: 0, questions: 6 });
    expect([cut.round?.questions.length, cut.found, cut.pictures.length]).toEqual([6, 8, 6]);
    expect(cut.round?.questions.at(-1)?.prompt).toBe("Q6?");
    const few = read({ rounds: [{ ...many, questions: many.questions.slice(0, 4) }] }, { kind: "standard", tiebreak: 0, questions: 6 });
    expect([few.round?.questions.length, few.found]).toEqual([4, 4]);
  });

  it("a second tiebreak item is left out (said); one that cannot be played is left out too", () => {
    const item = (q: string, number: unknown): object => ({ type: "tiebreak", questions: [{ q, number }] });
    const result = read({ rounds: [standard("A"), item("Kept?", "about 5"), item("Second?", 2)] });
    expect(result.round?.name).toBe("A");
    expect(result.tiebreak).toEqual([]);
    expect(result.issues.map((issue) => `${issue.level}:${issue.path}:${issue.code}`)).toEqual(["fixed:rounds[1].questions[0].number:number-invalid", "fixed:rounds[2]:tiebreak-twice"]);
  });

  it("an unplayable tiebreak question is left out; the playable ones stay, in order", () => {
    const result = read({ rounds: [standard("A"), { type: "tiebreak", questions: [{ q: "One?", number: 1 }, { q: "Two?" }, { q: "", number: 3 }, { q: "Four?", number: 4 }] }] });
    expect(result.tiebreak.map((question) => question.prompt)).toEqual(["One?", "Four?"]);
  });

  it("never throws, and gives a round or an error for any input", () => {
    fc.assert(fc.property(fc.jsonValue(), fc.constantFrom(...ROUND_CHOICES), (input, kind) => {
      const result = read(input, { kind, tiebreak: 3 });
      return result.round !== undefined || result.issues.some((issue) => issue.level === "error");
    }), { seed: 20261213, numRuns: 300 });
  });
});

describe("the settings chosen are the round's, by kind", () => {
  it("the first settings are the kind's own, as Add round gives them", () => {
    expect(ROUND_CHOICES.map((kind) => roundDefaults(kind, registries))).toEqual([
      { kind: "standard", questions: 6, seconds: core.DEFAULT_SECONDS, points: core.DEFAULT_POINTS },
      { kind: "pyramid", seconds: core.pyramidRound.shape?.seconds },
      { kind: "safe", seconds: core.safeRound.shape?.seconds, bonus: core.SAFE_BONUS_DEFAULT },
      { kind: "laugh", seconds: core.laughRound.shape?.seconds, first: core.LAUGH_FIRST_DEFAULT, second: core.LAUGH_SECOND_DEFAULT },
      { kind: "task", seconds: core.taskRound.shape?.seconds, points: core.TASK_POINTS_DEFAULT },
    ]);
  });

  /** The round an answer of one kind gives, with the settings put on it. */
  function settled(round: object, settings: RoundSettings): core.Round {
    const made = roundFromDraft({ rounds: [round] }, quizWith(), { kind: settings.kind, tiebreak: 0 }, OPTIONS, testEnv("s")).round;
    if (!made) throw new Error("no round");
    return withRoundSettings(made, settings, registries);
  }

  it("standard: time and points per question, whatever the answer wrote", () => {
    const round = settled({ name: "A", seconds: 90, points: 5, questions: [{ q: "?", a: "!" }] }, { kind: "standard", questions: 6, seconds: 20, points: 2 });
    expect([round.defaults.seconds, round.defaults.points.value]).toEqual([20, 2]);
  });

  it("standard: a question's own time and points are dropped — every question plays with the chosen ones", () => {
    const round = settled({ name: "A", questions: [{ q: "Easy?", a: "!" }, { q: "Hard?", a: "!", seconds: 45, points: 2, pointsNote: "1 for each half" }] }, { kind: "standard", questions: 6, seconds: 20, points: 3 });
    expect(round.questions.map((question) => [question.seconds, question.points])).toEqual([[undefined, undefined], [undefined, undefined]]);
    expect([round.defaults.seconds, round.defaults.points.value]).toEqual([20, 3]);
  });

  it("pyramid and safe: the time of every question (none of their own), the safe's bonus", () => {
    const pyramid = settled({ type: "pyramid", name: "P", questions: [1, 2, 3, 4].map((n) => ({ q: "?", seconds: 10, accepted: ["a", "b", "c", "d"].slice(0, n) })) }, { kind: "pyramid", seconds: 90 });
    expect([pyramid.defaults.seconds, pyramid.questions.map((question) => question.seconds)]).toEqual([90, [undefined, undefined, undefined, undefined]]);
    const safe = settled({ type: "safe", name: "S", bonus: 9, questions: [1, 2, 3, 4, 5].map((digit) => ({ q: "?", digit })) }, { kind: "safe", seconds: 30, bonus: 5 });
    expect([safe.defaults.seconds, core.safeBonus(safe)]).toEqual([30, 5]);
  });

  it("laugh and task: minutes, prizes and the most points — the question's points follow", () => {
    const laugh = settled({ type: "laugh", name: "L", first: 1, second: 0 }, { kind: "laugh", seconds: 240, first: 6, second: 2 });
    expect([laugh.defaults.seconds, core.laughPrizes(laugh), laugh.questions[0]?.points?.value]).toEqual([240, { first: 6, second: 2 }, 6]);
    const task = settled({ type: "task", name: "T", text: "Sing.", points: 1 }, { kind: "task", seconds: 120, points: 8 });
    expect([task.defaults.seconds, core.taskPoints(task), task.questions[0]?.points?.value]).toEqual([120, 8, 8]);
  });

  it("a round of another kind keeps its own values", () => {
    const made = roundFromDraft({ rounds: [{ name: "A", questions: [{ q: "?", a: "!" }] }] }, quizWith(), { kind: "standard", tiebreak: 0 }, OPTIONS, testEnv("s")).round;
    if (!made) throw new Error("no round");
    expect(withRoundSettings(made, { kind: "safe", seconds: 10, bonus: 1 }, registries)).toBe(made);
  });
});

describe("the tiebreak top-up: always after the quiz's own, and its Undo", () => {
  const env = testEnv("t");
  const fresh = (prompts: readonly string[]): core.Question[] => prompts.map((prompt) => ({ ...written(prompt), id: `n-${prompt}` }));

  it("3 written: they stay first and in order, the 3 new ones follow", () => {
    const quiz = quizWith([written("A"), written("B"), written("C")]);
    const topUp = topUpTiebreak(quiz, fresh(["X", "Y", "Z"]), "Tiebreak", env);
    expect(tiebreakTexts(topUp.quiz)).toEqual(["A", "B", "C", "X", "Y", "Z"]);
    expect([topUp.added.length, topUp.filled.size, topUp.isCreated]).toEqual([3, 0, false]);
  });

  it("empty places are filled first, the rest appended; Undo empties them again", () => {
    const quiz = quizWith([written("A"), ...blanks(1), written("C"), ...blanks(1)]);
    const topUp = topUpTiebreak(quiz, fresh(["X", "Y", "Z"]), "Tiebreak", env);
    expect(tiebreakTexts(topUp.quiz)).toEqual(["A", "X", "C", "Y", "Z"]);
    expect(takeBackTopUp(topUp.quiz, topUp, registries)).toEqual(quiz);
  });

  it("a quiz without a tiebreak gets one with only the new questions; Undo removes it", () => {
    const quiz = quizWith();
    const topUp = topUpTiebreak(quiz, fresh(["X", "Y", "Z"]), "Tiebreak", env);
    expect([tiebreakTexts(topUp.quiz), topUp.isCreated]).toEqual([["X", "Y", "Z"], true]);
    expect(takeBackTopUp(topUp.quiz, topUp, registries)).toEqual(quiz);
  });

  it("at the limit, as many as fit", () => {
    const quiz = quizWith(Array.from({ length: core.MAX_QUESTIONS_PER_ROUND - 1 }, (_unused, index) => written(`Q${String(index)}`)));
    expect(tiebreakAsk(quiz, registries)).toBe(1);
    const topUp = topUpTiebreak(quiz, fresh(["X", "Y", "Z"]), "Tiebreak", env);
    expect(topUp.added.map((question) => question.prompt)).toEqual(["X"]);
    expect(tiebreakTexts(topUp.quiz)).toHaveLength(core.MAX_QUESTIONS_PER_ROUND);
  });

  it("Undo takes back only the top-up: a question written since stays", () => {
    const quiz = quizWith([written("A")]);
    const topUp = topUpTiebreak(quiz, fresh(["X", "Y", "Z"]), "Tiebreak", env);
    const round = core.tiebreakOf(topUp.quiz, registries.rounds);
    const later = { ...topUp.quiz, rounds: topUp.quiz.rounds.map((one) => (one === round ? { ...one, questions: [...one.questions, written("Later")] } : one)) };
    expect(tiebreakTexts(takeBackTopUp(later, topUp, registries))).toEqual(["A", "Later"]);
  });

  it("for any tiebreak, the written questions keep their order first and Undo gives back the quiz as it was", () => {
    const question = fc.oneof(fc.constant<"blank">("blank"), fc.string({ minLength: 1, maxLength: 6 }).map((prompt) => `W${prompt}`));
    fc.assert(fc.property(fc.option(fc.array(question, { maxLength: core.MAX_QUESTIONS_PER_ROUND })), fc.integer({ min: 0, max: 3 }), (shape, count) => {
      const questions = shape?.map((one, index) => (one === "blank" ? { ...(blanks(1)[0] ?? written("x")), id: `b${String(index)}` } : { ...written(one), id: `w${String(index)}` }));
      const quiz = quizWith(questions);
      const topUp = topUpTiebreak(quiz, fresh(Array.from({ length: count }, (_unused, index) => `N${String(index)}`)), "Tiebreak", testEnv("p"));
      const writtenBefore = (questions ?? []).filter((one) => !core.isBlankTiebreakQuestion(one)).map((one) => one.id);
      const after = core.tiebreakOf(topUp.quiz, registries.rounds)?.questions.map((one) => one.id) ?? [];
      const keptInOrder = after.filter((id) => writtenBefore.includes(id)).join() === writtenBefore.join();
      const room = core.MAX_QUESTIONS_PER_ROUND - writtenBefore.length;
      return keptInOrder && topUp.added.length === Math.min(count, room) && JSON.stringify(takeBackTopUp(topUp.quiz, topUp, registries)) === JSON.stringify(quiz);
    }), { seed: 20261213, numRuns: 200 });
  });
});
