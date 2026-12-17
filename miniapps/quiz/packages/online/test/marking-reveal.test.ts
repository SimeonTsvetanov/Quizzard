// Marking in the game (ON-07b; SPEC O6, B3; ARCHITECTURE §6 steps 7–9): the host marks on the reveal of a question the
// phones answered, through solo's own `soloMark` on each team's game alone; a tap marks a whole row in one step (a
// pyramid's row each team in its own place) and one Undo takes it back with its label; "next" waits on the reveal until
// every written answer that is no perfect match is marked — a perfect match is right from the start (Moni 2026-12-17) and
// waits for no tap — and never for tapped answers; the points reach the board at the round's score screen, as alone.
import { isSolo } from "@simeonts/quizzard-quiz-player/kit";
import { describe, expect, it } from "vitest";
import { isRevealHeld, markOfGroup, onlineOf, questionPoints, revealedQuestion, sheetOf, unmarkedOn } from "../src/host/index.ts";
import { type Answers, MARK_FILE, atReveal, jumpTo, list, open, teamIds } from "./marking-quiz.ts";
import { tableOf } from "./walk.ts";

const table = tableOf(MARK_FILE);
const NAMES = ["Owls", "Cats", "Dogs"];

/** Owls and Cats wrote "Paris" (one with other spacing), Dogs "Lyon"; q2: a, b, a; q3: 42, 41, nothing. */
const R1: Answers = {
  q1: { 1: open("Paris"), 2: open(" paris "), 3: open("Lyon") },
  q2: { 1: { type: "choice", picked: ["a"] }, 2: { type: "choice", picked: ["b"] }, 3: { type: "choice", picked: ["a"] } },
  q3: { 1: { type: "number", text: "42" }, 2: { type: "number", text: "41" } },
};

/** A team's sheet. */
function sheet(state: Parameters<typeof onlineOf>[0], teamId: string | undefined): ReturnType<typeof sheetOf> {
  const online = onlineOf(state);
  if (online === undefined || teamId === undefined) throw new Error("not online");
  return sheetOf(online, teamId);
}

describe("a mark on the reveal", () => {
  it("is solo's mark of each team of the row, in one step; the points wait for the round's score screen", () => {
    const game = atReveal(table, NAMES, R1, "q1");
    const [owls, cats, dogs] = teamIds(game);
    expect(revealedQuestion(game, {})).toBe("q1");
    const marked = table.apply(game, { type: "mark", q: "q1", teams: [owls ?? "", cats ?? ""], right: true, text: "Paris" });
    expect([sheet(marked, owls).marks, sheet(marked, cats).marks, sheet(marked, dogs).marks]).toEqual([{ q1: true }, { q1: true }, {}]);
    expect(marked.scores).toEqual(game.scores);
    expect(questionPoints(marked, table.quiz, owls ?? "", "q1")).toBe(1);
    const all = table.apply(marked, { type: "mark", q: "q1", teams: [dogs ?? ""], right: false, text: "Lyon" });
    const scored = jumpTo(table, all, "score", "r1");
    // q1 right for Owls and Cats; q2 (2 points) right for Owls and Dogs; q3 right for Owls by the app.
    expect(scored.scores["r1"]).toEqual({ [owls ?? ""]: 4, [cats ?? ""]: 1, [dogs ?? ""]: 2 });
  });

  it("is refused for another question than the reveal on show, the same mark again, and a tapped answer", () => {
    const game = atReveal(table, NAMES, R1, "q1");
    const [owls] = teamIds(game);
    expect(table.apply(game, { type: "mark", q: "q3", teams: [owls ?? ""], right: true })).toBe(game);
    const marked = table.apply(game, { type: "mark", q: "q1", teams: [owls ?? ""], right: true });
    expect(table.apply(marked, { type: "mark", q: "q1", teams: [owls ?? ""], right: true })).toBe(marked);
    const tapped = atReveal(table, NAMES, R1, "q2");
    expect(table.apply(tapped, { type: "mark", q: "q2", teams: [owls ?? ""], right: false })).toBe(tapped);
  });
});

