// The host's marking view as data (online SPEC O6, B6; screens H4a, H5a–H5c): a row for every team's answer, in the
// teams' order (Moni 2026-12-17: the same answer of two teams is never folded into one row), each row's state exactly as
// the quiz core's `judge` / `judgeItems` would have it for its team — a perfect match right from the start, yet the
// host's to change — tapped answers the machine's, the count still to tap, Undo, a Golden pyramid's rows per team per
// answer, the points once nothing waits, and the bar's "Next" off until then.
import { type Answer, type Given, type Question, folded, judge, judgeItems } from "@simeonts/quizzard-quiz-core/play";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { HOST_WORDS } from "../src/host/index.ts";
import { type MarkingInput, type MarkingModel, isWaiting, markingFace, markingModel } from "../src/host/views/marking-model.ts";

const LABELS = { trueText: "True", falseText: "False" };
const TEAMS = ["owls", "cats", "dogs", "bees", "ants"].map((id, index) => ({ id, name: id.toUpperCase(), hero: "wizard", colour: index }));

const question = (answer: Answer, id = "q1"): Question => ({ id, kind: "text", prompt: `${id}?`, answer });
const BUSH = question({ type: "open", text: "George Bush" });
const DANUBE = question({ type: "list", items: ["Germany", "Austria", "Hungary", "Serbia", "Bulgaria"] }, "q4");

/** A marking of `q` with these answers (by team id, in TEAMS' order), nothing marked yet. */
function input(q: Question, answers: Readonly<Record<string, Given | null>>, more: Partial<MarkingInput> = {}): MarkingInput {
  return { question: q, no: 1, of: 3, asks: 1, lang: "en", labels: LABELS, kicker: "Round 1/2", teams: TEAMS, answers, marks: {}, itemMarks: {}, done: [false, true, false], ...more };
}

const open = (text: string): Given => ({ type: "open", text });
const texts = (model: MarkingModel): string[] => model.rows.map((row) => row.text);
const ids = (model: MarkingModel, index: number): string[] => model.rows[index]?.teams.map((team) => team.id) ?? [];

