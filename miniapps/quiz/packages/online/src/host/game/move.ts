// A player's move in an online game (online ARCHITECTURE §3, §6 steps 3, 6, 8): the reducer the extension wraps. Start
// turns the lobby into teams; a move that would leave a question the phones still answer waits for the room's frozen
// answers; "next" stays while a team has an answer to mark, as alone; everything else is the player's own move, then
// settled per team (settle.ts). Pure.
import type { GameAction, GameState, Step } from "@simeonts/quizzard-quiz-player/kit";
import { EMPTY_SHEET, type Online, type OnlineRules, onlineOf, withOnline } from "./model.ts";
import { settleOnline, unmarkedTeams } from "./settle.ts";

/** Whether the room's frozen answers to the open question are still awaited. */
function awaitsAnswers(online: Online): boolean {
  return online.open !== undefined && (online.phase === "open" || online.phase === "locking");
}

/**
 * The move that would leave the question kept for when the room's answers arrive: "next" as it was pressed, the timer's
 * own move on as a "next"; the time is up meanwhile.
 */
function held(state: GameState, online: Online, action: GameAction): GameState {
  const pending: GameAction = action.type === "next" ? action : { type: "next" };
  const timer = action.type === "tick" ? { ...state.timer, status: "done" as const, leftMs: 0, cueMs: 0 } : state.timer;
  return withOnline({ ...state, timer }, { ...online, phase: "locking", pending: online.pending ?? pending });
}

/** The press of "next" refused while an answer waits for its mark (alone: solo-step.ts `nudge`); the timer just stops. */
function refused(state: GameState, action: GameAction): GameState {
  if (action.type === "next") return { ...state, soloNudge: (state.soloNudge ?? 0) + 1 };
  return { ...state, timer: { ...state.timer, status: "done", leftMs: 0, cueMs: 0 } };
}

/**
 * Start (ARCHITECTURE §3 Teams): a team per phone in the lobby, in the order they joined, in place of the default teams.
 * Today's `addTeam` and `removeTeam` do it, so the game never has no team (`MIN_TEAMS` = 1) and never a thirteenth
 * (`MAX_TEAMS` = 12): all default teams but one go first, then the first phone's team comes, then the last default
 * team goes, then the other phones' teams come. A removed default team's points go with it, as today.
 */
function startTeams(state: GameState, online: Online, rules: OnlineRules): GameState {
  const { inner, kinds, quiz } = rules;
  const defaults = state.teams.map((team) => team.id);
  const run = (game: GameState, action: GameAction): GameState => inner(game, action, kinds, quiz);
  let game = defaults.slice(1).reduce((current, teamId) => run(current, { type: "removeTeam", teamId }), state);
  const seats: Record<string, number> = {};
  online.lobby.forEach((entry, index) => {
    const added = run(game, { type: "addTeam", name: entry.name, hero: entry.hero });
    const team = added.teams.at(-1);
    if (added !== game && team !== undefined) seats[team.id] = entry.seat;
    game = added;
    if (index === 0 && defaults[0] !== undefined) game = run(game, { type: "removeTeam", teamId: defaults[0] });
  });
  const sheets = Object.fromEntries(game.teams.map((team) => [team.id, EMPTY_SHEET]));
  return withOnline(game, { ...online, phase: "play", lobby: [], seats, sheets });
}

/**
 * Makes a player's move in an online game.
 * @param state - the online game
 * @param online - its online part
 * @param action - the move
 * @param rules - the inner reducer, the quiz and the screen kinds
 * @returns the next game, or the same object when the move changes nothing
 */
export function moveOnline(state: GameState, online: Online, action: GameAction, rules: OnlineRules): GameState {
  let before = state;
  if (online.phase === "lobby" && action.type === "next") {
    // Nobody joined: Start waits (the default teams would play no phone).
    if (online.lobby.length === 0) return state;
    before = startTeams(state, online, rules);
  }
  const after = rules.inner(before, action, rules.kinds, rules.quiz);
  if (after === before) return before;
  const isLeaving = after.index !== before.index && (action.type === "next" || action.type === "tick");
  const now = onlineOf(before) ?? online;
  if (isLeaving && awaitsAnswers(now)) return held(before, now, action);
  if (isLeaving && unmarkedTeams(before, rules).length > 0) return refused(before, action);
  return settleOnline(before, after, action, rules);
}

/**
 * Wraps the player's reducer for a game played online (`PlayerExtension.step`): a game without an online part, or a
 * move without the quiz, is the player's own move unchanged.
 * @param inner - the player's reducer
 */
export function onlineMove(inner: Step): Step {
  return (state, action, kinds, quiz) => {
    const online = onlineOf(state);
    if (online === undefined || quiz === undefined) return inner(state, action, kinds, quiz);
    return moveOnline(state, online, action, { inner, quiz, kinds });
  };
}
