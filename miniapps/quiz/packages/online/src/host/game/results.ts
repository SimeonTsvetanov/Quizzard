// What each phone is told after the reveal (online ARCHITECTURE §6 steps 7–9, SPEC O4): per seat, the right answer as
// text, what the team gave, its mark — "wait" while the host still has to mark it, a perfect match until he confirmed it —
// and the question's points. Only for
// the round on show and only once the stage has revealed the question, so no frame carries a right answer earlier.
// The session sends a seat's result again when it changes (a mark, an Undo). Pure.
import type { Result, Seat } from "@simeonts/quizzard-quiz-online-core";
import { RESULT_TEXT_MAX, cutText, rightText } from "@simeonts/quizzard-quiz-online-core";
import { type GameState, type PlacedQuestion, type Solo, type SoloQuiz, questionMarks, screenKinds } from "@simeonts/quizzard-quiz-player/kit";
import { waitsForHost } from "./marking.ts";
import { type Kinds, onlineOf, sheetOf } from "./model.ts";
import { questionPoints } from "./points.ts";

/** "True", "False" and the number format in the game's language, as the right answer's text needs them. */
export type ResultLabels = Parameters<typeof rightText>[1];

/** Every seat's result for one question. */
export type SeatResults = Readonly<Record<Seat, Result>>;

/** What reading the results needs besides the game. */
export interface ResultRules {
  readonly quiz: SoloQuiz;
  readonly labels: ResultLabels;
  /** Left out = the player's own. */
  readonly kinds?: Kinds | undefined;
}

/**
 * Whether the stage has shown the answer of a question: its answer slide, or its round's score screen, is on show or
 * behind the screen on show.
 */
function isRevealed(state: GameState, placed: PlacedQuestion, kinds: Kinds): boolean {
  const { round, question } = placed;
  return state.screens.slice(0, state.index + 1).some((screen) => {
    const kind = kinds.get(screen.screen);
    return (kind?.isAnswer === true && screen.questionId === question.id) || (kind?.isScoreEntry === true && screen.roundId === round.id && screen.shootout !== true);
  });
}

/**
 * A team's mark of one question as its phone shows it: right, wrong, or "wait" while an answer of it is unmarked — also a
 * perfect match the host has not confirmed yet (marking.ts `waitsForHost`).
 */
function markOf(placed: PlacedQuestion, sheet: Solo, rules: ResultRules): Result["mark"] {
  const marks = questionMarks(placed.round, placed.index, sheet, rules.quiz.rules);
  if (marks.length === 0 || marks.includes(undefined) || waitsForHost(sheet, placed, rules)) return "wait";
  return marks.includes("right") ? "right" : "wrong";
}

/** One seat's result: its own answer (`null` = none), its mark, its points. */
function resultOf(state: GameState, placed: PlacedQuestion, teamId: string, rules: ResultRules, right: string): Result {
  const online = onlineOf(state);
  const sheet = online === undefined ? { answers: {}, marks: {} } : sheetOf(online, teamId);
  const id = placed.question.id;
  const own = Object.hasOwn(sheet.answers, id) ? (sheet.answers[id] ?? null) : null;
  const mark = markOf(placed, sheet, rules);
  // Its number and words ride along, so the round's points screen on the phone can list every question (Moni 2026-12-16).
  const no = [...rules.quiz.questions.keys()].indexOf(id) + 1;
  const text = cutText(placed.question.prompt, RESULT_TEXT_MAX);
  return { q: id, right, own, mark, points: mark === "wait" ? null : questionPoints(state, rules.quiz, teamId, id), ...(no > 0 ? { no } : {}), text };
}

/**
 * Returns the results the phones may have now: for each question of the round on show that the stage has revealed, the
 * result of each seat whose team's answers to it are final (frozen by the room, or kept by hand).
 * @param state - the online game
 * @param rules - the quiz, the words of the right answer and the screen kinds
 * @returns question id → seat → result; empty for a game that is not online or a screen outside a round
 */
export function resultsOf(state: GameState, rules: ResultRules): ReadonlyMap<string, SeatResults> {
  const online = onlineOf(state);
  const roundId = state.screens[state.index]?.roundId;
  const round = roundId === undefined ? undefined : rules.quiz.rounds.get(roundId);
  const results = new Map<string, SeatResults>();
  if (online === undefined || round === undefined) return results;
  const seated = Object.entries(online.seats).filter(([teamId]) => state.teams.some((team) => team.id === teamId));
  for (const question of round.questions) {
    const placed = rules.quiz.questions.get(question.id);
    // A team that joined after the room froze the question never saw it: only the teams it was asked of are told.
    const asked = seated.filter(([teamId]) => sheetOf(online, teamId).locked?.includes(question.id) === true);
    if (placed === undefined || asked.length === 0 || !isRevealed(state, placed, rules.kinds ?? screenKinds)) continue;
    const right = rightText(question, rules.labels);
    results.set(question.id, Object.fromEntries(asked.map(([teamId, seat]) => [seat, resultOf(state, placed, teamId, rules, right)])));
  }
  return results;
}