describe("the marking of a written answer", () => {
  const answers = { owls: open("George Bush"), cats: open("  george   BUSH "), dogs: open("Bush"), bees: open("Clinton"), ants: null };

  it("shows every team's answer in its own row as it was typed, in the teams' order, a team with none too", () => {
    const model = markingModel(input(BUSH, answers));
    expect(texts(model)).toEqual(["George Bush", "george   BUSH", "Bush", "Clinton", ""]);
    expect(model.rows.map((row) => row.teams.map((team) => team.id))).toEqual([["owls"], ["cats"], ["dogs"], ["bees"], ["ants"]]);
    expect(model.rows.map((row) => row.key)).toEqual(["given:owls", "given:cats", "given:dogs", "given:bees", "none:ants"]);
    expect(model.rows.at(-1)).toMatchObject({ key: "none:ants", state: "wrong", isFixed: true, isMatch: false });
  });

  it("never folds two teams with the same typed answer into one row", () => {
    const model = markingModel(input(BUSH, { owls: open("Bush"), cats: open("Bush"), dogs: open("Bush") }, { teams: TEAMS.slice(0, 3) }));
    expect(texts(model)).toEqual(["Bush", "Bush", "Bush"]);
    expect(model.rows.map((row) => row.key)).toEqual(["given:owls", "given:cats", "given:dogs"]);
    expect(model.rows.map((row) => row.group)).toEqual(["owls", "cats", "dogs"].map((id) => ({ kind: "given", given: open("Bush"), teams: [id] })));
    expect(model.left).toBe(3);
  });

  it("ticks a perfect match right from the start, leaves the others open and counts only those as still to tap", () => {
    const model = markingModel(input(BUSH, answers));
    expect(model.rows.map((row) => row.state)).toEqual(["right", "right", "open", "open", "wrong"]);
    expect(model.rows.map((row) => row.isMatch)).toEqual([true, true, false, false, false]);
    expect(model.rows.map(isWaiting)).toEqual([false, false, true, true, false]);
    expect(model.rows.slice(0, 4).every((row) => !row.isFixed)).toBe(true);
    expect(model.left).toBe(2);
    expect(model.right).toBe("George Bush");
    expect(model.points).toBeNull();
  });

  it("a question whose every answer is a perfect match waits for nothing: its points are shown at once", () => {
    const model = markingModel(input(BUSH, { owls: open("George Bush"), cats: open("george bush") }, { teams: TEAMS.slice(0, 2), points: { owls: 1, cats: 1 } }));
    expect(model.left).toBe(0);
    expect(model.steps[0]).toEqual({ n: 1, state: "done" });
    expect(model.points?.map((team) => [team.team.id, team.right, team.gain])).toEqual([["owls", 1, 1], ["cats", 1, 1]]);
    expect(markingFace(model, HOST_WORDS.en).off).toBe(false);
  });

  it("takes the host's marks over the match, each team's on its own row", () => {
    const model = markingModel(input(BUSH, answers, { marks: { owls: false, cats: false, dogs: true } }));
    expect(model.rows.map((row) => row.state)).toEqual(["wrong", "wrong", "right", "open", "wrong"]);
    expect(model.rows.every((row) => !row.isMatch)).toBe(true);
    expect(model.left).toBe(1);
  });

  it("lets the host mark a matched row wrong, and leaves the other team's same answer as it was", () => {
    const model = markingModel(input(BUSH, answers, { marks: { owls: false } }));
    expect(model.rows.slice(0, 2).map((row) => [row.state, row.isMatch, row.isFixed])).toEqual([["wrong", false, false], ["right", true, false]]);
    expect(model.left).toBe(2);
    // His ✓ on a match is his own mark: still right, no longer the app's.
    expect(markingModel(input(BUSH, answers, { marks: { owls: true } })).rows[0]).toMatchObject({ state: "right", isMatch: false, isFixed: false });
  });

  it("offers Undo only for a last mark", () => {
    expect(markingModel(input(BUSH, answers)).undo).toBeNull();
    expect(markingModel(input(BUSH, answers, { last: { text: "Bush", right: true } })).undo).toEqual({ text: "Bush", right: true });
  });

  it("gives each team's points once nothing waits, and the steps of the round", () => {
    const marks = { owls: true, cats: true, dogs: true, bees: false };
    const points = { owls: 2, cats: 2, dogs: 2, bees: 0, ants: 0 };
    const waiting = markingModel(input(BUSH, answers, { marks: { owls: true }, points }));
    expect(waiting.points).toBeNull();
    expect(waiting.steps.map((step) => step.state)).toEqual(["current", "done", "todo"]);
    const model = markingModel(input(BUSH, answers, { marks, points }));
    expect(model.left).toBe(0);
    expect(model.steps.map((step) => step.state)).toEqual(["done", "done", "todo"]);
    expect(model.points?.map((team) => [team.team.id, team.right, team.of, team.isNone, team.gain])).toEqual([
      ["owls", 1, 1, false, 2], ["cats", 1, 1, false, 2], ["dogs", 1, 1, false, 2], ["bees", 0, 1, false, 0], ["ants", 0, 1, true, 0],
    ]);
  });

  it("waits for the game's points before it shows any", () => {
    expect(markingModel(input(BUSH, { owls: open("George Bush") }, { marks: { owls: true } })).points).toBeNull();
  });

  it("keeps a team id such as 'constructor' to its own answer", () => {
    const teams = [{ id: "constructor", name: "C", hero: "rat", colour: 0 }];
    const model = markingModel(input(BUSH, {}, { teams }));
    expect(model.rows).toHaveLength(1);
    expect(model.rows[0]).toMatchObject({ key: "none:constructor", state: "wrong", isFixed: true });
  });
});

