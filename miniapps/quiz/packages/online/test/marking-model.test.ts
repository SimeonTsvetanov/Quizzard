// The host's marking view as data (online SPEC O6, B6; screens H4a, H5a–H5c): rows grouped by the one folding rule, each
// row's state exactly as the quiz core's `judge` / `judgeItems` would have it for every team in it, tapped answers the
// machine's, the count still to tap, Undo, a Golden pyramid's rows per answer, the points once nothing waits, and the
// bar's "Next" off until then.
import { type Answer, type Given, type Question, folded, judge, judgeItems } from "@simeonts/quizzard-quiz-core/play";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { HOST_WORDS } from "../src/host/index.ts";
import { type MarkingInput, type MarkingModel, markingFace, markingModel } from "../src/host/views/marking-model.ts";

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

  it("shows each different answer once with its teams, case and spaces folded, and the teams with none last", () => {
    const model = markingModel(input(BUSH, answers));
    expect(texts(model)).toEqual(["George Bush", "Bush", "Clinton", ""]);
    expect(ids(model, 0)).toEqual(["owls", "cats"]);
    expect(model.rows.at(-1)).toMatchObject({ key: "none", state: "wrong", isFixed: true });
    expect(ids(model, 3)).toEqual(["ants"]);
  });

  it("proposes a perfect match as right, leaves the others open and counts both as still to tap", () => {
    const model = markingModel(input(BUSH, answers));
    expect(model.rows.map((row) => row.state)).toEqual(["proposed-right", "open", "open", "wrong"]);
    expect(model.left).toBe(3);
    expect(model.right).toBe("George Bush");
    expect(model.points).toBeNull();
  });

  it("takes the host's marks over the proposal, the same for every team of a row", () => {
    const model = markingModel(input(BUSH, answers, { marks: { owls: false, cats: false, dogs: true } }));
    expect(model.rows.map((row) => row.state)).toEqual(["wrong", "right", "open", "wrong"]);
    expect(model.left).toBe(1);
  });

  it("reads a row whose teams were marked apart as open", () => {
    expect(markingModel(input(BUSH, answers, { marks: { owls: true } })).rows[0]?.state).toBe("open");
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
    expect(model.rows[0]).toMatchObject({ key: "none" });
  });
});

describe("the marking of a tapped answer", () => {
  const cases: readonly [string, Answer, Readonly<Record<string, Given | null>>, readonly string[], readonly string[]][] = [
    ["choice", { type: "choice", options: [{ id: "a", text: "Mars" }, { id: "b", text: "Venus" }], correct: ["a"] }, { owls: { type: "choice", picked: ["a"] }, cats: { type: "choice", picked: ["b"] }, dogs: { type: "choice", picked: ["a"] } }, ["Mars", "Venus", ""], ["right", "wrong", "wrong"]],
    ["true or false", { type: "trueFalse", correct: false }, { owls: { type: "trueFalse", value: true }, cats: { type: "trueFalse", value: false } }, ["True", "False", ""], ["wrong", "right", "wrong"]],
    ["a digit", { type: "digit", digit: 7 }, { owls: { type: "digit", digit: 7 }, cats: { type: "digit", digit: 3 } }, ["7", "3", ""], ["right", "wrong", "wrong"]],
  ];

  it.each(cases)("%s: every row is the machine's mark, nothing waits", (_name, answer, answers, shown, states) => {
    const model = markingModel(input(question(answer), answers));
    expect(texts(model)).toEqual(shown);
    expect(model.rows.map((row) => row.state)).toEqual(states);
    expect(model.rows.every((row) => row.isFixed)).toBe(true);
    expect(model.left).toBe(0);
  });

  it("a number is read like the core reads it: an equal number in another spelling is proposed, not fixed", () => {
    const model = markingModel(input(question({ type: "number", value: 1000 }), { owls: { type: "number", text: "1000" }, cats: { type: "number", text: "1,000" }, dogs: { type: "number", text: "999" } }));
    expect(model.rows.map((row) => [row.text, row.state, row.isFixed])).toEqual([["1000", "proposed-right", false], ["1,000", "proposed-right", false], ["999", "open", false], ["", "wrong", true]]);
  });

  it("a question no phone answers puts every team in the row of no answer", () => {
    const model = markingModel(input(question({ type: "none" }), { owls: open("x") }));
    expect(model.rows).toHaveLength(1);
    expect(ids(model, 0)).toEqual(TEAMS.map((team) => team.id));
  });
});

