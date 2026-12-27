// What a player's move settles in an online game (online ARCHITECTURE §3, §6): what `settleSolo` does for a game alone,
// done for every team through `asTeam` → the solo functions → `fold` — the answers a move made final, the points of
// the rounds whose score screen is reached — plus the sheets kept in step with the teams, a round typed by hand kept so
// for that team only (SPEC B3), which question the phones answer, and how long Undo of a mark lasts. Pure; used by
// move.ts and online.ts.
import { type GameAction, type GameState, type Solo, screenKinds, takesAnswer, unmarkedHere, withLocks, withSoloPoints } from "@simeonts/quizzard-quiz-player/kit";
import { EMPTY_SHEET, type Online, type OnlineRules, type OpenQuestion, type Phase, asTeam, fold, onlineOf, sheetOf, without } from "./model.ts";
import { sheetQuestion, withSheetAsked, withSheetLeft } from "./round-sheet.ts";

/**
 * Returns the game with every team's answers made final where the move passed them and its points written where its
 * round's score screen is reached — each team through its own game alone.
 * @param state - the online game after the move
 * @param from - the screen the move started from
 * @param rules - the quiz and the screen kinds
 */
export function withTeamsSettled(state: GameState, from: number, rules: OnlineRules): GameState {
  return state.teams.reduce((game, team) => {
    const alone = withSoloPoints(withLocks(asTeam(game, team.id), from, rules.quiz, rules.kinds), rules.quiz, rules.kinds);
    return fold(game, team.id, alone);
  }, state);
}

/**
 * Returns the teams whose answers on the score screen on show still need the host's mark (playing alone's S6, asked per
 * team).
 * @param state - the online game
 * @param rules - the quiz and the screen kinds
 */
export function unmarkedTeams(state: GameState, rules: OnlineRules): readonly string[] {
  return state.teams.filter((team) => unmarkedHere(asTeam(state, team.id), rules.quiz, rules.kinds).length > 0).map((team) => team.id);
}

/**
 * Returns the questions the screen at `index` asks: its own, or every one of the round it asks at once (a Golden
 * pyramid's); none on a shootout's screen or a screen that asks nothing (the player's `askedOn`, without its solo check).
 * @param state - the online game
 * @param index - the screen
 * @param rules - the quiz and the screen kinds
 */
export function askedAt(state: GameState, index: number, rules: Pick<OnlineRules, "quiz" | "kinds">): readonly string[] {
  const screen = state.screens[index];
  const kind = screen === undefined || screen.shootout === true ? undefined : (rules.kinds ?? screenKinds).get(screen.screen);
  if (screen === undefined || kind === undefined) return [];
  if (kind.asksRound === true) return rules.quiz.rounds.get(screen.roundId ?? "")?.questions.map((question) => question.id) ?? [];
  return kind.isQuestion === true && screen.questionId !== undefined ? [screen.questionId] : [];
}

/**
 * Whether a team's sheet has a question's answers in for good: made final, or — in a round whose points were typed by
 * hand, where nothing is final — kept from the round's sheet (gathered.ts). A team that joins later does not open it again:
 * the others' phones would show it empty, and call that "held".
 */
const isIn = (sheet: Solo, id: string): boolean => sheet.locked?.includes(id) === true || Object.hasOwn(sheet.answers, id);

/**
 * Returns the question the screen on show asks of the phones: one that a team's sheet takes now (`takesAnswer`) and no
 * team's has made final — after the room froze it, every team's has. On a screen that asks a whole round at once (a
 * Golden pyramid's) it is the first such question. A question of the round's live sheet is open whatever its clock and
 * its sheets say (round-sheet.ts).
 * @param state - the online game
 * @param rules - the quiz and the screen kinds
 */
export function openQuestion(state: GameState, rules: OnlineRules): string | undefined {
  const online = onlineOf(state);
  if (online === undefined) return undefined;
  const again = sheetQuestion(state, rules);
  if (again !== undefined) return again;
  const isFinal = (id: string): boolean => state.teams.some((team) => isIn(sheetOf(online, team.id), id));
  return askedAt(state, state.index, rules).find((id) => !isFinal(id) && state.teams.some((team) => takesAnswer(asTeam(state, team.id), id, rules.quiz, rules.kinds)));
}

/**
 * Returns a question as it opens: nobody has answered, and with it the other questions its screen asks whose answers no
 * team's sheet has made final (a Golden pyramid's) — the questions of this opening, which stay its questions until the
 * room froze their answers (`OpenQuestion.more`).
 * @param state - the online game, on the screen that asks the question
 * @param online - its online part (the teams' sheets)
 * @param q - the question that opens
 * @param rules - the quiz and the screen kinds
 */
export function opening(state: GameState, online: Pick<Online, "sheets">, q: string, rules: Pick<OnlineRules, "quiz" | "kinds">): OpenQuestion {
  const isFinal = (id: string): boolean => state.teams.some((team) => isIn(sheetOf(online, team.id), id));
  const more = askedAt(state, state.index, rules).filter((id) => id !== q && !isFinal(id));
  return { q, answered: [], ...(more.length === 0 ? {} : { more }) };
}