describe("the marking of a tapped answer", () => {
  const cases: readonly [string, Answer, Readonly<Record<string, Given | null>>, readonly string[], readonly string[]][] = [
    ["choice", { type: "choice", options: [{ id: "a", text: "Mars" }, { id: "b", text: "Venus" }], correct: ["a"] }, { owls: { type: "choice", picked: ["a"] }, cats: { type: "choice", picked: ["b"] }, dogs: { type: "choice", picked: ["a"] } }, ["Mars", "Venus", "Mars", "", ""], ["right", "wrong", "right", "wrong", "wrong"]],
    ["true or false", { type: "trueFalse", correct: false }, { owls: { type: "trueFalse", value: true }, cats: { type: "trueFalse", value: false } }, ["True", "False", "", "", ""], ["wrong", "right", "wrong", "wrong", "wrong"]],
    ["a digit", { type: "digit", digit: 7 }, { owls: { type: "digit", digit: 7 }, cats: { type: "digit", digit: 3 } }, ["7", "3", "", "", ""], ["right", "wrong", "wrong", "wrong", "wrong"]],
  ];

  it.each(cases)("%s: a row per team, every row the machine's mark, nothing waits", (_name, answer, answers, shown, states) => {
    const model = markingModel(input(question(answer), answers));
    expect(texts(model)).toEqual(shown);
    expect(model.rows.map((row) => row.state)).toEqual(states);
    expect(model.rows.every((row) => row.isFixed && !row.isMatch)).toBe(true);
    expect(model.rows.map((row) => row.teams.map((team) => team.id))).toEqual(TEAMS.map((team) => [team.id]));
    expect(model.left).toBe(0);
  });

  it("a number is read like the core reads it: an equal number in another spelling is a match, ticked and not fixed", () => {
    const model = markingModel(input(question({ type: "number", value: 1000 }), { owls: { type: "number", text: "1000" }, cats: { type: "number", text: "1,000" }, dogs: { type: "number", text: "999" } }));
    expect(model.rows.map((row) => [row.text, row.state, row.isFixed, row.isMatch])).toEqual([
      ["1000", "right", false, true], ["1,000", "right", false, true], ["999", "open", false, false], ["", "wrong", true, false], ["", "wrong", true, false],
    ]);
    expect(model.left).toBe(1);
  });

  it("a question no phone answers gives every team its own row of no answer", () => {
    const model = markingModel(input(question({ type: "none" }), { owls: open("x") }));
    expect(model.rows.map((row) => row.key)).toEqual(TEAMS.map((team) => `none:${team.id}`));
    expect(model.rows.map((row) => row.group)).toEqual(TEAMS.map((team) => ({ kind: "none", teams: [team.id] })));
    expect(model.rows.every((row) => row.state === "wrong" && row.isFixed)).toBe(true);
    expect(model.left).toBe(0);
  });
});

describe("the marking of a Golden pyramid's question", () => {
  const list = (...items: string[]): Given => ({ type: "list", items });
  const answers = { owls: list("Bulgaria", "Serbia", "Wallachia"), cats: list("bulgaria ", "", "Czechia"), dogs: list("Serbia", "Serbia", "Bulgaria"), bees: null, ants: list("", "", "") };

  it("has a row per team per written answer, in the order written, ticks the accepted ones, and a row per team with none", () => {
    const model = markingModel(input(DANUBE, answers, { asks: 3 }));
    expect(model.isList).toBe(true);
    // A place left empty and a text the team wrote again (the dogs' second "Serbia") have no row.
    expect(texts(model)).toEqual(["Bulgaria", "Serbia", "Wallachia", "bulgaria", "Czechia", "Serbia", "Bulgaria", "", ""]);
    expect(model.rows.map((row) => row.key)).toEqual(["item:owls:0", "item:owls:1", "item:owls:2", "item:cats:0", "item:cats:2", "item:dogs:0", "item:dogs:2", "none:bees", "none:ants"]);
    expect(model.rows[0]?.group).toEqual({ kind: "item", text: "Bulgaria", members: [{ team: "owls", slot: 0 }] });
    expect(model.rows[6]?.group).toEqual({ kind: "item", text: "Bulgaria", members: [{ team: "dogs", slot: 2 }] });
    expect(model.rows.map((row) => row.state)).toEqual(["right", "right", "open", "right", "open", "right", "right", "wrong", "wrong"]);
    expect(model.rows.map((row) => row.isMatch)).toEqual([true, true, false, true, false, true, true, false, false]);
    expect(model.left).toBe(2);
    expect([ids(model, 7), ids(model, 8)]).toEqual([["bees"], ["ants"]]);
    expect(model.right).toBe("Germany, Austria, Hungary, Serbia, Bulgaria");
  });

  it("reads each team's mark in its own place, and counts each team's right answers", () => {
    const itemMarks = { owls: [true, true, false], cats: [true, null, false], dogs: [true, null, true] };
    const model = markingModel(input(DANUBE, answers, { asks: 3, itemMarks, points: { owls: 2, cats: 1, dogs: 2, bees: 0, ants: 0 } }));
    expect(model.rows.map((row) => row.state)).toEqual(["right", "right", "wrong", "right", "wrong", "right", "right", "wrong", "wrong"]);
    expect(model.rows.every((row) => !row.isMatch)).toBe(true);
    expect(model.points?.map((team) => [team.team.id, team.right, team.of])).toEqual([["owls", 2, 3], ["cats", 1, 3], ["dogs", 2, 3], ["bees", 0, 3], ["ants", 0, 3]]);
  });
});

