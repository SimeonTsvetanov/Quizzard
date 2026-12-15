// What a player's move settles in an online game (online ARCHITECTURE §3, §6): what `settleSolo` does for a game alone,
// done for every team through `asTeam` → the solo functions → `fold` — the answers a move made final, the points of
// the rounds whose score screen is reached — plus the sheets kept in step with the teams, a round typed by hand kept so
// for that team only (SPEC B3), and which question the phones answer. Pure; used by move.ts and online.ts.
import { type GameAction, type GameState, type Solo, takesAnswer, unmarkedHere, withLocks, withSoloPoints } from "@simeonts/quizzard-quiz-player/kit";
import { EMPTY_SHEET, type Online, type OnlineRules, type Phase, asTeam, fold, onlineOf, sheetOf, without } from "./model.ts";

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
 * Returns the question the screen on show asks of the phones: one that a team's sheet takes now (`takesAnswer`) and no
 * team's has made final — after the room froze it, every team's has. On a screen that asks a whole round at once (a
 * Golden pyramid's) it is the first such question.
 * @param state - the online game
 * @param rules - the quiz and the screen kinds
 */
export function openQuestion(state: GameState, rules: OnlineRules): string | undefined {
  const screen = state.screens[state.index];
  const online = onlineOf(state);
  if (screen === undefined || online === undefined) return undefined;
  const asked = screen.questionId === undefined ? (rules.quiz.rounds.get(screen.roundId ?? "")?.questions.map((question) => question.id) ?? []) : [screen.questionId];
  const isFinal = (id: string): boolean => state.teams.some((team) => sheetOf(online, team.id).locked?.includes(id) === true);
  return asked.find((id) => !isFinal(id) && state.teams.some((team) => takesAnswer(asTeam(state, team.id), id, rules.quiz, rules.kinds)));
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
  if (q !== undefined) return { ...online, phase: "open", open: online.open?.q === q ? online.open : { q, answered: [] } };
  if (online.open !== undefined) return { ...online, phase: "locking" };
  const phase: Phase = online.phase === "revealed" ? "revealed" : "play";
  return { ...online, phase };
}

/** The sheets and seats in step with the game's teams: a team new to it gets an empty sheet, a team gone loses both. */
function withTeams(state: GameState, online: Online, isRestart: boolean): Online {
  const ids = new Set(state.teams.map((team) => team.id));
  const sheets = Object.fromEntries(state.teams.map((team): [string, Solo] => [team.id, isRestart ? EMPTY_SHEET : sheetOf(online, team.id)]));
  const seats = Object.fromEntries(Object.entries(online.seats).filter(([teamId]) => ids.has(teamId)));
  const open = online.open === undefined ? undefined : { ...online.open, answered: online.open.answered.filter((id) => ids.has(id)) };
  const kept = isRestart ? without(online, "open", "pending", "undo") : online;
  return { ...kept, sheets, seats, ...(open === undefined || isRestart ? {} : { open }) };
}

/** The team's sheet with a round kept by hand (its points were typed): no longer recomputed from marks. */
function withTypedRound(online: Online, teamId: string, roundId: string): Online {
  const sheet = sheetOf(online, teamId);
  const byHand = sheet.byHand ?? [];
  return byHand.includes(roundId) ? online : { ...online, sheets: { ...online.sheets, [teamId]: { ...sheet, byHand: [...byHand, roundId] } } };
}

/**
 * Returns what a player's move settles in an online game: the sheets follow the teams (all emptied by "Start the game
 * again", as alone), a round whose points the host typed for a team is kept by hand for that team, every team's game
 * alone settles its answers and points, Undo of a mark ends when the screen changes, and the phase follows the screen.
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
  if (after.index !== before.index) kept = without(kept, "undo");
  const settled = withTeamsSettled({ ...after, online: kept }, before.index, rules);
  const now = onlineOf(settled) ?? kept;
  return { ...settled, online: withPhase(settled, now, rules) };
}
