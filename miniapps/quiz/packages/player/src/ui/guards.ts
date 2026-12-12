// The moves that lose something pass through here before they are made: removing a team that has
// points asks first, with the numbers (and so does "Play alone" for the teams it removes, and a team added to a game
// played alone for the answers not scored yet); starting
// the game again asks when there are points to clear and can be undone for a few seconds either way;
// skipping the tiebreak questions and a jump from the menu can be undone; ✕ asks before it leaves a game in progress.
// Every other move goes straight on.
import { roundIds, roundScore, total } from "../game/scores.ts";
import { type GameAction, type GameState, isSolo } from "../game/state.ts";
import type { PlayEnv } from "../views/context.ts";
import { confirmDialog } from "./confirm.ts";
import type { UndoStrip } from "./undo.ts";

/** What the guards need from the player. */
export interface GuardOptions {
  readonly root: HTMLElement;
  readonly env: PlayEnv;
  readonly undo: UndoStrip;
  readonly getState: () => GameState;
  /** Makes a move (the reducer, storage, the audience window, the screen). */
  readonly move: (action: GameAction) => void;
  /** Puts a whole game back (Undo). */
  readonly replace: (state: GameState) => void;
}

/** A guard: `true` = it took the action (asked, or made the move itself). */
type Guard = (options: GuardOptions, action: GameAction) => boolean;

/** The points every team has in all, and how many teams have any. */
export function pointsAtStake(state: GameState): { readonly points: number; readonly teams: number } {
  const totals = state.teams.map((team) => total(state, team.id));
  return { points: totals.reduce((sum, value) => sum + value, 0), teams: totals.filter((value) => value > 0).length };
}

const removeTeam: Guard = (options, action) => {
  if (action.type !== "removeTeam") return false;
  const { env, root, getState, move } = options;
  const state = getState();
  const team = state.teams.find((candidate) => candidate.id === action.teamId);
  const points = team ? total(state, team.id) : 0;
  if (!team || points <= 0) return false; // nothing to lose: removed at once
  const rounds = roundIds(state).filter((roundId) => roundScore(state, roundId, team.id) > 0).length;
  void confirmDialog({
    root,
    title: env.t("confirm.removeTeamTitle", { team: team.name }),
    text: env.t("confirm.removeTeamText", { count: Math.max(1, rounds), points: env.labels.points(points) }),
    confirm: env.t("confirm.remove"),
    cancel: env.t("confirm.cancel"),
  }).then((isConfirmed) => { if (isConfirmed) move(action); });
  return true;
};

/** "Play alone" asks as removing a team does: only when a team it removes has points (S1); else it plays at once. */
const playAlone: Guard = (options, action) => {
  if (action.type !== "playAlone") return false;
  const { env, root, getState, move } = options;
  const state = getState();
  const others = state.teams.slice(1);
  const points = pointsAtStake({ ...state, teams: others }).points;
  if (points <= 0) return false;
  void confirmDialog({
    root,
    title: env.t("solo.aloneTitle"),
    text: env.t("solo.aloneText", { count: others.length, points: env.labels.points(points) }),
    confirm: env.t("solo.alone"),
    cancel: env.t("confirm.cancel"),
  }).then((isConfirmed) => { if (isConfirmed) move(action); });
  return true;
};

const restart: Guard = (options, action) => {
  if (action.type !== "restart") return false;
  const { env, root, undo, getState, move, replace } = options;
  const before = getState();
  const stake = pointsAtStake(before);
  const run = (): void => {
    move(action);
    if (getState() !== before) undo.offer(env.t(stake.points > 0 ? "undo.cleared" : "undo.restarted"), () => { replace(before); });
  };
  if (stake.points <= 0) {
    run();
    return true;
  }
  void confirmDialog({
    root,
    title: env.t("confirm.restartTitle"),
    text: env.t("confirm.restartText", { count: stake.teams, points: env.labels.points(stake.points) }),
    confirm: env.t("confirm.restart"),
    cancel: env.t("confirm.cancel"),
  }).then((isConfirmed) => { if (isConfirmed) run(); });
  return true;
};

/** Skipping the tiebreak questions moves on at once; one Undo brings back the game as it was (the marks, the screen). */
const shootSkip: Guard = (options, action) => {
  if (action.type !== "shootSkip" || !action.value) return false;
  const { env, undo, getState, move, replace } = options;
  const before = getState();
  move(action);
  if (getState() !== before) undo.offer(env.t("shootout.skipped"), () => { replace(before); });
  return true;
};

/**
 * E-12: a team added to a game played alone makes it a game of teams, and the answers of the rounds not scored yet are
 * dropped (SOLO-SPEC S1: the points so far stay) — asked first when there are any; else the team is added at once.
 */
