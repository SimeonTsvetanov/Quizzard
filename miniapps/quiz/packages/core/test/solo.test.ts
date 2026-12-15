// Playing alone (SOLO-SPEC S3–S5): judging what one person gave, the mark that counts, the answers that
// still need a mark and the round's points — by example, every answer type and its edges.
import { describe, expect, it } from "vitest";
import { type Answer, type Given, type Question, type Round, type SoloRules, finalMark, isAnswerable, judge, soloRoundPoints, unmarked } from "../src/play.ts";

const EN: SoloRules = { lang: "en" };
const BG: SoloRules = { lang: "bg" };
const DE: SoloRules = { lang: "de" };

/** A question with an answer; `points` = its own points. */
function question(id: string, answer: Answer, points?: number): Question {
  return { id, kind: "text", prompt: `${id}?`, answer, ...(points === undefined ? {} : { points: { value: points } }) };
}

/** A round of a kind with the given questions; each is worth `points` unless it has its own. */
function round(kind: string, questions: readonly Question[], points = 1, data?: Readonly<Record<string, unknown>>): Round {
  return { id: "r1", kind, name: "Round", defaults: { seconds: 30, points: { value: points }, questionKind: "text", answerType: "open" }, questions, ...(data ? { data } : {}) };
}

const options = [{ id: "a", text: "Mars" }, { id: "b", text: "Europa" }, { id: "c", text: "Venus" }];
const one = question("q1", { type: "choice", options, correct: ["b"] });
const several = question("q2", { type: "choice", options, correct: ["a", "c"] });
const truth = question("q3", { type: "trueFalse", correct: false });
const bush = question("q4", { type: "open", text: "George  Bush" });
const height = question("q5", { type: "number", value: 8848.86, unit: "m" });
const digit = (id: string, value?: number): Question => question(id, value === undefined ? { type: "digit" } : { type: "digit", digit: value });
const picked = (...ids: string[]): Given => ({ type: "choice", picked: ids });
const typed = (text: string): Given => ({ type: "open", text });
const number = (text: string): Given => ({ type: "number", text });

describe("isAnswerable", () => {
  it("is true for the five types answered on the slide and false for list, none and unknown ones", () => {
    expect([one, truth, bush, height, digit("d")].every(isAnswerable)).toBe(true);
    expect(isAnswerable(question("p", { type: "list", items: ["Ohio"] }))).toBe(false);
    expect(isAnswerable(question("l", { type: "none" }))).toBe(false);
    expect(isAnswerable(question("w", { type: "wheel" }))).toBe(false);
  });
});

describe("judge: tapped answers are fixed (S3)", () => {
  it("choice with one right option: right only for it; nothing picked is wrong", () => {
    expect(judge(one, picked("b"), EN)).toEqual({ fixed: true, mark: "right" });
    expect(judge(one, picked("a"), EN)).toEqual({ fixed: true, mark: "wrong" });
    expect(judge(one, picked(), EN)).toEqual({ fixed: true, mark: "wrong" });
    expect(judge(one, undefined, EN)).toEqual({ fixed: true, mark: "wrong" });
  });

  it("choice with several right options is all or nothing: one missing or one extra is wrong", () => {
    expect(judge(several, picked("c", "a"), EN)).toEqual({ fixed: true, mark: "right" });
    expect(judge(several, picked("a", "c", "a"), EN)).toEqual({ fixed: true, mark: "right" });
    expect(judge(several, picked("a"), EN)).toEqual({ fixed: true, mark: "wrong" });
    expect(judge(several, picked("a", "b", "c"), EN)).toEqual({ fixed: true, mark: "wrong" });
    expect(judge(several, picked("a", "zz"), EN)).toEqual({ fixed: true, mark: "wrong" });
  });

  it("true/false: the same value is right", () => {
    expect(judge(truth, { type: "trueFalse", value: false }, EN)).toEqual({ fixed: true, mark: "right" });
    expect(judge(truth, { type: "trueFalse", value: true }, EN)).toEqual({ fixed: true, mark: "wrong" });
    expect(judge(truth, undefined, EN)).toEqual({ fixed: true, mark: "wrong" });
  });

  it("digit: the same digit is right; a Safe question without its digit is never right", () => {
    expect(judge(digit("d", 7), { type: "digit", digit: 7 }, EN)).toEqual({ fixed: true, mark: "right" });
    expect(judge(digit("d", 7), { type: "digit", digit: 1 }, EN)).toEqual({ fixed: true, mark: "wrong" });
    expect(judge(digit("d"), { type: "digit", digit: 0 }, EN)).toEqual({ fixed: true, mark: "wrong" });
  });

  it("an answer of another type counts as nothing given", () => {
    expect(judge(truth, picked("a"), EN)).toEqual({ fixed: true, mark: "wrong" });
    expect(judge(bush, number("1"), EN)).toEqual({ fixed: true, mark: "wrong" });
  });

  it("a question that is not answered on the slide is the person's: nothing proposed", () => {
    expect(judge(question("l", { type: "none" }), undefined, EN)).toEqual({ fixed: false, proposed: undefined });
  });
});

