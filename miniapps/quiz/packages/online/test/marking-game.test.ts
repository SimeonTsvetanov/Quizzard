// The marking view's model in the game (ON-07b; SPEC O6, B6; screens H4a, H5a–H5c): read from the online game on the
// reveal of a question the phones answered — its rows grouped, "left" counting a proposal too, the round's steps, Undo's
// label, the points once everything is marked (a question all tapped keeps its rows), and the bar's face from it.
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
  it("groups the answers of the reveal on show: the perfect match proposed, both rows waiting, the round's steps", () => {
    const game = atReveal(table, NAMES, R1, "q1");
    const model = gameMarking(game, RULES, "Round 1/3 · History");
    expect(model).toMatchObject({ questionId: "q1", kicker: "Round 1/3 · History", no: 1, of: 3, right: "Paris", isList: false, left: 2, undo: null, points: null });
    expect(model?.rows.map((row) => [row.text, row.teams.map((team) => team.name), row.state])).toEqual([["Paris", ["Owls", "Cats"], "proposed-right"], ["Lyon", ["Dogs"], "open"]]);
    // q2 was tapped, so nothing of it is left; q3 still waits.
    expect(model?.steps).toEqual([{ n: 1, state: "current" }, { n: 2, state: "done" }, { n: 3, state: "todo" }]);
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

  it("a Golden pyramid's question: a row per different answer, each team in it once", () => {
    const game = atReveal(table, NAMES, { p2: { 1: list("Danube", "x"), 2: list("y", "danube"), 3: list("Rhine", "Danube") } }, "p2");
    const model = gameMarking(game, RULES, "");
    expect(model?.isList).toBe(true);
    expect(model?.rows.map((row) => [row.text, row.teams.map((team) => team.name), row.state])).toEqual([
      ["Danube", ["Owls", "Cats", "Dogs"], "proposed-right"], ["x", ["Owls"], "open"], ["y", ["Cats"], "open"], ["Rhine", ["Dogs"], "proposed-right"],
    ]);
    expect(model?.left).toBe(4);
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
