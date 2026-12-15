// The projection property (online ARCHITECTURE §3, risk 3): one book of points. For generated quizzes with every round
// kind and answer type, and generated answers, marks and typed points, every team of an online game ends with exactly
// the points — and the answers and marks — of the same play by one team alone through the player's own reducer. A
// later solo change that reads more than `teams[0]`, `solo` and `scores` breaks this test, not only the online game.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { onlineOf, questionPoints, sheetOf } from "../src/host/index.ts";
import { ROUND_KINDS, anyPlay, anyQuizFile } from "./quiz.ts";
import { playAlone, playOnline } from "./walk.ts";

const anyGame = anyQuizFile(ROUND_KINDS).chain((file) => fc.array(anyPlay(file), { minLength: 1, maxLength: 4 }).map((plays) => ({ file, plays })));

describe("a team's online points", () => {
  it("equal the points of the same play alone, round by round, for every round kind", () => {
    fc.assert(fc.property(anyGame, ({ file, plays }) => {
      const { game, table } = playOnline(file, plays);
      const online = onlineOf(game);
      expect(online).toBeDefined();
      // Every round's score screen was reached and left.
      const lastBoard = game.screens.findLastIndex((screen) => screen.screen === "board");
      expect(game.index).toBeGreaterThan(lastBoard);
      expect(game.solo).toBeUndefined();
      game.teams.forEach((team, index) => {
        const play = plays[index];
        if (play === undefined || online === undefined) throw new Error("no play");
        const alone = playAlone(file, play);
        const soloTeam = alone.teams[0]?.id ?? "";
        expect(alone.screens[alone.index]?.screen).toBe("final");
        for (const round of file.quiz.rounds) expect(game.scores[round.id]?.[team.id] ?? 0).toBe(alone.scores[round.id]?.[soloTeam] ?? 0);
        const sheet = sheetOf(online, team.id);
        expect(sheet.answers).toEqual(alone.solo?.answers ?? {});
        expect(sheet.marks).toEqual(alone.solo?.marks ?? {});
        expect(sheet.itemMarks ?? {}).toEqual(alone.solo?.itemMarks ?? {});
        expect(sheet.byHand ?? []).toEqual(alone.solo?.byHand ?? []);
        // One question's points add up to the round's where a question has its own (standard, pyramid).
        for (const round of file.quiz.rounds.filter((each) => each.kind === "standard" || each.kind === "pyramid")) {
          const sum = round.questions.reduce((total, question) => total + (questionPoints(game, table.quiz, team.id, question.id) ?? Number.NaN), 0);
          expect(sum).toBe(game.scores[round.id]?.[team.id] ?? 0);
        }
      });
    }), { numRuns: 60 });
  });

});