describe("judge: typed answers are the person's to mark (S4)", () => {
  it("missing or empty after trimming is fixed wrong", () => {
    expect(judge(bush, undefined, EN)).toEqual({ fixed: true, mark: "wrong" });
    expect(judge(bush, typed(" \n\t "), EN)).toEqual({ fixed: true, mark: "wrong" });
    expect(judge(height, number(""), EN)).toEqual({ fixed: true, mark: "wrong" });
  });

  it("open: proposes right on a perfect match, letter case and spaces aside", () => {
    expect(judge(bush, typed("  george   BUSH "), EN)).toEqual({ fixed: false, proposed: "right" });
    expect(judge(bush, typed("George Bush"), EN)).toEqual({ fixed: false, proposed: "right" });
  });

  it("open: compares composed and decomposed letters as the same (NFC)", () => {
    const cafe = question("c", { type: "open", text: "Café" });
    expect(judge(cafe, typed("café"), EN)).toEqual({ fixed: false, proposed: "right" });
  });

  it("open: \"D. Bush\" for \"George Bush\" is never guessed — no proposal, never wrong", () => {
    expect(judge(bush, typed("D. Bush"), EN)).toEqual({ fixed: false, proposed: undefined });
    expect(judge(question("e", { type: "open", text: "" }), typed("anything"), EN)).toEqual({ fixed: false, proposed: undefined });
  });

  it("number: proposes right for the answer's value in English and Bulgarian notation", () => {
    expect(judge(height, number("8,848.86"), EN)).toEqual({ fixed: false, proposed: "right" });
    expect(judge(height, number("8848,86"), BG)).toEqual({ fixed: false, proposed: "right" });
    expect(judge(height, number("8 848,86"), BG)).toEqual({ fixed: false, proposed: "right" });
    expect(judge(height, number("8848,86"), EN)).toEqual({ fixed: false, proposed: undefined });
    expect(judge(height, number("8849"), EN)).toEqual({ fixed: false, proposed: undefined });
    expect(judge(height, number("about 8848"), EN)).toEqual({ fixed: false, proposed: undefined });
  });

  it("number: in a German quiz the comma is the decimal mark and the point groups thousands (1.000,5)", () => {
    expect(judge(height, number("8848,86"), DE)).toEqual({ fixed: false, proposed: "right" });
    expect(judge(height, number("8.848,86"), DE)).toEqual({ fixed: false, proposed: "right" });
    expect(judge(height, number("8848.86"), DE)).toEqual({ fixed: false, proposed: undefined });
    expect(judge(height, number("8849"), DE)).toEqual({ fixed: false, proposed: undefined });
  });

  it("number: compared on the answer's rounding; an answer without a number proposes nothing", () => {
    expect(judge(height, number("8848.8604"), EN)).toEqual({ fixed: false, proposed: "right" });
    expect(judge(question("n", { type: "number" }), number("5"), EN)).toEqual({ fixed: false, proposed: undefined });
  });
});

