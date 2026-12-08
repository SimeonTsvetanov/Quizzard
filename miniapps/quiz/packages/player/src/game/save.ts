// The saved game (AC9: a reload continues): the part of the state that changes while playing. The
// list of screens is not saved — it is built again from the quiz, and what was saved is fitted to
// it, so a quiz that was edited between two sessions in the app still opens (the position is kept
// inside the list, scores of rounds and teams that are gone are dropped, so are a solo game's answers
// of questions that are gone). Read with a hand check: the stored value may be anything.
import { MAX_TEAMS, MIN_TEAMS, clamp, cut, isAnswerable, normalizeNumber } from "@simeonts/quizzard-quiz-core/play";
import { type TeamDraft, castTeams } from "./cast.ts";
import { roundIds } from "./scores.ts";
import { fitsMode, shootoutAnswers } from "./shootout.ts";
import { type SoloQuiz, cleanGiven, withSolo } from "./solo.ts";
import { withLocks, withSoloPoints } from "./solo-step.ts";
import { MAX_SCORE, TEAM_NAME_MAX, type GameScreen, type GameState, type ShootMark, type Shootout, type Solo, type Team, type Timer, type TimerStatus, freshTimer } from "./state.ts";

/** The version of the saved game's shape. */
export const SAVE_VERSION = 1;

/** What is stored between sessions. */
export interface SavedGame {
  readonly v: typeof SAVE_VERSION;
  readonly index: number;
  readonly step: number;
  readonly teams: readonly Team[];
  readonly nextTeam: number;
  readonly scores: GameState["scores"];
  readonly bonus: GameState["bonus"];
  readonly winner: string | null;
  readonly auto: boolean;
  /** The time-up sound is on; left out by games saved before it existed (= off). */
  readonly sound?: boolean;
  /** The language the host picked; left out = the quiz's own. */
  readonly lang?: string;
  /**
   * The heroes are on; left out = off. Before 0.44.0 this key was `false` for off and left out for on — by default or by
   * the host's choice, which cannot be told apart — so a game saved then reads as off, once (H-15, DECISIONS 2026-12-01).
   */
  readonly heroes?: true;
  /** The tiebreak questions' marks; left out when there are none (also by games saved before them). */
  readonly shootout?: Shootout;
  /** A solo game's answers and marks; left out when there are none (also by games saved before them). */
  readonly solo?: Solo;
  readonly timer: Timer;
}

/** A clock does not run while the page is closed: a running timer is saved paused, a cue as "time is up". */
const RESTING: Readonly<Record<TimerStatus, TimerStatus>> = { idle: "idle", running: "paused", paused: "paused", done: "done", cue: "done" };

/**
 * The timer as it is after a reload.
 * @param timer - the timer of the running game
 */
export function restingTimer(timer: Timer): Timer {
  return { ...timer, status: RESTING[timer.status], cueMs: 0 };
}

/**
 * The part of a game that is saved.
 * @param state - the game
 */
