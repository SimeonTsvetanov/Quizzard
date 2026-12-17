// The marking view's model in the game (ON-07b; SPEC O6, B6; screens H4a, H5a–H5c): read from the online game on the
// reveal of a question the phones answered — a row per team's answer, a perfect match ticked right and not counted in
// "left", the round's steps, Undo's label, the points once the host marked all there was (a question with no mark of his
// keeps its rows: all tapped, or every written answer a perfect match), and the bar's face from it.
import { describe, expect, it } from "vitest";
import { gameMarking, hostWords, markingKey, onlineFace } from "../src/host/index.ts";
import { type Answers, MARK_FILE, atReveal, list, open, teamIds } from "./marking-quiz.ts";
import { LABELS } from "./two-questions.ts";
import { tableOf } from "./walk.ts";

const table = tableOf(MARK_FILE);
const RULES = { quiz: table.quiz, labels: LABELS };
const WORDS = hostWords("en");
const NAMES = ["Owls", "Cats", "Dogs"];
const R1: Answers = {
  q1: { 1: open("Paris"), 2: open(" paris "), 3: open("Lyon") },
  q2: { 1: { type: "choice", picked: ["a"] }, 2: { type: "choice", picked: ["b"] }, 3: { type: "choice", picked: ["a"] } },
  q3: { 1: { type: "number", text: "42" } },
};

