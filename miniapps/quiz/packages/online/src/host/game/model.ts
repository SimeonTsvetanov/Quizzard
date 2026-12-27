// The online game as data (online ARCHITECTURE §3): the `Online` part of a game played with phones — the room, the
// lobby, which seat plays which team and one solo sheet per team — and the two moves every rule here is built on:
// `asTeam` (the game as that one team would play it alone) and `fold` (that team's sheet and points put back). Pure.
import type { FrozenSet, HostDown, Lang } from "@simeonts/quizzard-quiz-online-core";
import { type GameAction, type GameState, type Solo, type SoloQuiz, type Step, type screenKinds, withSolo } from "@simeonts/quizzard-quiz-player/kit";

/** The screen kinds the reducer reads (the player's `Registry<ScreenKind>`). */
export type Kinds = typeof screenKinds;

/**
 * Where the online game is: `lobby` (phones join, no teams made yet), `play` (teams made, no question asked of the
 * phones yet), `open` (a question takes answers), `locking` (it stopped taking them; the room's frozen set is awaited)
 * and `revealed` (the last question's answers are in).
 */
/** How many team colours the heroes have (the player's `TEAM_COLOUR_COUNT`): a team's colour is its place among them. */
export const TEAM_COLOURS = 13;

export type Phase = "lobby" | "play" | "open" | "locking" | "revealed";

/** A phone that joined before Start: its seat in the room, its team's name and hero. */
export interface LobbySeat {
  readonly seat: number;
  readonly name: string;
  readonly hero: string;
}

/** The question the phones answer: its id and the teams that have answered — never what they wrote. */
export interface OpenQuestion {
  readonly q: string;
  readonly answered: readonly string[];
  /**
   * The other questions its screen asked of the phones when it opened (a Golden pyramid's), in their order; left out =
   * none. Fixed for the opening: a question leaves only once the room froze its answers — never because the time ran out
   * on the host's device, which makes every team's answer final here before the room has frozen any (settle.ts).
   */
  readonly more?: readonly string[];
}

/**
 * The answer sheet of the round being asked, or of the one just left (docs/online/EARLIER-ANSWERS.md): while it is live a
 * team may answer or change any question of the round already asked, and a question's own clock ends nothing. Only a game
 * whose room can keep a sheet, with the feature on, has one; a round keeps the way it was begun.
 */
export interface RoundSheet {
  /** Its name in the frames: a new one each time a sheet is begun, so nothing of an earlier play of the round counts. */
  readonly key: string;
  readonly round: string;
  /** Its screen asks the whole round at once (a Golden pyramid's): its clock is the round's, and ends it. */
  readonly whole?: true;
  /** The questions asked of the phones so far, in the order they were first asked. */
  readonly asked: readonly string[];
  /** Question → seat → the running number of the answer this device holds, for the receipts. */
  readonly have: Readonly<Record<string, Readonly<Record<number, number>>>>;
  /** The host is leaving the round's questions: the lock being waited for is the round's last. */
  readonly leaving?: true;
  /** The round's questions were left and its answers are here: nothing is taken any more. */
  readonly shut?: true;
}

