// What each phone is told after the reveal: nothing before the stage showed the answer, then per seat the right answer,
// its own, "wait" while unmarked — never for a perfect match, which is right with its points at once —, its mark and
// points once marked.
import type { GameState } from "@simeonts/quizzard-quiz-player";
import { describe, expect, it } from "vitest";
import { resultsOf } from "../src/host/index.ts";
import { gameOf } from "./quiz.ts";
import { FILE, LABELS, goTo } from "./two-questions.ts";
import { type Table, started, tableOf } from "./walk.ts";

const table = tableOf(FILE);
const RULES = { quiz: table.quiz, labels: LABELS };

/** Owls (seat 1) and Cats (seat 2) played r1: Owls "Paris" and true, Cats "Lyon" and false; on the answers screen. */
function played(at: Table): GameState {
  let game = goTo(at, started(at, FILE, ["Owls", "Cats"]), "question", "q1");
  game = at.apply(at.move(game, { type: "next" }), { type: "frozen", q: "q1", by: { 1: { type: "open", text: "Paris" }, 2: { type: "open", text: "Lyon" } } });
  return at.apply(at.move(game, { type: "next" }), { type: "frozen", q: "q2", by: { 1: { type: "trueFalse", value: true }, 2: { type: "trueFalse", value: false } } });
}

describe("resultsOf", () => {
  it("is empty for a game that is not online and before the reveal", () => {
    expect(resultsOf(gameOf(FILE), RULES).size).toBe(0);
    const game = played(table);
    expect(game.screens[game.index]?.screen).toBe("answers");
    expect(resultsOf(game, RULES).size).toBe(0);
  });

  it("tells each seat the right answer and its own once the answer slide is on: a perfect match right at once, 'wait' while unmarked", () => {
    // "Paris" is a perfect match, right from the start (Moni 2026-12-17); "Lyon" waits for the host's mark.
    const shown = goTo(table, played(table), "answer", "q1");
    const results = resultsOf(shown, RULES);
    expect([...results.keys()]).toEqual(["q1"]);
    expect(results.get("q1")).toEqual({
      1: { q: "q1", no: 1, text: "?", right: "Paris", own: { type: "open", text: "Paris" }, mark: "right", points: 1 },
      2: { q: "q1", no: 1, text: "?", right: "Paris", own: { type: "open", text: "Lyon" }, mark: "wait", points: null },
    });
    const [owls] = shown.teams.map((team) => team.id);
    // The host's ✓ on the match changes nothing a phone is told; his ✗ takes the mark and the points back.
    const confirmed = table.apply(shown, { type: "mark", q: "q1", teams: [owls ?? ""], right: true });
    expect(resultsOf(confirmed, RULES).get("q1")).toEqual(results.get("q1"));
    const refused = table.apply(shown, { type: "mark", q: "q1", teams: [owls ?? ""], right: false });
    expect(resultsOf(refused, RULES).get("q1")?.[1]).toEqual({ q: "q1", no: 1, text: "?", right: "Paris", own: { type: "open", text: "Paris" }, mark: "wrong", points: 0 });
    expect(resultsOf(refused, RULES).get("q1")?.[2]).toEqual(results.get("q1")?.[2]);
  });

  it("adds the mark and the points once the host marked, for every revealed question", () => {
    let game = goTo(table, played(table), "score", "r1");
    const [owls, cats] = game.teams.map((team) => team.id);
    if (owls === undefined || cats === undefined) throw new Error("two teams");
    game = table.apply(game, { type: "mark", q: "q2", teams: [owls], right: true });
    game = table.apply(game, { type: "mark", q: "q2", teams: [cats], right: false });
    const results = resultsOf(game, RULES);
    expect([...results.keys()]).toEqual(["q1", "q2"]);
    expect(results.get("q2")).toEqual({
      1: { q: "q2", no: 2, text: "?", right: "True", own: { type: "trueFalse", value: true }, mark: "right", points: 2 },
      2: { q: "q2", no: 2, text: "?", right: "True", own: { type: "trueFalse", value: false }, mark: "wrong", points: 0 },
    });
  });

  it("tells only the seats whose answers are final: a team that joined later never saw the question", () => {
    const late = table.apply(goTo(table, played(table), "answer", "q1"), { type: "seat", seat: 3, name: "Late", hero: "wizard", state: "in" });
    expect(late.teams).toHaveLength(3);
    expect(Object.keys(resultsOf(late, RULES).get("q1") ?? {})).toEqual(["1", "2"]);
  });

  it("says nothing of a question no team's answers are final for", () => {
    const skipped = table.apply(goTo(table, gameOf(FILE, 2), "teams"), { type: "opened", pin: "123456", joinUrl: "x", lang: "en" });
    expect(resultsOf(goTo(table, skipped, "answer", "q1"), RULES).size).toBe(0);
  });
});
