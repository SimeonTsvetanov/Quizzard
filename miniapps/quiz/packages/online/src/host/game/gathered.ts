// The room's frozen sheet of a round (docs/online/EARLIER-ANSWERS.md): every lock while a round keeps a sheet brings all of
// its answers so far, so each team's sheet here follows the room's whichever question was changed. Then, when it answers
// the lock being waited for, the held move runs; the round's last lock shuts the sheet. Which version of each answer is
// here is kept by its running number, for the receipts (round-sheet.ts). Pure; one of onlineStep's events.
import type { FrozenQuestion, FrozenSet } from "@simeonts/quizzard-quiz-online-core";
import { type GameState, type Solo, answersOf, cleanGiven, withSolo, withSoloPoints } from "@simeonts/quizzard-quiz-player/kit";
import { isOnPhones, withFinal, withFrozen } from "./frozen-sheet.ts";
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

/** Whether a set says anything of a seat's answer to a question: each answer in it has its running number, a cleared one too. */
const speaksOf = ({ at = {} }: FrozenQuestion, seat: number | undefined): seat is number => seat !== undefined && Object.hasOwn(at, seat);

/**
 * One team's sheet with what the set says of one question. A set that does not speak of the team's seat (its phone left the
 * game, or it plays without one) takes nothing from it: the question is final as it stands. Points typed by hand stay, and
 * the round is not marked from its answers; the answers are kept all the same, as the team's phone reads them.
 */
function withQuestion(sheet: Solo, seat: number | undefined, [frozen, placed]: Placed, rules: OnlineRules): Solo {
  if (!isOnPhones(placed, rules) || sheet.closed?.includes(placed.round.id) === true) return sheet;
  const isByHand = sheet.byHand?.includes(placed.round.id) === true;
  if (!speaksOf(frozen, seat)) return isByHand ? sheet : withFinal(sheet, frozen.q);
  const raw: unknown = Object.hasOwn(frozen.by, seat) ? frozen.by[seat] : undefined;
  const next = withFrozen(sheet, placed, raw, rules);
  return isByHand ? next : withFinal(next, frozen.q);
}

/** Every team's sheet with the set's answers, its points counted once. */
function withAnswers(state: GameState, online: Online, questions: readonly Placed[], rules: OnlineRules): GameState {
  return state.teams.reduce((current, team) => {
    const before = sheetOf(online, team.id);
    const sheet = questions.reduce((now, question) => withQuestion(now, online.seats[team.id], question, rules), before);
    if (sheet === before) return current;
    return fold(current, team.id, withSoloPoints(withSolo(asTeam(current, team.id), sheet), rules.quiz, rules.kinds));
  }, state);
}

/** Which version of a seat's answer to a question this device holds once the set is in; `null` = none that can be told. */
function heldNumber(game: GameState, seat: number, [frozen, placed]: Placed, known: number | undefined, rules: OnlineRules): number | null {
  const online = onlineOf(game);
  const teamId = Object.entries(online?.seats ?? {}).find(([, taken]) => taken === seat)?.[0];
  if (online === undefined || teamId === undefined) return null;
  const given = Object.hasOwn(frozen.by, seat) ? cleanGiven(placed.question, frozen.by[seat], answersOf(placed, rules.quiz)) : null;
  if (given === undefined) return null;
  const { answers } = sheetOf(online, teamId);
  const answer = Object.hasOwn(answers, frozen.q) ? answers[frozen.q] : null;
  return JSON.stringify(answer) === JSON.stringify(given) ? (frozen.at?.[seat] ?? null) : (known ?? null);
}

/**
 * The sheet's numbers after the set, read off the teams' sheets themselves: a number stands for an answer that is there. An
 * answer this device cannot read (it does not fit the question) is not held, and one of a round closed meanwhile stays the
 * older one: the team's phone must not be told otherwise. A seat the set does not speak of keeps its numbers.
 */
function heldNow(game: GameState, sheet: RoundSheet, questions: readonly Placed[], rules: OnlineRules): RoundSheet["have"] {
  const now = questions.map((question) => {
    const [{ q, at = {} }] = question;
    const known = sheet.have[q] ?? {};
    const told = Object.keys(at).map(Number);
    const silent = Object.entries(known).filter(([seat]) => !told.includes(Number(seat)));
    const held = told.flatMap((seat) => {
      const n = heldNumber(game, seat, question, known[seat], rules);
      return n === null ? [] : [[String(seat), n] as const];
    });
    return [q, Object.fromEntries([...silent, ...held])] as const;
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
  const have = heldNow(game, sheet, questions, rules);
  const now: Online = { ...withUndoChecked(state, game, onlineOf(game) ?? online), sheet: { ...sheet, have } };
  if (!isAwaited(online, sheet, set)) return withOnline(game, now);
  const { key, round, asked } = sheet;
  // Built anew, so a last lock asked for (`leaving`) is over with its answer.
  const after: RoundSheet = { key, round, ...(sheet.whole === true ? { whole: true as const } : {}), asked, have, ...(set.last === true ? { shut: true as const } : {}) };
  const done: Online = { ...without(now, "open", "pending"), phase: "revealed", sheet: after };
  const revealed = withOnline(game, done);
  // The held move runs before the phase is read: the question left would open again on its own screen and hold it anew.
  const moved = now.pending === undefined ? revealed : moveOnline(revealed, done, now.pending, rules);
  return moved === revealed ? withOnline(game, withPhase(revealed, done, rules)) : moved;
}
