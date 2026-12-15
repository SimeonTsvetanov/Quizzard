// Playing alone, the Golden pyramid (SOLO-SPEC §8 P4): each answer of a list judged on its own — empty and typed twice
// fixed wrong, a perfect match proposed right, the rest the person's — how many answers a place takes, the answers
// still to mark and the round's points, 1 an answer marked right.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type Answer, type Given, type Question, type Round, type RoundKind, type SoloRules, answersAsked, createRegistry, finalItemMarks, isAnsweredOnSlide, judgeItems, questionMarks, roundMaxPoints, soloRoundPoints, unmarked } from "../src/play.ts";

const EN: SoloRules = { lang: "en" };
const WRONG = { fixed: true, mark: "wrong" } as const;
const RIGHT = { fixed: false, proposed: "right" } as const;
const ASK = { fixed: false, proposed: undefined } as const;

function question(id: string, answer: Answer): Question {
  return { id, kind: "text", prompt: `${id}?`, answer };
}

function round(kind: string, questions: readonly Question[]): Round {
  return { id: "r", kind, name: "Round", defaults: { seconds: 60, points: { value: 1 }, questionKind: "text", answerType: "list" }, questions };
}

const list = (id: string, ...items: string[]): Question => question(id, { type: "list", items });
const given = (...items: string[]): Given => ({ type: "list", items });
/** A Golden pyramid: question n accepts n + 1 answers ("A1" … ), so one can be wrong. */
const PYRAMID = round("pyramid", [1, 2, 3, 4].map((n) => list(`p${String(n)}`, ...Array.from({ length: n + 1 }, (_, index) => `A${String(index + 1)}`))));

describe("judgeItems (P4)", () => {
  it("an empty answer is fixed wrong; a perfect match, case and spaces folded, is proposed right; anything else is the person's", () => {
    const capitals = list("c", "Rome", "  Paris ", "Sofia");
    expect(judgeItems(capitals, given("rome", "", "  NEW   york"), 3)).toEqual([RIGHT, WRONG, ASK]);
    expect(judgeItems(capitals, given("PARIS", " \t "), 2)).toEqual([RIGHT, WRONG]);
    // "Rom" for "Rome" cannot be guessed: only a perfect match is proposed.
    expect(judgeItems(capitals, given("Rom"), 1)).toEqual([ASK]);
  });

  it("the same answer typed again later in the question is fixed wrong: it counts once", () => {
    const capitals = list("c", "Rome", "Paris", "Sofia");
    expect(judgeItems(capitals, given("Rome", " rome", "ROME  "), 3)).toEqual([RIGHT, WRONG, WRONG]);
    expect(judgeItems(capitals, given("Lyon", "lyon", "Paris"), 3)).toEqual([ASK, WRONG, RIGHT]);
    // An empty place between them changes nothing.
    expect(judgeItems(capitals, given("Sofia", "", "sofia"), 3)).toEqual([RIGHT, WRONG, WRONG]);
  });

  it("folds Unicode as typed answers are (NFC)", () => {
    expect(judgeItems(list("c", "Café"), given("café"), 1)).toEqual([RIGHT]);
  });

  it("reads one text per answer asked for: extra texts are not read, missing ones are empty", () => {
    expect(judgeItems(list("c", "A", "B"), given("A", "B", "C"), 2)).toEqual([RIGHT, RIGHT]);
    expect(judgeItems(list("c", "A", "B"), given("A"), 3)).toEqual([RIGHT, WRONG, WRONG]);
    expect(judgeItems(list("c", "A"), given("A"), 0)).toEqual([]);
  });

  it("nothing given, or a given of another type, is every answer empty; a question without a list accepts nothing", () => {
    expect(judgeItems(list("c", "A"), undefined, 2)).toEqual([WRONG, WRONG]);
    expect(judgeItems(list("c", "A"), { type: "open", text: "A" }, 1)).toEqual([WRONG]);
    expect(judgeItems(question("o", { type: "open", text: "A" }), given("A"), 1)).toEqual([ASK]);
  });
});

describe("finalItemMarks", () => {
  it("a fixed mark wins over the person's; the person's over the proposal; `null` = not marked", () => {
    const capitals = list("c", "Rome", "Paris");
    expect(finalItemMarks(capitals, given("Rome", "", "Lyon", "Paris"), [false, true, null, null], 4)).toEqual(["wrong", "wrong", undefined, "right"]);
    expect(finalItemMarks(capitals, given("Lyon", "Rome"), [true, false], 2)).toEqual(["right", "wrong"]);
    expect(finalItemMarks(capitals, given("Lyon"), undefined, 1)).toEqual([undefined]);
  });
});

describe("answersAsked and isAnsweredOnSlide", () => {
  it("a Golden pyramid's list at place n takes n + 1 answers; a type answered alone takes one", () => {
    expect([0, 1, 2, 3].map((index) => answersAsked(PYRAMID, index))).toEqual([1, 2, 3, 4]);
    expect(answersAsked(round("pyramid", [question("o", { type: "open", text: "x" })]), 0)).toBe(1);
    expect(isAnsweredOnSlide(PYRAMID)).toBe(true);
  });

  it("is 0 for a list in a round kind without answersAt, a \"none\", an unknown type, a place with no question", () => {
    expect(answersAsked(round("standard", [list("l", "Ohio")]), 0)).toBe(0);
    expect(answersAsked(round("laugh", [question("n", { type: "none" })]), 0)).toBe(0);
    expect(answersAsked(round("pyramid", [question("w", { type: "wheel" })]), 0)).toBe(0);
    expect(answersAsked(PYRAMID, 4)).toBe(0);
    expect(isAnsweredOnSlide(round("standard", [question("o", { type: "open", text: "x" }), list("l", "Ohio")]))).toBe(false);
  });

  it("asks the round kinds given, never the kind's id: a registry whose pyramid has no answersAt keeps the list by hand", () => {
    const plain: RoundKind = { id: "pyramid", screens: () => [] };
    const counted: RoundKind = { id: "lists", screens: () => [], answersAt: () => 2 };
    const kinds = createRegistry<RoundKind>([plain, counted]);
    expect(answersAsked(PYRAMID, 0, kinds)).toBe(0);
    expect(answersAsked(round("lists", [list("l", "A")]), 0, kinds)).toBe(2);
  });
});