describe("'next' on the reveal", () => {
  it("waits while a written answer that is no perfect match is unmarked — never for a perfect match — and goes once all are", () => {
    const game = atReveal(table, NAMES, R1, "q1");
    const [owls, cats, dogs] = teamIds(game);
    // Owls' and Cats' "Paris" are the app's right; only Dogs' "Lyon" is the host's to mark.
    expect(unmarkedOn(game, "q1", table)).toEqual([dogs]);
    expect(isRevealHeld(game, table)).toBe(true);
    const refused = table.move(game, { type: "next" });
    expect([refused.index, refused.soloNudge]).toEqual([game.index, 1]);
    // A mark on a perfect match is taken, and frees nothing: "Lyon" still waits.
    const matched = table.apply(game, { type: "mark", q: "q1", teams: [owls ?? ""], right: false });
    expect(sheet(matched, owls).marks).toEqual({ q1: false });
    expect(unmarkedOn(matched, "q1", table)).toEqual([dogs]);
    expect(table.move(matched, { type: "next" }).index).toBe(game.index);
    const some = table.apply(game, { type: "mark", q: "q1", teams: [dogs ?? ""], right: false });
    expect(unmarkedOn(some, "q1", table)).toEqual([]);
    expect(isRevealHeld(some, table)).toBe(false);
    expect(table.move(some, { type: "next" }).index).toBe(game.index + 1);
    const all = table.apply(some, { type: "mark", q: "q1", teams: [owls ?? "", cats ?? ""], right: true });
    expect(table.move(all, { type: "next" }).index).toBe(game.index + 1);
    // Back is never held, as alone.
    expect(table.move(game, { type: "back" }).index).toBe(game.index - 1);
  });

  it("is free on the reveal of tapped answers; a typed number is written — its perfect match is free, another number waits", () => {
    const tapped = atReveal(table, NAMES, R1, "q2");
    expect(unmarkedOn(tapped, "q2", table)).toEqual([]);
    expect(table.move(tapped, { type: "next" }).index).toBe(tapped.index + 1);
    const number = atReveal(table, NAMES, R1, "q3");
    const [owls, cats] = teamIds(number);
    // Owls' 42 is right from the start, Cats' 41 is open, Dogs gave nothing (the app's wrong).
    expect(unmarkedOn(number, "q3", table)).toEqual([cats]);
    expect(table.move(number, { type: "next" }).index).toBe(number.index);
    // With the perfect match alone nothing waits: Next goes, and the points count it without a tap.
    const matched = atReveal(table, NAMES, { ...R1, q3: { 1: { type: "number", text: "42" } } }, "q3");
    expect(unmarkedOn(matched, "q3", table)).toEqual([]);
    expect(isRevealHeld(matched, table)).toBe(false);
    expect(table.move(matched, { type: "next" }).index).toBe(matched.index + 1);
    expect(questionPoints(matched, table.quiz, owls ?? "", "q3")).toBe(1);
  });

  it("is free for a team whose round's points were typed by hand", () => {
    const game = atReveal(table, NAMES, R1, "q1");
    const [owls, cats, dogs] = teamIds(game);
    const marked = table.apply(game, { type: "mark", q: "q1", teams: [owls ?? "", cats ?? ""], right: true });
    const typed = table.move(marked, { type: "setScore", roundId: "r1", teamId: dogs ?? "", value: 5 });
    expect(unmarkedOn(typed, "q1", table)).toEqual([]);
    expect(table.move(typed, { type: "next" }).index).toBe(game.index + 1);
  });
});

describe("a Golden pyramid's row", () => {
  /** p2 asks two: Owls "Danube, x", Cats "y, danube", Dogs "Rhine, Danube". */
  const P2: Answers = { p2: { 1: list("Danube", "x"), 2: list("y", "danube"), 3: list("Rhine", "Danube") } };

  it("marks each team's answer in its own place with one tap; one Undo takes the whole row back, its label kept", () => {
    const game = atReveal(table, NAMES, P2, "p2");
    const [owls, cats, dogs] = teamIds(game);
    const tap = markOfGroup("p2", { kind: "item", text: "Danube", members: [{ team: owls ?? "", slot: 0 }, { team: cats ?? "", slot: 1 }, { team: dogs ?? "", slot: 1 }] }, true, "Danube");
    if (tap === null) throw new Error("a row");
    const marked = table.apply(game, tap);
    expect([sheet(marked, owls).itemMarks?.["p2"], sheet(marked, cats).itemMarks?.["p2"], sheet(marked, dogs).itemMarks?.["p2"]]).toEqual([[true, null], [null, true], [null, true]]);
    expect(onlineOf(marked)?.lastMark).toEqual({ q: "p2", text: "Danube", right: true });
    const undone = table.apply(marked, { type: "undoMark" });
    expect(onlineOf(undone)?.sheets).toEqual(onlineOf(game)?.sheets);
    expect(onlineOf(undone)?.lastMark).toBeUndefined();
    expect(undone.scores).toEqual(game.scores);
  });

  it("holds 'next' on its reveal until every written answer of it that is no perfect match is marked", () => {
    const game = atReveal(table, NAMES, P2, "p2");
    const [owls, cats] = teamIds(game);
    expect(isRevealHeld(game, table)).toBe(true);
    expect(unmarkedOn(game, "p2", table)).toEqual([owls, cats]);
    // "x" and "y" are all that waits: every "Danube" and "Rhine" is an accepted answer, right from the start.
    const x = table.apply(game, { type: "mark", q: "p2", teams: [owls ?? ""], right: false, slots: { [owls ?? ""]: 1 } });
    expect(unmarkedOn(x, "p2", table)).toEqual([cats]);
    const y = table.apply(x, { type: "mark", q: "p2", teams: [cats ?? ""], right: false, slots: { [cats ?? ""]: 0 } });
    expect(isRevealHeld(y, table)).toBe(false);
    expect(markOfGroup("p2", { kind: "none", teams: ["x"] }, true, "")).toBeNull();
  });
});

describe("a one-team online game", () => {
  it("is not a game alone: its reveal is the marking, held until the one answer is marked", () => {
    const game = atReveal(table, ["Owls"], { q1: { 1: open("Lyon") } }, "q1");
    expect(game.teams).toHaveLength(1);
    expect(isSolo(game)).toBe(false);
    expect(game.solo).toBeUndefined();
    expect(isRevealHeld(game, table)).toBe(true);
    const marked = table.apply(game, { type: "mark", q: "q1", teams: teamIds(game), right: true, text: "Lyon" });
    expect(table.move(marked, { type: "next" }).index).toBe(game.index + 1);
  });
});
