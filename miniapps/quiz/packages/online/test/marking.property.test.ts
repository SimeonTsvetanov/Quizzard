// Marking in the game, by property (ON-07b): for generated answers of three teams to a written question, a typed number
// and each question of a Golden pyramid, and generated taps — (1) a tap on a row is the same game as marking each of
// its teams on its own (a list's answer in each team's place); (2) Undo right after a tap gives back the game before it,
// sheets and points, with no Undo left; (3) once every row is tapped "next" leaves the reveal, and the phones hear no
// "wait". The property "a team's online points equal a game alone" (projection.property.test.ts) now marks on the reveal.
import type { Given } from "@simeonts/quizzard-quiz-core/play";
import type { GameState } from "@simeonts/quizzard-quiz-player";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type AnswerGroup, gameMarking, isRevealHeld, markOfGroup, onlineOf, resultsOf } from "../src/host/index.ts";
import { MARK_FILE, atReveal } from "./marking-quiz.ts";
import { LABELS } from "./two-questions.ts";
import { type Table, tableOf } from "./walk.ts";

const table = tableOf(MARK_FILE);
const RULES = { quiz: table.quiz, labels: LABELS };
const NAMES = ["Owls", "Cats", "Dogs"];
const SEATS = [1, 2, 3];

const anyOpen = fc.option(fc.constantFrom("Paris", " paris", "PARIS ", "Lyon", "lyon", "Rome", ""), { nil: undefined }).map((text): Given | undefined => (text === undefined ? undefined : { type: "open", text }));
const anyNumber = fc.option(fc.constantFrom("42", "42.0", "41", "x", ""), { nil: undefined }).map((text): Given | undefined => (text === undefined ? undefined : { type: "number", text }));
const anyList = (asks: number): fc.Arbitrary<Given | undefined> => fc.option(fc.array(fc.constantFrom("Danube", "danube ", "Rhine", "Elbe", "x", ""), { minLength: asks, maxLength: asks }), { nil: undefined }).map((items): Given | undefined => (items === undefined ? undefined : { type: "list", items }));

/** Each seat's answer to one question (none = left out). */
function bySeat(answers: readonly (Given | undefined)[]): Readonly<Record<number, Given>> {
  return Object.fromEntries(SEATS.flatMap((seat, index) => {
    const given = answers[index];
    return given === undefined ? [] : [[seat, given] as const];
  }));
}

/** A question with three teams' answers, and the taps of its rows (✓ or ✗, in the rows' order). */
const anyCase = fc.oneof(
  fc.tuple(fc.constant("q1"), fc.array(anyOpen, { minLength: 3, maxLength: 3 })),
  fc.tuple(fc.constant("q3"), fc.array(anyNumber, { minLength: 3, maxLength: 3 })),
  ...[1, 2, 3, 4].map((asks) => fc.tuple(fc.constant(`p${String(asks)}`), fc.array(anyList(asks), { minLength: 3, maxLength: 3 }))),
).chain(([q, answers]) => fc.array(fc.boolean(), { minLength: 12, maxLength: 12 }).map((taps) => ({ q, answers: { [q]: bySeat(answers) }, taps })));

/** The same tap, one team at a time: a list's answer in the team's own place. */
function teamByTeam(at: Table, state: GameState, q: string, group: AnswerGroup, right: boolean): GameState {
  if (group.kind === "item") return group.members.reduce((game, member) => at.apply(game, { type: "mark", q, teams: [member.team], right, item: member.slot }), state);
  return group.kind === "given" ? group.teams.reduce((game, team) => at.apply(game, { type: "mark", q, teams: [team], right }), state) : state;
}

/** What a mark may change: the sheets and the points. */
const bookOf = (state: GameState): unknown => ({ sheets: onlineOf(state)?.sheets, scores: state.scores });

describe("marking on the reveal", () => {
  it("a row's tap = its teams marked one by one; Undo gives back the game before; all tapped frees 'next'", () => {
    fc.assert(fc.property(anyCase, ({ q, answers, taps }) => {
      let game = atReveal(table, NAMES, answers, q);
      let byTeams = game;
      const rows = gameMarking(game, RULES, "")?.rows ?? [];
      rows.forEach((row, index) => {
        if (row.isFixed) return;
        const right = taps[index] ?? true;
        const tap = markOfGroup(q, row.group, right, row.text);
        if (tap === null) throw new Error("a written row has teams");
        const before = game;
        game = table.apply(game, tap);
        byTeams = teamByTeam(table, byTeams, q, row.group, right);
        expect(bookOf(game)).toEqual(bookOf(byTeams));
        const undone = table.apply(game, { type: "undoMark" });
        expect(bookOf(undone)).toEqual(bookOf(before));
        expect(onlineOf(undone)?.undo).toBeUndefined();
        expect(onlineOf(undone)?.lastMark).toBeUndefined();
      });
      expect(isRevealHeld(game, table)).toBe(false);
      expect(gameMarking(game, RULES, "")?.left).toBe(0);
      expect(table.move(game, { type: "next" }).index).toBe(game.index + 1);
      for (const result of Object.values(resultsOf(game, RULES).get(q) ?? {})) expect(result.mark).not.toBe("wait");
    }), { numRuns: 150 });
  });
});