describe("a pyramid's unmarked answers and points (P4, P5)", () => {
  // p1 "A1" right; p2 "a1" right + "Z" to mark; p3 "A1", "a1 " typed twice, ""; p4 nothing.
  const answers = { p1: given("A1"), p2: given("a1", "Z"), p3: given("A1", "a1 ", "") };

  it("questionMarks: one mark per answer asked for", () => {
    const played = { answers, marks: {} };
    expect(questionMarks(PYRAMID, 1, played, EN)).toEqual(["right", undefined]);
    expect(questionMarks(PYRAMID, 2, played, EN)).toEqual(["right", "wrong", "wrong"]);
    expect(questionMarks(PYRAMID, 3, played, EN)).toEqual(["wrong", "wrong", "wrong", "wrong"]);
    expect(questionMarks(PYRAMID, 9, played, EN)).toEqual([]);
  });

  it("unmarked lists a question while one of its typed answers has no mark nor proposal", () => {
    expect(unmarked(PYRAMID, answers, {}, EN)).toEqual(["p2"]);
    expect(unmarked(PYRAMID, answers, {}, EN, { p2: [null, false] })).toEqual([]);
    // A mark of a fixed answer, or of one in another place, does not count for it.
    expect(unmarked(PYRAMID, answers, {}, EN, { p2: [true, null] })).toEqual(["p2"]);
    // A mark kept for a question answered alone is not a mark of a list's answer.
    expect(unmarked(PYRAMID, answers, { p2: true }, EN)).toEqual(["p2"]);
    expect(unmarked(PYRAMID, {}, {}, EN)).toEqual([]);
  });

  it("gives 1 point an answer marked right — an answer typed twice counts once — and never the questions' own points", () => {
    expect(soloRoundPoints(PYRAMID, answers, {}, EN)).toBe(3);
    expect(soloRoundPoints(PYRAMID, answers, {}, EN, { p2: [null, true] })).toBe(4);
    expect(soloRoundPoints(PYRAMID, answers, {}, EN, { p1: [false], p2: [false, false] })).toBe(1);
    expect(soloRoundPoints(PYRAMID, {}, {}, EN)).toBe(0);
    const all = Object.fromEntries(PYRAMID.questions.map((one, index) => [one.id, given(...Array.from({ length: index + 1 }, (_, item) => `A${String(item + 1)}`))]));
    expect(soloRoundPoints({ ...PYRAMID, questions: PYRAMID.questions.map((one) => ({ ...one, points: { value: 7 } })) }, all, {}, EN)).toBe(10);
  });
});

describe("pyramid properties", () => {
  const text = fc.oneof(fc.constantFrom("", " ", "A1", "a1", " A2 ", "B"), fc.string({ maxLength: 6 }));
  const lists = fc.array(fc.array(text, { maxLength: 6 }), { minLength: 4, maxLength: 4 });
  const marks = fc.array(fc.array(fc.option(fc.boolean(), { nil: null }), { maxLength: 6 }), { minLength: 4, maxLength: 4 });

  it("judging never throws and gives one judgement an answer asked for; a text equal (folded) to an earlier one is fixed wrong", () => {
    fc.assert(fc.property(fc.array(text, { maxLength: 8 }), fc.integer({ min: 0, max: 6 }), (items, asks) => {
      const judgements = judgeItems(list("c", "A1", "A2"), given(...items), asks);
      expect(judgements).toHaveLength(asks);
      const fold = (one: string): string => one.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();
      judgements.forEach((judgement, index) => {
        const typed = fold(items[index] ?? "");
        if (typed === "" || items.slice(0, index).some((earlier) => fold(earlier) === typed)) expect(judgement).toEqual(WRONG);
        else expect(judgement.fixed).toBe(false);
      });
    }));
  });

  it("the round's points stay within 0 and 10; nothing is unmarked once every answer has a mark", () => {
    fc.assert(fc.property(lists, marks, (texts, own) => {
      const answers = Object.fromEntries(texts.map((items, index) => [`p${String(index + 1)}`, given(...items)]));
      const itemMarks = Object.fromEntries(own.map((one, index) => [`p${String(index + 1)}`, one]));
      const points = soloRoundPoints(PYRAMID, answers, {}, EN, itemMarks) ?? Number.NaN;
      expect(points).toBeGreaterThanOrEqual(0);
      expect(points).toBeLessThanOrEqual(roundMaxPoints(PYRAMID));
      const all = Object.fromEntries([1, 2, 3, 4].map((n) => [`p${String(n)}`, Array<boolean>(n).fill(true)]));
      expect(unmarked(PYRAMID, answers, {}, EN, all)).toEqual([]);
    }), { numRuns: 300 });
  });
});
