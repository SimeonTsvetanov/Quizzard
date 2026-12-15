// What the phones should show, read from the host's game (online ARCHITECTURE §6, first paragraph): the session compares
// it after every change with what the room last showed and sends a `show` only on a difference, so a reconnection
// replays nothing. Also the question whose answers the room must freeze now (`lock`). Pure.
import { ASKS_MAX, type Clock, type HostPicture, type PhoneQuestion, type Show, phoneQuestion } from "@simeonts/quizzard-quiz-online-core";
import { type GameState, type SoloQuiz, answersOf } from "@simeonts/quizzard-quiz-player/kit";
import { type Online, onlineOf } from "./model.ts";
import { askedAt } from "./settle.ts";

/** The player's last screen (`PLAYER_SCREENS.final`): the phones say the quiz is over. */
const FINAL_SCREEN = "final";

/**
 * Returns a question of the quiz as a phone sees it: its number in the quiz (all rounds, in order), its text and how it
 * is answered — never its answer (online-core `phoneQuestion`).
 * @param quiz - the quiz
 * @param questionId - the question
 * @returns `null` for a question a phone cannot answer (or one the quiz does not have)
 */
export function phoneQuestionOf(quiz: SoloQuiz, questionId: string): PhoneQuestion | null {
  const placed = quiz.questions.get(questionId);
  if (placed === undefined) return null;
  const no = [...quiz.questions.keys()].indexOf(questionId) + 1;
  return phoneQuestion({ question: placed.question, no, of: quiz.questions.size }, answersOf(placed, quiz));
}

/** The host's timer as the room needs it: none on a screen without one, else running or not with the time left. */
function clockOf(state: GameState): Clock {
  const { timer } = state;
  if (timer.totalMs <= 0) return null;
  return { run: timer.status === "running", leftMs: Math.max(0, Math.round(timer.leftMs)) };
}

/**
 * The other questions the screen on show asks of the phones with the open one (a Golden pyramid's, in their order):
 * those a phone can answer and no team's answers to are final yet.
 */
function moreOf(state: GameState, online: Online, quiz: SoloQuiz, q: string): readonly PhoneQuestion[] {
  const isFinal = (id: string): boolean => Object.values(online.sheets).some((sheet) => sheet.locked?.includes(id) === true);
  const more = askedAt(state, state.index, { quiz }).flatMap((id) => (id === q || isFinal(id) ? [] : (phoneQuestionOf(quiz, id) ?? [])));
  // A built-in screen asks at most ASKS_MAX; a longer hand-written pyramid's last ones are answered on paper (by hand).
  return more.slice(0, ASKS_MAX - 1);
}

/**
 * Returns what the phones of an online game show now: the lobby before Start, the end on the final screen, the open
 * question while the game takes (or stops taking, until the room froze them) its answers — with the screen's other
 * questions in `more` (a Golden pyramid's) —, else "wait".
 * @param state - the game
 * @param quiz - the quiz
 * @returns `null` for a game that is not online
 */
export function showOf(state: GameState, quiz: SoloQuiz): Show | null {
  const online = onlineOf(state);
  if (online === undefined) return null;
  if (online.phase === "lobby") return { at: "lobby" };
  if (state.screens[state.index]?.screen === FINAL_SCREEN) return { at: "end" };
  const q = online.open?.q;
  const isAsked = q !== undefined && (online.phase === "open" || online.phase === "locking");
  const question = isAsked ? phoneQuestionOf(quiz, q) : null;
  if (question === null) return { at: "wait" };
  const more = moreOf(state, online, quiz, question.id);
  return { at: "question", q: question, ...(more.length === 0 ? {} : { more }), clock: clockOf(state) };
}

/** A show as it is compared: where, which question, and the clock (`null` parts = not known, as after a picture). */
export interface ShownKey {
  readonly at: Show["at"];
  readonly q: string | null;
  readonly run: boolean | null;
  readonly leftMs: number | null;
}

/**
 * Returns the key of a show the host sent or is about to send.
 * @param show - the show
 */
export function shownKeyOf(show: Show): ShownKey {
  if (show.at !== "question") return { at: show.at, q: null, run: null, leftMs: null };
  return { at: "question", q: show.q.id, run: show.clock?.run ?? null, leftMs: show.clock?.leftMs ?? null };
}

/**
 * Returns what a room's picture says it shows: the lobby, the question it is open or locked on (with whether its clock
 * runs), the end, or "wait" when it is idle. How much time is left is not in a picture.
 * @param picture - the room's whole picture
 */
export function pictureKeyOf(picture: HostPicture): ShownKey {
  switch (picture.state) {
    case "lobby":
      return { at: "lobby", q: null, run: null, leftMs: null };
    case "ended":
      return { at: "end", q: null, run: null, leftMs: null };
    case "open":
      return { at: "question", q: picture.open?.q ?? null, run: (picture.open?.ends ?? null) !== null, leftMs: null };
    case "locked":
      return { at: "question", q: picture.frozen?.q ?? null, run: null, leftMs: null };
    case "idle":
    default:
      return { at: "wait", q: null, run: null, leftMs: null };
  }
}

/**
 * Whether a show needs no new frame: the same place and question, and a clock that only ran down since — a running
 * timer changes every tick, but the room counts down by itself. A clock that ran up (the host started it again), was
 * paused or started, or a paused one set to another time, is a change. A part that is not known matches anything.
 * @param shown - what the room shows (sent, or read from its picture)
 * @param now - what the game shows now
 */
export function isSameShown(shown: ShownKey, now: ShownKey): boolean {
  if (shown.at !== now.at || shown.q !== now.q) return false;
  if (shown.run === null || now.run === null) return true;
  if (shown.run !== now.run) return false;
  if (shown.leftMs === null || now.leftMs === null) return true;
  return now.run ? now.leftMs <= shown.leftMs : now.leftMs === shown.leftMs;
}

/**
 * Returns the question whose answers the room must freeze now: the one the phones answered, once the game stopped
 * taking answers to it (a move off it is held, or its time is up) and before the frozen answers arrived.
 * @param state - the game
 * @returns `null` when nothing is to be frozen
 */
export function lockOf(state: GameState): string | null {
  const online = onlineOf(state);
  return online?.phase === "locking" && online.open !== undefined ? online.open.q : null;
}