/** The online part of a game (narrows `GameState.online`); only this package writes it. */
export interface Online {
  readonly v: 1;
  readonly pin: string;
  readonly joinUrl: string;
  readonly lang: Lang;
  /** Whether the host's socket is connected; it reads `away` after a reload until the room answers. */
  readonly link: "on" | "away";
  readonly phase: Phase;
  /** The teams before Start, in the order they joined. */
  readonly lobby: readonly LobbySeat[];
  /** Team id → seat; a team the host added himself has none. */
  readonly seats: Readonly<Record<string, number>>;
  /** Team id → its answers, marks, final answers, rounds kept by hand and rounds closed: a solo game's sheet. */
  readonly sheets: Readonly<Record<string, Solo>>;
  /** The question asked of the phones, from its open screen until the room's frozen answers arrive. */
  readonly open?: OpenQuestion;
  /** The host's move that waits for the room's frozen answers. */
  readonly pending?: GameAction;
  /** The sheets of the teams the last `mark` changed, as they were before it: one level of Undo. */
  readonly undo?: Readonly<Record<string, Solo>>;
  /** What that mark was, for Undo's label („Отмени „Буш“ ✓“): kept and dropped with `undo`. */
  readonly lastMark?: LastMarked;
  /**
   * The seats whose team the host removed — in the lobby or after Start: the room is told until it no longer lists them,
   * and their news is no longer taken (a seat the room still lists as in never comes back as a team). Saved.
   */
  readonly removed?: readonly number[];
  /** The rounds that begin now keep a sheet: the feature is on and the room can (its picture said so). */
  readonly earlier?: true;
  readonly sheet?: RoundSheet;
  /** The round that was being asked without a sheet when {@link Online.earlier} came on: it ends the way it was begun. */
  readonly sheetless?: string;
  /** How many sheets were begun: the next one's key. Kept by "Start the game again", so a key is never used twice. */
  readonly sheetNo?: number;
}

/** The host's last mark as Undo names it: the question, the row's answer as shown ("" = no answer) and ✓ or ✗. */
export interface LastMarked {
  readonly q: string;
  readonly text: string;
  readonly right: boolean;
}

/** The room's frozen answers by seat (online-core `HostDown` `answers`). */
export type FrozenAnswers = Extract<HostDown, { t: "answers" }>["by"];

/** What happens to an online game that is not a player's move: the room's news and the host's online-only choices. */
export type OnlineAction =
  | { readonly type: "opened"; readonly pin: string; readonly joinUrl: string; readonly lang: Lang }
  | { readonly type: "seat"; readonly seat: number; readonly name: string; readonly hero: string; readonly state: "in" | "away" | "gone" }
  | { readonly type: "answered"; readonly q: string; readonly seat: number }
  | { readonly type: "frozen"; readonly q: string; readonly by: FrozenAnswers }
  /** A round's whole sheet as the room froze it (a set with its `round`). */
  | { readonly type: "gathered"; readonly set: FrozenSet }
  /**
   * Marks a group of teams' answers to `q` — on the question's reveal or on its round's score screen — in one step, one
   * Undo: one answer of a list by `item`, or by each team's own place in `slots` (a Golden pyramid's row: the same text,
   * written in different places); `text` names the row for Undo's label.
   */
  | { readonly type: "mark"; readonly q: string; readonly teams: readonly string[]; readonly right: boolean; readonly item?: number; readonly slots?: Readonly<Record<string, number>>; readonly text?: string }
  | { readonly type: "undoMark" }
  /** The host renames a team in the lobby (the room renames its seat; a blank name is no change). */
  | { readonly type: "lobbyName"; readonly seat: number; readonly name: string }
  /** The host removes a team from the lobby: the room removes its seat and tells its phone. */
  | { readonly type: "lobbyRemove"; readonly seat: number }
  /** `earlier`: whether the rounds that begin now keep a sheet; left out = not said. */
  | { readonly type: "link"; readonly link: "on" | "away"; readonly earlier?: boolean }
  /** "Play on with points by hand" (SPEC O8): the online part is dropped, the game goes on as today's. */
  | { readonly type: "byHand" }
  /** The room is closed: the online part ends as with `byHand`. */
  | { readonly type: "closed" };

/** What the online rules need besides the game: the player's own reducer, the quiz and the screen kinds. */
export interface OnlineRules {
  /** The reducer the extension wraps (`PlayerExtension.step`'s argument). */
  readonly inner: Step;
  readonly quiz: SoloQuiz;
  /** Left out = the player's own. */
  readonly kinds?: Kinds | undefined;
}

/** A sheet with nothing in it. */
export const EMPTY_SHEET: Solo = { answers: {}, marks: {} };