describe("the bar's main button while marking", () => {
  it("is Next, off while a row waits", () => {
    expect(markingFace({ left: 2 }, HOST_WORDS.bg)).toEqual({ icon: "right", text: "Напред", off: true });
    expect(markingFace({ left: 0 }, HOST_WORDS.en)).toEqual({ icon: "right", text: "Next", off: false });
  });
});

describe("the rows against the core's judgement (property)", () => {
  const anyText = fc.constantFrom("George Bush", "george  bush", " GEORGE BUSH", "Bush", "Clinton", "", "  ");
  const anyAnswers = fc.dictionary(fc.constantFrom(...TEAMS.map((team) => team.id)), fc.option(anyText.map(open), { nil: null }));
  const anyMarks = fc.dictionary(fc.constantFrom(...TEAMS.map((team) => team.id)), fc.boolean());

  it("gives every team one row of its own, in the teams' order, with its own answer and the state judge would give it", () => {
    fc.assert(fc.property(anyAnswers, anyMarks, (answers, marks) => {
      const model = markingModel(input(BUSH, answers, { marks }));
      expect(model.rows.map((row) => row.teams.map((team) => team.id))).toEqual(TEAMS.map((team) => [team.id]));
      expect(new Set(model.rows.map((row) => row.key)).size).toBe(TEAMS.length);
      for (const row of model.rows) {
        const id = row.teams[0]?.id ?? "";
        const given = (Object.hasOwn(answers, id) ? answers[id] : undefined) ?? undefined;
        expect(folded(given?.type === "open" ? given.text : "")).toBe(folded(row.text));
        expect(row.key).toBe(`${row.group.kind}:${id}`);
        const judgement = judge(BUSH, given, { lang: "en" });
        const own = Object.hasOwn(marks, id) ? marks[id] : undefined;
        if (judgement.fixed) expect([row.state, row.isFixed, row.isMatch]).toEqual([judgement.mark, true, false]);
        else if (own !== undefined) expect([row.state, row.isFixed, row.isMatch]).toEqual([own ? "right" : "wrong", false, false]);
        else expect([row.state, row.isFixed, row.isMatch]).toEqual(judgement.proposed === "right" ? ["right", false, true] : ["open", false, false]);
      }
      expect(model.left).toBe(model.rows.filter((row) => row.state === "open").length);
    }));
  });

  it("ticks a list's answer exactly where judgeItems proposes it, one member a row", () => {
    const anyItem = fc.constantFrom("Bulgaria", "bulgaria", "Serbia", "Czechia", "");
    const anyLists = fc.dictionary(fc.constantFrom(...TEAMS.map((team) => team.id)), fc.array(anyItem, { minLength: 3, maxLength: 3 }).map((items): Given => ({ type: "list", items })));
    fc.assert(fc.property(anyLists, (answers) => {
      const model = markingModel(input(DANUBE, answers, { asks: 3 }));
      for (const row of model.rows) {
        if (row.group.kind !== "item") continue;
        expect(row.group.members).toHaveLength(1);
        for (const member of row.group.members) {
          const judgement = judgeItems(DANUBE, answers[member.team], 3)[member.slot];
          expect(judgement?.fixed).toBe(false);
          const isMatch = judgement?.fixed === false && judgement.proposed === "right";
          expect([row.state, row.isMatch]).toEqual([isMatch ? "right" : "open", isMatch]);
        }
      }
      expect(model.left).toBe(model.rows.filter((row) => row.state === "open").length);
    }));
  });
});