export function toSaved(state: GameState): SavedGame {
  const { index, step, teams, nextTeam, scores, bonus, winner, auto } = state;
  return { v: SAVE_VERSION, index, step, teams, nextTeam, scores, bonus, winner, auto, ...(state.sound === true ? { sound: true } : {}), ...(state.lang === undefined ? {} : { lang: state.lang }), ...(state.heroes === true ? { heroes: true } : {}), ...(state.shootout === undefined ? {} : { shootout: state.shootout }), ...(state.solo === undefined ? {} : { solo: state.solo }), timer: restingTimer(state.timer) };
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function whole(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === "number" && Number.isInteger(value) ? clamp(value, min, max) : fallback;
}

/** One saved team; its hero and colour are taken as they come and checked by castTeams(). */
function readTeam(entry: unknown): TeamDraft | null {
  if (!isRecord(entry) || typeof entry["id"] !== "string" || entry["id"] === "" || typeof entry["name"] !== "string") return null;
  const { hero, colour } = entry;
  return { id: entry["id"], name: cut(entry["name"], TEAM_NAME_MAX), ...(typeof hero === "string" ? { hero } : {}), ...(typeof colour === "number" ? { colour } : {}) };
}

/** The saved teams with a hero and a distinct colour each (a game saved before heroes gets them by team order). */
function readTeams(value: unknown): readonly Team[] | null {
  if (!Array.isArray(value) || value.length < MIN_TEAMS || value.length > MAX_TEAMS) return null;
  const teams: TeamDraft[] = [];
  for (const entry of value) {
    const team = readTeam(entry);
    if (team === null) return null;
    teams.push(team);
  }
  return new Set(teams.map((team) => team.id)).size === teams.length ? castTeams(teams) : null;
}

/** The points of known teams only, each inside 0–999. */
function readPoints(value: unknown, teamIds: ReadonlySet<string>): Readonly<Record<string, number>> {
  if (!isRecord(value)) return {};
  const entries = Object.entries(value).flatMap(([teamId, points]) => (teamIds.has(teamId) && typeof points === "number" && Number.isFinite(points) ? [[teamId, clamp(points, 0, MAX_SCORE)] as const] : []));
  return Object.fromEntries(entries);
}

function readScores(value: unknown, rounds: readonly string[], teamIds: ReadonlySet<string>): GameState["scores"] {
  if (!isRecord(value)) return {};
  return Object.fromEntries(rounds.flatMap((roundId) => (isRecord(value[roundId]) ? [[roundId, readPoints(value[roundId], teamIds)] as const] : [])));
}

/** One tiebreak question's saved marks: known teams only, each mark of the question's mode. */
function readMarks(value: unknown, screen: GameScreen, teamIds: ReadonlySet<string>): Readonly<Record<string, ShootMark>> {
  if (!isRecord(value)) return {};
  return Object.fromEntries(Object.entries(value).flatMap(([teamId, mark]) => (teamIds.has(teamId) && fitsMode(screen, mark) ? [[teamId, typeof mark === "number" ? normalizeNumber(mark) : mark] as const] : [])));
}

/**
 * The saved shootout fitted to the game: marks of the tiebreak questions it plays and of known teams;
 * `skipped` only when exactly `true`. Nothing (the key left out) when nothing is left.
 */
function readShootout(value: unknown, fresh: GameState, teamIds: ReadonlySet<string>): { readonly shootout?: Shootout } {
  if (!isRecord(value)) return {};
  const saved = isRecord(value["marks"]) ? value["marks"] : {};
  const marks = Object.fromEntries(shootoutAnswers(fresh).flatMap((screen) => {
    const questionId = screen.questionId ?? "";
    const teams = readMarks(saved[questionId], screen, teamIds);
    return Object.keys(teams).length > 0 ? [[questionId, teams] as const] : [];
  }));
  const isSkipped = value["skipped"] === true;
  return Object.keys(marks).length > 0 || isSkipped ? { shootout: { marks, ...(isSkipped ? { skipped: true } : {}) } } : {};
}

/** Entries of a saved record whose key and value pass `keep`; nothing when it is no record. */
function entriesOf<T>(value: unknown, keep: (key: string, entry: unknown) => T | null | undefined): Readonly<Record<string, T>> {
  if (!isRecord(value)) return {};
  return Object.fromEntries(Object.entries(value).flatMap(([key, entry]) => {
    const kept = keep(key, entry);
    return kept === null || kept === undefined ? [] : [[key, kept] as const];
  }));
}

/** The strings of a saved list that `keep` takes, once each; none when it is no list. */
function idsOf(value: unknown, keep: (id: string) => boolean): readonly string[] {
  return Array.isArray(value) ? [...new Set(value.filter((id): id is string => typeof id === "string" && keep(id)))] : [];
}

/**
 * A solo game's saved answers, marks, final answers and rounds kept by hand fitted to the game: only with one team,
 * only of answerable questions and of the rounds it plays, each answer of its question's shape (a quiz edited since may
 * have changed it); a save without a list has none. A question whose time had run out is final. Nothing without the quiz.
 */
function readSolo(value: unknown, game: GameState, quiz: SoloQuiz | undefined): GameState {
  if (quiz === undefined || game.teams.length !== 1 || !isRecord(value)) return game;
  const played = new Set(roundIds(game));
  const questionOf = (id: string) => {
    const placed = quiz.questions.get(id);
    return placed && played.has(placed.round.id) && isAnswerable(placed.question) ? placed.question : undefined;
  };
  const answers = entriesOf(value["answers"], (id, given) => {
    const question = questionOf(id);
    return question && cleanGiven(question, given);
  });
  const marks = entriesOf(value["marks"], (id, mark) => (typeof mark === "boolean" && questionOf(id) ? mark : null));
  const solo = { answers, marks, locked: idsOf(value["locked"], (id) => questionOf(id) !== undefined), byHand: idsOf(value["byHand"], (id) => played.has(id)) };
  return withSoloPoints(withLocks(withSolo(game, solo), game.index, quiz), quiz);
}

const STATUSES: readonly string[] = ["idle", "running", "paused", "done", "cue"];

/** The saved timer when it belongs to the screen (same length), else that screen's fresh one. */
function readTimer(value: unknown, fresh: Timer): Timer {
  if (!isRecord(value) || value["totalMs"] !== fresh.totalMs || fresh.totalMs === 0) return fresh;
  const status = STATUSES.find((name) => name === value["status"]) as TimerStatus | undefined;
  const leftMs = value["leftMs"];
  if (status === undefined || typeof leftMs !== "number" || !Number.isFinite(leftMs)) return fresh;
  return restingTimer({ status, totalMs: fresh.totalMs, leftMs: clamp(leftMs, 0, fresh.totalMs), cueMs: 0 });
}

/**
 * A new game with a saved one put into it.
 * @param fresh - the game just built from the quiz
 * @param saved - what storage gave back; anything
 * @param quiz - the quiz as the solo moves read it; left out = a solo game's answers are not read
 * @returns the game to continue; `fresh` itself when the saved value is not a game of this version
 */
export function restore(fresh: GameState, saved: unknown, quiz?: SoloQuiz): GameState {
  if (!isRecord(saved) || saved["v"] !== SAVE_VERSION) return fresh;
  const teams = readTeams(saved["teams"]);
  if (teams === null) return fresh;
  const teamIds = new Set(teams.map((team) => team.id));
  const index = whole(saved["index"], 0, fresh.screens.length - 1, 0);
  const screen = fresh.screens[index];
  const winner = saved["winner"];
  // The switch is the saved game's own: a new game's (this device's last choice, H-15) never carries over to it.
  const base: { -readonly [K in keyof GameState]: GameState[K] } = { ...fresh };
  delete base.heroes;
  delete base.solo;
  delete base.soloNudge;
  const game: GameState = {
    ...base,
    index,
    step: whole(saved["step"], 0, screen?.steps ?? 0, 0),
    teams,
    nextTeam: whole(saved["nextTeam"], teams.length + 1, Number.MAX_SAFE_INTEGER, teams.length + 1),
    scores: readScores(saved["scores"], roundIds(fresh), teamIds),
    bonus: readPoints(saved["bonus"], teamIds),
    winner: typeof winner === "string" && teamIds.has(winner) ? winner : null,
    auto: saved["auto"] !== false,
    ...(saved["sound"] === true ? { sound: true } : {}),
    ...(typeof saved["lang"] === "string" ? { lang: saved["lang"] } : {}),
    ...(saved["heroes"] === true ? { heroes: true } : {}),
    ...readShootout(saved["shootout"], fresh, teamIds),
    timer: readTimer(saved["timer"], freshTimer(screen?.seconds ?? 0)),
  };
  return readSolo(saved["solo"], game, quiz);
}