/**
 * Returns the online part of a game, if it is played online.
 * @param state - the game
 */
export function onlineOf(state: GameState): Online | undefined {
  // Because only this package writes `online`, and saved.ts checks what storage gives back before it does.
  return state.online as Online | undefined;
}

/**
 * Returns the game with another online part; `undefined` takes the key out (a game on this device only).
 * @param state - the game; never changed
 * @param online - the new online part
 */
export function withOnline(state: GameState, online: Online | undefined): GameState {
  if (online !== undefined) return { ...state, online };
  // A fresh copy, so taking the key out of it leaves the given state as it was.
  const rest: { -readonly [K in keyof GameState]: GameState[K] } = { ...state };
  delete rest.online;
  return rest;
}

/**
 * Returns a team's sheet; an empty one for a team without.
 * @param online - the online part
 * @param teamId - the team
 */
export function sheetOf(online: Pick<Online, "sheets">, teamId: string): Solo {
  return Object.hasOwn(online.sheets, teamId) ? (online.sheets[teamId] ?? EMPTY_SHEET) : EMPTY_SHEET;
}

/**
 * Returns the game as one team would play it alone: only that team, its sheet as `solo`, no online part — so
 * `isSolo` is true and the solo moves run on it unchanged. The points of every team stay; the solo code reads and
 * writes only the one team's.
 * @param state - an online game
 * @param teamId - the team
 * @throws {@link Error} when the game has no such team (a caller's bug)
 */
export function asTeam(state: GameState, teamId: string): GameState {
  const team = state.teams.find((candidate) => candidate.id === teamId);
  if (team === undefined) throw new Error(`asTeam: no team "${teamId}"`);
  const online = onlineOf(state);
  return withSolo(withOnline({ ...state, teams: [team] }, undefined), online === undefined ? undefined : sheetOf(online, teamId));
}

/**
 * Returns the online game with what one team's game alone made: its sheet (`alone.solo`) and its points, round by
 * round. Nothing else of `alone` is read.
 * @param state - the online game
 * @param teamId - the team
 * @param alone - {@link asTeam}'s game after the solo moves
 */
export function fold(state: GameState, teamId: string, alone: GameState): GameState {
  const online = onlineOf(state);
  if (online === undefined) return state;
  let scores = state.scores;
  for (const [roundId, points] of Object.entries(alone.scores)) {
    const value = Object.hasOwn(points, teamId) ? points[teamId] : undefined;
    if (value !== undefined && scores[roundId]?.[teamId] !== value) scores = { ...scores, [roundId]: { ...scores[roundId], [teamId]: value } };
  }
  return withOnline({ ...state, scores }, { ...online, sheets: { ...online.sheets, [teamId]: alone.solo ?? EMPTY_SHEET } });
}

/**
 * Returns the online game with one team's sheet replaced.
 * @param state - the online game
 * @param online - its online part
 * @param teamId - the team
 * @param sheet - the new sheet
 */
export function withSheet(state: GameState, online: Online, teamId: string, sheet: Solo): GameState {
  return withOnline(state, { ...online, sheets: { ...online.sheets, [teamId]: sheet } });
}

/**
 * Returns the online part without the given optional keys.
 * @param online - the online part
 * @param keys - the keys to leave out
 */
export function without(online: Online, ...keys: readonly ("open" | "pending" | "undo" | "removed" | "earlier" | "sheet" | "sheetless")[]): Online {
  const rest: { -readonly [K in keyof Online]: Online[K] } = { ...online };
  if (keys.includes("open")) delete rest.open;
  if (keys.includes("pending")) delete rest.pending;
  if (keys.includes("undo")) {
    delete rest.undo;
    delete rest.lastMark;
  }
  if (keys.includes("removed")) delete rest.removed;
  if (keys.includes("earlier")) delete rest.earlier;
  if (keys.includes("sheet")) delete rest.sheet;
  if (keys.includes("sheetless")) delete rest.sheetless;
  return rest;
}