describe("the marking of a Golden pyramid's question", () => {
  const list = (...items: string[]): Given => ({ type: "list", items });
  const answers = { owls: list("Bulgaria", "Serbia", "Wallachia"), cats: list("bulgaria ", "", "Czechia"), dogs: list("Serbia", "Serbia", "Bulgaria"), bees: null, ants: list("", "", "") };

  it("has a row per different answer of the list, each team in its own place, and proposes the accepted ones", () => {
    const model = markingModel(input(DANUBE, answers, { asks: 3 }));
    expect(model.isList).toBe(true);
    expect(texts(model)).toEqual(["Bulgaria", "Serbia", "Wallachia", "Czechia", ""]);
    expect(model.rows[0]?.group).toEqual({ kind: "item", text: "Bulgaria", members: [{ team: "owls", slot: 0 }, { team: "cats", slot: 0 }, { team: "dogs", slot: 2 }] });
    expect(model.rows.map((row) => row.state)).toEqual(["proposed-right", "proposed-right", "open", "open", "wrong"]);
    expect(ids(model, 4)).toEqual(["bees", "ants"]);
    expect(model.right).toBe("Germany, Austria, Hungary, Serbia, Bulgaria");
  });

  it("reads each team's mark in its own place, and counts each team's right answers", () => {
    const itemMarks = { owls: [true, true, false], cats: [true, null, false], dogs: [true, null, true] };
    const model = markingModel(input(DANUBE, answers, { asks: 3, itemMarks, points: { owls: 2, cats: 1, dogs: 2, bees: 0, ants: 0 } }));
    expect(model.rows.map((row) => row.state)).toEqual(["right", "right", "wrong", "wrong", "wrong"]);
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

  it("puts every team in one row, rows of one folded answer each, and a state judge would give each team", () => {
    fc.assert(fc.property(anyAnswers, anyMarks, (answers, marks) => {
      const model = markingModel(input(BUSH, answers, { marks }));
      const seen = model.rows.flatMap((row) => row.teams.map((team) => team.id));
      expect([...seen].sort()).toEqual(TEAMS.map((team) => team.id).sort());
      for (const row of model.rows.filter((each) => each.group.kind === "given")) {
        const own = row.teams.map((team) => marks[team.id]);
        for (const team of row.teams) {
          const given = answers[team.id] ?? undefined;
          expect(folded(given?.type === "open" ? given.text : "")).toBe(folded(row.text));
          const judgement = judge(BUSH, given, { lang: "en" });
          if (judgement.fixed) expect(row.state).toBe(judgement.mark);
          else if (own.every((mark) => mark === undefined)) expect(row.state).toBe(judgement.proposed === "right" ? "proposed-right" : "open");
        }
      }
      expect(model.left).toBe(model.rows.filter((row) => row.state === "open" || row.state === "proposed-right").length);
    }));
  });

  it("proposes a list's answer exactly where judgeItems does, for every member", () => {
    const anyItem = fc.constantFrom("Bulgaria", "bulgaria", "Serbia", "Czechia", "");
    const anyLists = fc.dictionary(fc.constantFrom(...TEAMS.map((team) => team.id)), fc.array(anyItem, { minLength: 3, maxLength: 3 }).map((items): Given => ({ type: "list", items })));
    fc.assert(fc.property(anyLists, (answers) => {
      const model = markingModel(input(DANUBE, answers, { asks: 3 }));
      for (const row of model.rows) {
        if (row.group.kind !== "item") continue;
        for (const member of row.group.members) {
          const judgement = judgeItems(DANUBE, answers[member.team], 3)[member.slot];
          expect(judgement?.fixed).toBe(false);
          expect(row.state).toBe(judgement?.fixed === false && judgement.proposed === "right" ? "proposed-right" : "open");
        }
      }
    }));
  });
});