describe("finalMark", () => {
  it("a fixed mark wins over the person's own", () => {
    expect(finalMark(one, picked("a"), true, EN)).toBe("wrong");
    expect(finalMark(bush, typed(""), true, EN)).toBe("wrong");
  });

  it("the person's own mark wins over the proposal; without either the answer is not marked", () => {
    expect(finalMark(bush, typed("george bush"), false, EN)).toBe("wrong");
    expect(finalMark(bush, typed("D. Bush"), true, EN)).toBe("right");
    expect(finalMark(bush, typed("george bush"), undefined, EN)).toBe("right");
    expect(finalMark(bush, typed("D. Bush"), undefined, EN)).toBeUndefined();
  });
});

describe("unmarked", () => {
  it("lists the typed answers without a mark or a proposal, in the round's order", () => {
    const paris = question("q6", { type: "open", text: "Paris" });
    const quiz = round("standard", [paris, one, bush, height]);
    const answers = { q6: typed("Pari"), q1: picked("a"), q4: typed("D. Bush"), q5: number("8848.86") };
    expect(unmarked(quiz, answers, {}, EN)).toEqual(["q6", "q4"]);
    expect(unmarked(quiz, answers, { q4: false }, EN)).toEqual(["q6"]);
    expect(unmarked(quiz, answers, { q4: false, q6: true }, EN)).toEqual([]);
    expect(unmarked(quiz, {}, {}, EN)).toEqual([]);
  });

  it("is empty for a round with a question not answered on the slide, as its points are entered by hand (code review 2026-12-08)", () => {
    const mixed = round("standard", [bush, question("l", { type: "list", items: ["Ohio"] })]);
    expect(unmarked(mixed, { q4: typed("D. Bush") }, {}, EN)).toEqual([]);
    expect(soloRoundPoints(mixed, { q4: typed("D. Bush") }, {}, EN)).toBeUndefined();
  });

  it("reads only the records' own keys: a question id such as \"constructor\" is not marked by Object's", () => {
    const odd = question("constructor", { type: "open", text: "x" });
    expect(unmarked(round("standard", [odd]), { constructor: typed("y") }, {}, EN)).toEqual(["constructor"]);
  });
});

describe("soloRoundPoints (S5)", () => {
  it("adds the points of the right answers: the question's own, else the round's", () => {
    const quiz = round("standard", [one, question("q7", { type: "trueFalse", correct: true }, 3), bush, height], 2);
    const answers = { q1: picked("b"), q7: { type: "trueFalse", value: true } as const, q4: typed("D. Bush"), q5: number("8848.86") };
    expect(soloRoundPoints(quiz, answers, {}, EN)).toBe(2 + 3 + 2);
    expect(soloRoundPoints(quiz, answers, { q4: true, q5: false }, EN)).toBe(2 + 3 + 2);
    expect(soloRoundPoints(quiz, {}, {}, EN)).toBe(0);
  });

  it("the Safe: one point per right digit, plus its bonus only with all five", () => {
    const safe = round("safe", [digit("d1", 1), digit("d2", 2), digit("d3", 3), digit("d4", 4), digit("d5", 5)], 1, { bonus: 10 });
    const five = Object.fromEntries([1, 2, 3, 4, 5].map((value) => [`d${String(value)}`, { type: "digit", digit: value } as const]));
    expect(soloRoundPoints(safe, five, {}, EN)).toBe(5 + 10);
    expect(soloRoundPoints(safe, { ...five, d3: { type: "digit", digit: 9 } }, {}, EN)).toBe(4);
    expect(soloRoundPoints(safe, {}, {}, EN)).toBe(0);
  });

  it("is undefined for a round with a question not answered on the slide (a list outside a pyramid, laugh, task)", () => {
    // SOLO-SPEC §8 replaced S9 for the Golden pyramid: its lists are answered on the slide (solo-round.test.ts).
    expect(soloRoundPoints(round("standard", [question("p", { type: "list", items: ["Ohio"] })]), {}, {}, EN)).toBeUndefined();
    expect(soloRoundPoints(round("laugh", [question("l", { type: "none" })]), {}, {}, EN)).toBeUndefined();
    expect(soloRoundPoints(round("standard", [one, question("l", { type: "none" })]), { q1: picked("b") }, {}, EN)).toBeUndefined();
  });
});
