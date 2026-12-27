// A player's move in an online game (online ARCHITECTURE §3, §6 steps 3, 6, 8): the reducer the extension wraps. Start
// on the teams screen turns the lobby into teams, and no other move leaves the lobby but Back; a move that would leave a question the phones still answer — in any
// direction — waits for the room's frozen answers; "next" stays while a team has an answer to mark — on a question's
// reveal (marking.ts) or its round's score screen, as alone;
// everything else is the player's own move, then settled per team (settle.ts). Pure.
import type { GameAction, GameState, Step } from "@simeonts/quizzard-quiz-player/kit";
import { EMPTY_SHEET, type Online, type OnlineRules, type RoundSheet, TEAM_COLOURS, onlineOf, withOnline } from "./model.ts";
import { isRevealHeld } from "./marking.ts";
import { liveSheet, withSheetLeft, withSheetReopened } from "./round-sheet.ts";
import { askedAt, settleOnline, unmarkedTeams } from "./settle.ts";

/** The screen Start is pressed on (the player's `PLAYER_SCREENS.teams`), where the host opened the room. */
const TEAMS_SCREEN = "teams";

/** Whether a move walks the quiz: Next, Back, a jump, the timer's move on. "Start the game again" ends a question instead. */
const isWalk = ({ type }: GameAction): boolean => type === "next" || type === "back" || type === "jump" || type === "tick";

/**
 * Whether a walk that changes the screen leaves a question the phones still answer: the room's frozen answers to it are
 * awaited and the screen it leaves asks it. Moves between other screens never wait.
 */
function leavesOpen(before: GameState, online: Online, rules: OnlineRules): boolean {
  const q = online.open?.q;
  return q !== undefined && (online.phase === "open" || online.phase === "locking") && askedAt(before, before.index, rules).includes(q);
}

/**
 * Whether a move leaves the questions of the round on the live sheet (EARLIER-ANSWERS.md E3), so the sheet is shut: it goes
 * to a screen that asks none of them. A question screen of the round does not, also when its question was closed before
 * (on an earlier sheet of the round, §8): the one left can be shown again. A whole round's one screen is left for good.
 */
function leavesRound(after: GameState, sheet: RoundSheet, rules: OnlineRules): boolean {
  return sheet.whole === true || after.screens[after.index]?.roundId !== sheet.round || askedAt(after, after.index, rules).length === 0;
}

/**
 * The walk held until the room's answers are in; `null` = it runs now. It waits when it leaves an open question, and when
 * it leaves the round of a live sheet from a question closed before: the sheet's last question opens once more, for the
 * lock that shuts it. A second press while one waits is not another move.
 */
function heldWalk(before: GameState, after: GameState, action: GameAction, rules: OnlineRules): GameState | null {
  const online = onlineOf(before);
  if (online === undefined || !isWalk(action) || after.index === before.index) return null;
  const sheet = liveSheet(online);
  const isLeaving = sheet !== undefined && leavesRound(after, sheet, rules);
  if (leavesOpen(before, online, rules) || (sheet !== undefined && online.pending !== undefined)) return held(before, online, action, isLeaving);
  const reopened = isLeaving && online.open === undefined ? withSheetReopened(online) : undefined;
  return reopened === undefined ? null : held(before, reopened, action, true);
}

/**
 * The move that would leave the question kept for when the room's answers arrive — the first one pressed: Next, Back or
 * a jump as it was pressed, the timer's own move on as a "next"; the time is up meanwhile. A round's sheet is shut with
 * it when the move leaves the round's questions (`isLeaving`).
 */
function held(state: GameState, online: Online, action: GameAction, isLeaving: boolean): GameState {
  const pending: GameAction = action.type === "tick" ? { type: "next" } : action;
  const timer = action.type === "tick" ? { ...state.timer, status: "done" as const, leftMs: 0, cueMs: 0 } : state.timer;
  const first: Online = { ...online, phase: "locking", pending: online.pending ?? pending };
  return withOnline({ ...state, timer }, online.pending === undefined && isLeaving ? withSheetLeft(first) : first);
}

/**
 * Whether a move leaves the lobby without Start: while the room waits for its teams, every move off the teams screen
 * but Back would leave the default teams playing and the phones in the lobby (a jump from the menu, "Start the game
 * again"). Back asks first and closes the room (index.ts); a game left in the lobby elsewhere (an older save) may go
 * back to the teams screen.
 */
function leavesLobby(before: GameState, after: GameState, action: GameAction): boolean {
  return onlineOf(before)?.phase === "lobby" && action.type !== "back" && after.index !== before.index && after.screens[after.index]?.screen !== TEAMS_SCREEN;
}

/** The press of "next" refused while an answer waits for its mark (alone: solo-step.ts `nudge`); the timer just stops. */
function refused(state: GameState, action: GameAction): GameState {
  if (action.type === "next") return { ...state, soloNudge: (state.soloNudge ?? 0) + 1 };
  return { ...state, timer: { ...state.timer, status: "done", leftMs: 0, cueMs: 0 } };
}

/**
 * Start (ARCHITECTURE §3 Teams): a team per phone in the lobby, in the order they joined, in place of the default teams.
 * Today's `addTeam` and `removeTeam` do it, so the game never has no team (`MIN_TEAMS` = 1) and never a fourteenth
 * (`MAX_TEAMS` = 13): all default teams but one go first, then the first phone's team comes, then the last default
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
  // Each team keeps the colour the lobby showed it in, its place's (lobby-model.ts): the player's own draw would give
  // the first team the colour the default team left free, and its hero would change colour at Start.
  const teams = game.teams.map((team, index) => ({ ...team, colour: index % TEAM_COLOURS }));
  const sheets = Object.fromEntries(teams.map((team) => [team.id, EMPTY_SHEET]));
  // The seats removed in the lobby stay removed: the room may not have taken the removal yet.
  return withOnline({ ...game, teams }, { ...online, phase: "play", lobby: [], seats, sheets });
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
  // "New game" of "Start the game again" (Moni 2026-12-16): the player's restart without the online part, from any
  // screen, the lobby too — sync.ts then closes the room and its phones are told; the teams screen offers the choice again.
  if (action.type === "restart" && action.fresh === true) return withOnline(rules.inner(state, action, rules.kinds, rules.quiz), undefined);
  let before = state;
  if (online.phase === "lobby" && action.type === "next" && state.screens[state.index]?.screen === TEAMS_SCREEN) {
    // Nobody joined: Start waits (the default teams would play no phone).
    if (online.lobby.length === 0) return state;
    before = startTeams(state, online, rules);
  }
  const after = rules.inner(before, action, rules.kinds, rules.quiz);
  if (after === before) return before;
  // The refusal's nudge is the lobby's hint (views/lobby-model.ts): "Press Start first".
  if (leavesLobby(before, after, action)) return { ...before, soloNudge: (before.soloNudge ?? 0) + 1 };
  const isMoved = after.index !== before.index;
  const waiting = heldWalk(before, after, action, rules);
  if (waiting !== null) return waiting;
  const isOn = action.type === "next" || action.type === "tick";
  if (isMoved && isOn && (unmarkedTeams(before, rules).length > 0 || isRevealHeld(before, rules))) return refused(before, action);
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