describe("gameMarking", () => {
  it("gives each team's answer of the reveal on show its own row: the perfect matches ticked, only the other waiting, the round's steps", () => {
    const game = atReveal(table, NAMES, R1, "q1");
    const model = gameMarking(game, RULES, "Round 1/3 · History");
    expect(model).toMatchObject({ questionId: "q1", kicker: "Round 1/3 · History", no: 1, of: 3, right: "Paris", isList: false, left: 1, undo: null, points: null });
    // Owls and Cats wrote the same answer: two rows, one under the other, never one row of two teams.
    expect(model?.rows.map((row) => [row.text, row.teams.map((team) => team.name), row.state, row.isMatch])).toEqual([
      ["Paris", ["Owls"], "right", true], ["paris", ["Cats"], "right", true], ["Lyon", ["Dogs"], "open", false],
    ]);
    // q2 was tapped and q3's one answer is a perfect match: nothing of them is left.
    expect(model?.steps).toEqual([{ n: 1, state: "current" }, { n: 2, state: "done" }, { n: 3, state: "done" }]);
    // A written answer of q3 that is no match keeps its step open.
    const more = gameMarking(atReveal(table, NAMES, { ...R1, q3: { 1: { type: "number", text: "42" }, 2: { type: "number", text: "41" } } }, "q1"), RULES, "");
    expect(model?.rows).toEqual(more?.rows);
    expect(more?.steps).toEqual([{ n: 1, state: "current" }, { n: 2, state: "done" }, { n: 3, state: "todo" }]);
  });

  it("keeps the rows of a question whose written answers are all perfect matches, until the host marks one", () => {
    const game = atReveal(table, NAMES, { q1: { 1: open("Paris"), 2: open("PARIS") } }, "q1");
    const [owls] = teamIds(game);
    const model = gameMarking(game, RULES, "");
    // Nothing waits, yet no mark is the host's: the rows stay so he can still press ✗; the points are not shown.
    expect(model).toMatchObject({ left: 0, undo: null, points: null });
    expect(model?.rows.map((row) => [row.text, row.teams.map((team) => team.name), row.state, row.isMatch, row.isFixed])).toEqual([
      ["Paris", ["Owls"], "right", true, false], ["PARIS", ["Cats"], "right", true, false], ["", ["Dogs"], "wrong", false, true],
    ]);
    expect(onlineFace(game, WORDS, RULES)).toEqual({ icon: "right", text: "Next", off: false });
    const wrong = table.apply(game, { type: "mark", q: "q1", teams: [owls ?? ""], right: false, text: "Paris" });
    const marked = gameMarking(wrong, RULES, "");
    expect(marked).toMatchObject({ left: 0, undo: { text: "Paris", right: false } });
    expect(marked?.rows.map((row) => [row.state, row.isMatch])).toEqual([["wrong", false], ["right", true], ["wrong", false]]);
    expect(marked?.points?.map((each) => [each.team.name, each.right, each.gain])).toEqual([["Owls", 0, 0], ["Cats", 1, 1], ["Dogs", 0, 0]]);
    // Undo: the match is the app's again, and the rows are back.
    expect(gameMarking(table.apply(wrong, { type: "undoMark" }), RULES, "")).toEqual(model);
  });

  it("names the last mark for Undo, and shows each team's points once nothing waits", () => {
    const game = atReveal(table, NAMES, R1, "q1");
    const [owls, cats, dogs] = teamIds(game);
    const one = table.apply(game, { type: "mark", q: "q1", teams: [owls ?? "", cats ?? ""], right: true, text: "Paris" });
    expect(gameMarking(one, RULES, "")).toMatchObject({ left: 1, undo: { text: "Paris", right: true }, points: null });
    const all = table.apply(one, { type: "mark", q: "q1", teams: [dogs ?? ""], right: false, text: "Lyon" });
    const model = gameMarking(all, RULES, "");
    expect(model?.undo).toEqual({ text: "Lyon", right: false });
    expect(model?.points?.map((each) => [each.team.name, each.right, each.gain])).toEqual([["Owls", 1, 1], ["Cats", 1, 1], ["Dogs", 0, 0]]);
    expect(gameMarking(table.apply(all, { type: "undoMark" }), RULES, "")).toMatchObject({ left: 1, undo: null, points: null });
  });

  it("keeps the rows of a question whose answers were all tapped (nothing was marked); a Safe's digits too", () => {
    const tapped = gameMarking(atReveal(table, NAMES, R1, "q2"), RULES, "");
    expect(tapped).toMatchObject({ left: 0, points: null });
    expect(tapped?.rows.every((row) => row.isFixed)).toBe(true);
    const safe = gameMarking(atReveal(table, NAMES, { s1: { 1: { type: "digit", digit: 7 }, 2: { type: "digit", digit: 1 } } }, "s1"), RULES, "");
    expect(safe?.rows.map((row) => [row.text, row.state])).toEqual([["7", "right"], ["1", "wrong"], ["", "wrong"]]);
    expect(safe?.left).toBe(0);
  });

  it("a Golden pyramid's question: a row per team per written answer, in the order written", () => {
    const game = atReveal(table, NAMES, { p2: { 1: list("Danube", "x"), 2: list("y", "danube"), 3: list("Rhine", "Danube") } }, "p2");
    const model = gameMarking(game, RULES, "");
    expect(model?.isList).toBe(true);
    expect(model?.rows.map((row) => [row.text, row.teams.map((team) => team.name), row.state])).toEqual([
      ["Danube", ["Owls"], "right"], ["x", ["Owls"], "open"], ["y", ["Cats"], "open"], ["danube", ["Cats"], "right"], ["Rhine", ["Dogs"], "right"], ["Danube", ["Dogs"], "right"],
    ]);
    expect(model?.rows.map((row) => row.isMatch)).toEqual([true, false, false, true, true, true]);
    expect(model?.left).toBe(2);
  });

  it("is none outside a reveal the phones answered, and leaves out a team whose round's points were typed", () => {
    const game = atReveal(table, NAMES, R1, "q1");
    expect(gameMarking(table.move(game, { type: "back" }), RULES, "")).toBeNull();
    expect(markingKey(game)).toBe("online-mark:q1");
    const [owls, cats, dogs] = teamIds(game);
    const typed = table.move(game, { type: "setScore", roundId: "r1", teamId: dogs ?? "", value: 3 });
    expect(gameMarking(typed, RULES, "")?.teams.map((team) => team.id)).toEqual([owls, cats]);
    let all = typed;
    for (const teamId of [owls, cats]) all = table.move(all, { type: "setScore", roundId: "r1", teamId: teamId ?? "", value: 1 });
    expect([gameMarking(all, RULES, ""), markingKey(all)]).toEqual([null, null]);
  });
});

describe("the bar's face on a reveal", () => {
  it("is Next, off while a row waits for a tap; the player's own without the marking's rules", () => {
    const game = atReveal(table, NAMES, R1, "q1");
    expect(onlineFace(game, WORDS, RULES)).toEqual({ icon: "right", text: "Next", off: true });
    expect(onlineFace(game, WORDS)).toBeNull();
    const [owls, cats, dogs] = teamIds(game);
    const all = table.apply(table.apply(game, { type: "mark", q: "q1", teams: [owls ?? "", cats ?? ""], right: true }), { type: "mark", q: "q1", teams: [dogs ?? ""], right: true });
    expect(onlineFace(all, WORDS, RULES)).toEqual({ icon: "right", text: "Next", off: false });
  });
});
