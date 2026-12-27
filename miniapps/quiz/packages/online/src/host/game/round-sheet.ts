// The round's answer sheet in the host's game (docs/online/EARLIER-ANSWERS.md): when one begins, which question it opens
// again, whether a move leaves its questions, and what each phone is told this device holds. A sheet is only ever begun
// with `Online.earlier`; one that was begun goes on to its end also when that is off since. Without a sheet nothing here
// changes a game. Pure; used by settle.ts, move.ts, gathered.ts, sync.ts.
import type { Receipt, Seat } from "@simeonts/quizzard-quiz-online-core";
import { type GameState, askedOn, screenKinds } from "@simeonts/quizzard-quiz-player/kit";
import { type Online, type OnlineRules, type RoundSheet, asTeam, onlineOf, sheetOf, without } from "./model.ts";

type ScreenRules = Pick<OnlineRules, "quiz" | "kinds">;

/**
 * Returns the sheet that takes answers now; `undefined` when there is none or it is shut.
 * @param online - the online part
 */
export function liveSheet(online: Online): RoundSheet | undefined {
  return online.sheet?.shut === true ? undefined : online.sheet;
}

/** Whether the screen on show asks its whole round at once (a Golden pyramid's). */
function isWholeRound(state: GameState, rules: ScreenRules): boolean {
  const screen = state.screens[state.index];
  return screen !== undefined && (rules.kinds ?? screenKinds).get(screen.screen)?.asksRound === true;
}

/**
 * Returns the question on show that belongs to the live sheet, so the phones answer it whatever its clock says and
 * however often the host comes back to it: one asked before, or one no team has an answer to (passed over by a jump). A
 * question answered outside this sheet — before the sheet was begun — stays as it is.
 * @param state - the online game
 * @param rules - the quiz and the screen kinds
 * @returns `undefined` when the screen on show asks nothing of the sheet; a whole-round screen follows its own clock
 */
export function sheetQuestion(state: GameState, rules: ScreenRules): string | undefined {
  const online = onlineOf(state);
  const sheet = online === undefined ? undefined : liveSheet(online);
  const screen = state.screens[state.index];
  const q = screen?.questionId;
  if (online === undefined || sheet === undefined || q === undefined || sheet.whole === true || screen?.roundId !== sheet.round) return undefined;
  const isAsked = state.teams.some((team) => askedOn(asTeam(state, team.id), state.index, rules.quiz, rules.kinds).includes(q));
  const isElsewhere = !sheet.asked.includes(q) && state.teams.some((team) => Object.hasOwn(sheetOf(online, team.id).answers, q));
  return isAsked && !isElsewhere ? q : undefined;
}

/**
 * Returns the online part once its open question opened: written on the live sheet of its round — whatever the switch
 * says now: a round keeps the way it was begun — or on a new one. Without the feature a sheet left over is dropped, and
 * the question is asked as it always was.
 * @param state - the online game, on the screen that asks the question
 * @param online - its online part, with the question open
 * @param rules - the quiz and the screen kinds
 */
export function withSheetAsked(state: GameState, online: Online, rules: ScreenRules): Online {
  const round = state.screens[state.index]?.roundId;
  const ids = online.open === undefined ? [] : [online.open.q, ...(online.open.more ?? [])];
  const live = liveSheet(online);
  if (live !== undefined && live.round === round) return { ...online, sheet: { ...live, asked: [...new Set([...live.asked, ...ids])] } };
  if (online.earlier !== true || ids.length === 0 || round === undefined || online.sheetless === round) return online.sheet === undefined ? online : without(online, "sheet");
  const no = (online.sheetNo ?? 0) + 1;
  return { ...online, sheetNo: no, sheet: { key: `s${String(no)}`, round, ...(isWholeRound(state, rules) ? { whole: true as const } : {}), asked: ids, have: {} } };
}

/**
 * Returns the online part with its live sheet's last lock asked for: the host leaves the round's questions, or the
 * whole round's clock ran out.
 * @param online - the online part
 */
export function withSheetLeft(online: Online): Online {
  const live = liveSheet(online);
  return live === undefined ? online : { ...online, sheet: { ...live, leaving: true } };
}

/**
 * Returns the online part with the live sheet's last question open again, so the room can shut the sheet from it: the host
 * leaves the round while a question closed before — of an earlier sheet, or of points by hand — is on the screen.
 * @param online - the online part, with a live sheet and no question open
 * @returns `undefined` when the sheet has no question (an edited quiz)
 */
export function withSheetReopened(online: Online): Online | undefined {
  const q = liveSheet(online)?.asked.at(-1);
  return q === undefined ? undefined : { ...online, open: { q, answered: [] } };
}

/**
 * Returns what each phone is told this device holds of its answers to the round just left (`Receipt`); none while the
 * round is asked, and none for a round without a sheet.
 * @param state - the online game
 */
export function receiptsOf(state: GameState): Readonly<Record<Seat, Receipt>> {
  const online = onlineOf(state);
  const sheet = online?.sheet;
  if (online === undefined || sheet?.shut !== true) return {};
  const seats = state.teams.flatMap((team) => online.seats[team.id] ?? []);
  const haveOf = (seat: Seat): Receipt["have"] => sheet.asked.flatMap((q) => {
    const n = sheet.have[q]?.[seat];
    return n === undefined ? [] : [{ q, n }];
  });
  return Object.fromEntries(seats.map((seat) => [seat, { round: sheet.key, have: haveOf(seat) }]));
}
