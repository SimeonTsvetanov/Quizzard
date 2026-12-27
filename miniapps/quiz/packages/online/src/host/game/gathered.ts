// The room's frozen sheet of a round (docs/online/EARLIER-ANSWERS.md): every lock while a round keeps a sheet brings all of
// its answers so far, so each team's sheet here follows the room's whichever question was changed. Then, when it answers
// the lock being waited for, the held move runs; the round's last lock shuts the sheet. Which version of each answer is
// here is kept by its running number, for the receipts (round-sheet.ts). Pure; one of onlineStep's events.
import type { FrozenQuestion, FrozenSet } from "@simeonts/quizzard-quiz-online-core";
import { type GameState, answersOf, cleanGiven, withSolo, withSoloPoints } from "@simeonts/quizzard-quiz-player/kit";
import { frozenSheet, takesFrozen } from "./frozen-sheet.ts";
import { type Online, type OnlineRules, type RoundSheet, asTeam, fold, onlineOf, sheetOf, withOnline, without } from "./model.ts";
import { moveOnline } from "./move.ts";
import { liveSheet } from "./round-sheet.ts";
import { withPhase, withUndoChecked } from "./settle.ts";

/** What the room froze for one question, the question found in the quiz. */
type Placed = readonly [FrozenQuestion, NonNullable<ReturnType<OnlineRules["quiz"]["questions"]["get"]>>];

/** The sheet's questions of a set that the game asked, in the set's order. */
function placedOf(set: FrozenSet, sheet: RoundSheet, rules: OnlineRules): readonly Placed[] {
  return [...(set.more ?? []), set].flatMap((frozen): Placed[] => {
    const placed = rules.quiz.questions.get(frozen.q);
    return placed === undefined || !sheet.asked.includes(frozen.q) ? [] : [[frozen, placed]];
  });
}

/** Every team's sheet with the set's answers, its points counted once. */
function withAnswers(state: GameState, online: Online, questions: readonly Placed[], rules: OnlineRules): GameState {
  return state.teams.reduce((current, team) => {
    const seat = online.seats[team.id];
    const before = sheetOf(online, team.id);
    const sheet = questions.reduce((now, [{ by }, placed]) => {
      const raw: unknown = seat !== undefined && Object.hasOwn(by, seat) ? by[seat] : undefined;
      return takesFrozen(now, placed, rules) ? frozenSheet(now, placed, raw, rules) : now;
    }, before);
    if (sheet === before) return current;
    return fold(current, team.id, withSoloPoints(withSolo(asTeam(current, team.id), sheet), rules.quiz, rules.kinds));
  }, state);
}

/**
 * Which version of each answer this device holds now. An answer it cannot read (it does not fit the question) is not
 * held: the team's phone must not be told that it is.
 */
function heldNow(sheet: RoundSheet, questions: readonly Placed[], rules: OnlineRules): RoundSheet["have"] {
  const now = questions.map(([{ q, by, at = {} }, placed]) => {
    const isRead = (seat: string): boolean => !Object.hasOwn(by, seat) || cleanGiven(placed.question, by[Number(seat)], answersOf(placed, rules.quiz)) !== undefined;
    return [q, Object.fromEntries(Object.entries(at).filter(([seat]) => isRead(seat)))] as const;
  });
  return { ...sheet.have, ...Object.fromEntries(now) };
}

/** Whether the set answers the lock being waited for; a set that shuts the sheet is taken whenever it comes. */
function isAwaited(online: Online, sheet: RoundSheet, set: FrozenSet): boolean {
  return set.last === true || (online.phase === "locking" && online.open?.q === set.q && sheet.leaving !== true);
}

/**
 * Applies a round's sheet as the room froze it. A set of another sheet — of a round left before, or of the game before
 * "Start the game again" — changes nothing, nor does any set once the sheet is shut.
 * @param state - the online game
 * @param online - its online part
 * @param set - the room's frozen set, with its `round`
 * @param rules - the player's reducer, the quiz and the screen kinds
 */
export function gathered(state: GameState, online: Online, set: FrozenSet, rules: OnlineRules): GameState {
  const sheet = liveSheet(online);
  if (sheet === undefined || set.round !== sheet.key) return state;
  const questions = placedOf(set, sheet, rules);
  const game = withAnswers(state, online, questions, rules);
  const have = heldNow(sheet, questions, rules);
  const now: Online = { ...withUndoChecked(state, game, onlineOf(game) ?? online), sheet: { ...sheet, have } };
  if (!isAwaited(online, sheet, set)) return withOnline(game, now);
  const { key, round, asked } = sheet;
  // Built anew, so a last lock asked for (`leaving`) is over with its answer.
  const after: RoundSheet = { key, round, ...(sheet.whole === true ? { whole: true as const } : {}), asked, have, ...(set.last === true ? { shut: true as const } : {}) };
  const done: Online = { ...without(now, "open", "pending"), phase: "revealed", sheet: after };
  const revealed = withOnline(game, done);
  // The held move runs before the phase is read: the question left would open again on its own screen and hold it anew.
  const moved = now.pending === undefined ? revealed : moveOnline(revealed, done, now.pending, rules);
  return moved === revealed ? withOnline(game, withPhase(game, done, rules)) : moved;
}