/**
 * Returns the online part with its phase and open question as the game now stands: a question the phones answer is
 * `open` (the teams that answered kept while it stays the same); one that stopped taking answers before the room
 * froze them is `locking`; else the game is between questions.
 * @param state - the online game
 * @param online - its online part
 * @param rules - the quiz and the screen kinds
 */
export function withPhase(state: GameState, online: Online, rules: OnlineRules): Online {
  if (online.phase === "lobby") return online;
  if (online.pending !== undefined) return { ...online, phase: "locking" };
  const q = openQuestion(state, rules);
  if (q !== undefined && online.open?.q === q) return { ...online, phase: "open" };
  if (q !== undefined) return withSheetAsked(state, { ...online, phase: "open", open: opening(state, online, q, rules) }, rules);
  if (online.open !== undefined) return withSheetLeft({ ...online, phase: "locking" });
  const phase: Phase = online.phase === "revealed" ? "revealed" : "play";
  return { ...online, phase };
}

/** The seats of the teams that are gone added to the removed ones (the room is told, their news no longer taken). */
function withRemoved(online: Online, ids: ReadonlySet<string>): Pick<Online, "removed"> {
  const gone = Object.entries(online.seats).filter(([teamId]) => !ids.has(teamId)).map(([, seat]) => seat);
  const removed = [...new Set([...(online.removed ?? []), ...gone])];
  return removed.length === 0 ? {} : { removed };
}

/**
 * The sheets and seats in step with the game's teams: a team new to it gets an empty sheet, a team gone loses both and
 * its seat is kept as removed.
 */
function withTeams(state: GameState, online: Online, isRestart: boolean): Online {
  const ids = new Set(state.teams.map((team) => team.id));
  const sheets = Object.fromEntries(state.teams.map((team): [string, Solo] => [team.id, isRestart ? EMPTY_SHEET : sheetOf(online, team.id)]));
  const seats = Object.fromEntries(Object.entries(online.seats).filter(([teamId]) => ids.has(teamId)));
  const open = online.open === undefined ? undefined : { ...online.open, answered: online.open.answered.filter((id) => ids.has(id)) };
  const kept = isRestart ? without(online, "open", "pending", "undo", "sheet", "sheetless") : online;
  return { ...kept, sheets, seats, ...withRemoved(online, ids), ...(open === undefined || isRestart ? {} : { open }) };
}

/** The team's sheet with a round kept by hand (its points were typed): no longer recomputed from marks. */
function withTypedRound(online: Online, teamId: string, roundId: string): Online {
  const sheet = sheetOf(online, teamId);
  const byHand = sheet.byHand ?? [];
  return byHand.includes(roundId) ? online : { ...online, sheets: { ...online.sheets, [teamId]: { ...sheet, byHand: [...byHand, roundId] } } };
}

/** The same data, whatever object holds it. */
function isSame(one: unknown, other: unknown): boolean {
  return one === other || JSON.stringify(one) === JSON.stringify(other);
}

/**
 * Returns the online part with Undo of the last mark only while it still fits: Undo puts back the sheets the mark
 * changed and counts their points again from them, so it ends once the screen, the points or one of those sheets
 * changed after the mark (points typed, a team removed, the room's answers, "Start the game again") — it never writes
 * an older sheet over newer data, nor a sheet for a team that is gone.
 * @param before - the game the mark's Undo was kept on
 * @param after - the game now
 * @param online - the online part of `after`
 */
export function withUndoChecked(before: GameState, after: GameState, online: Online): Online {
  const { undo } = online;
  const was = onlineOf(before);
  if (undo === undefined || was === undefined) return online;
  const isKept = after.index === before.index && isSame(after.scores, before.scores) && Object.keys(undo).every((teamId) => after.teams.some((team) => team.id === teamId) && isSame(sheetOf(online, teamId), sheetOf(was, teamId)));
  return isKept ? online : without(online, "undo");
}

/**
 * Returns what a player's move settles in an online game: the sheets follow the teams (all emptied by "Start the game
 * again", as alone), a round whose points the host typed for a team is kept by hand for that team, every team's game
 * alone settles its answers and points, Undo of a mark ends once the game changed under it, and the phase follows the
 * screen.
 * @param before - the game the move was made on
 * @param after - the inner reducer's game after it (not the same object)
 * @param action - the move
 * @param rules - the quiz and the screen kinds
 */
export function settleOnline(before: GameState, after: GameState, action: GameAction, rules: OnlineRules): GameState {
  const online = onlineOf(after);
  if (online === undefined) return after;
  let kept = withTeams(after, online, action.type === "restart");
  if (action.type === "setScore") kept = withTypedRound(kept, action.teamId, action.roundId);
  const settled = withTeamsSettled({ ...after, online: kept }, before.index, rules);
  const now = withUndoChecked(before, settled, onlineOf(settled) ?? kept);
  return { ...settled, online: withPhase(settled, now, rules) };
}