const addTeam: Guard = (options, action) => {
  if (action.type !== "addTeam") return false;
  const { env, root, getState, move } = options;
  const state = getState();
  const answers = state.solo?.answers ?? {};
  const teamId = state.teams[0]?.id ?? "";
  const open = env.file.quiz.rounds.filter((round) => state.scores[round.id]?.[teamId] === undefined).flatMap((round) => round.questions).filter((question) => Object.hasOwn(answers, question.id)).length;
  if (!isSolo(state) || open === 0) return false;
  void confirmDialog({ root, title: env.t("solo.joinTitle"), text: env.t("solo.joinText", { count: open }), confirm: env.t("teams.add"), cancel: env.t("confirm.cancel") })
    .then((isConfirmed) => { if (isConfirmed) move(action); });
  return true;
};

/**
 * A jump from the menu moves at once and offers "Back to where I was" (D-10: a wrong tile lost the place). Back puts the
 * whole game back while nothing happened since (a jump past a round played alone settles its points); else it jumps back.
 * @returns the screen the jump went to when it made the offer, else `null`
 */
function jump(options: GuardOptions, index: number): number | null {
  const { env, undo, getState, move, replace } = options;
  const before = getState();
  move({ type: "jump", index });
  const after = getState();
  if (after.index === before.index) return null;
  undo.offer(env.t("undo.jumped"), () => { if (getState() === after) replace(before); else move({ type: "jump", index: before.index }); }, env.t("undo.back"));
  return after.index;
}

const GUARDS: readonly Guard[] = [removeTeam, playAlone, addTeam, restart, shootSkip];

/**
 * D-10: whether to leave the game — in the middle of one it asks first (Cancel has the focus), and the text says whether
 * Play continues the game or, for a sample quiz, starts it again. On the first screen and on the final result: yes at once.
 * @param options - where, the words and the game
 * @param isLost - the game is not kept once left (a sample quiz)
 * @returns `true` to leave
 */
export function confirmLeave({ root, env, getState }: Pick<GuardOptions, "root" | "env" | "getState">, isLost: boolean): Promise<boolean> {
  if (!isUnderWay(getState())) return Promise.resolve(true);
  return confirmDialog({ root, title: env.t("confirm.exitTitle"), text: env.t(isLost ? "confirm.exitLost" : "confirm.exitKept"), confirm: env.t("confirm.exit"), cancel: env.t("confirm.cancel"), isMild: !isLost });
}

/**
 * D-10: ✕ leaves the game once {@link confirmLeave} says so.
 * @param options - where, the words and the game
 * @param leave - leaves the player
 * @param isLost - the game is not kept once left (a sample quiz)
 */
export function askToLeave(options: Pick<GuardOptions, "root" | "env" | "getState">, leave: () => void, isLost: boolean): void {
  if (isUnderWay(options.getState())) void confirmLeave(options, isLost).then((isConfirmed) => { if (isConfirmed) leave(); });
  else leave(); // at once: nothing waits for a dialog
}

/** Whether a game is under way: past its first screen and not yet on the final result. */
function isUnderWay({ index, screens }: GameState): boolean {
  return index > 0 && index < screens.length - 1;
}

/**
 * D-10, the browser's or the phone's Back in a game (the app's history, not the exported page's): like the shell's layers,
 * it closes the player's open dialog first (the menu, the scores, a question) and stays; else it asks like ✕.
 * @param options - where, the words and the game
 * @param closeOverlay - closes the menu or the scores when one is open; `true` when it did
 * @param isLost - the game is not kept once left (a sample quiz)
 * @returns `true` to leave
 */
export function leaveByBack(options: Pick<GuardOptions, "root" | "env" | "getState">, closeOverlay: () => boolean, isLost: boolean): Promise<boolean> {
  if (closeOverlay()) return Promise.resolve(false);
  const open = options.root.querySelector<HTMLDialogElement>("dialog[open]");
  if (open !== null) {
    open.close();
    return Promise.resolve(false);
  }
  return confirmLeave(options, isLost);
}

/**
 * Wraps the player's `dispatch`: a move that loses something asks first or offers Undo.
 * @param options - the player's parts
 * @returns the dispatch the bar, the keys, the menu and the views use
 */
export function guarded(options: GuardOptions): (action: GameAction) => void {
  let jumpedTo: number | null = null;
  return (action) => {
    if (action.type === "jump") {
      jumpedTo = jump(options, action.index);
      return;
    }
    const isGuarded = GUARDS.some((guard) => guard(options, action));
    if (!isGuarded) options.move(action);
    // "Back to where I was" goes once the game moves on from where the jump went: it would stand over another screen.
    if (jumpedTo === null || (!isGuarded && options.getState().index === jumpedTo)) return;
    if (!isGuarded) options.undo.clear();
    jumpedTo = null;
  };
}
