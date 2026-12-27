// What the phones should show, read from the host's game (online ARCHITECTURE §6, first paragraph): the session compares
// it after every change with what the room last showed and sends a `show` only on a difference, so a reconnection
// replays nothing. Every screen of the stage has its show (Moni 2026-12-16: a team may play away from the big screen):
// a round's opening, "Answers", each answer, a task, the round's points, the leaderboard, a break, the black screen, the
// tiebreak and the podium. Also the question whose answers the room must freeze now (`lock`). Pure.
import { ASKS_MAX, type Clock, type HostPicture, type PhoneHead, type PhoneQuestion, type PhoneRound, type PhoneStanding, ROUND_KIND_MAX, ROUND_NAME_MAX, ROUND_RULES_MAX, type Show, cutText, phoneHead, phoneQuestion, rightText } from "@simeonts/quizzard-quiz-online-core";
import { type GameState, type PlacedQuestion, type SoloQuiz, type Standing, answersOf, finalStandingsOf, leaders, roundIds, standings } from "@simeonts/quizzard-quiz-player/kit";
import { type Online, onlineOf } from "./model.ts";
import type { ResultLabels } from "./results.ts";

/** The player's screens a phone mirrors, by the stage's screen kind (core round kinds, the player's own). */
const SCREENS = {
  final: "final",
  tie: "tie",
  rules: "rules",
  question: "question",
  answers: "answers",
  answer: "answer",
  code: "code",
  score: "score",
  tally: "tally",
  board: "board",
  shootout: "shootout",
  shootoutQuestion: "shootout-question",
  shootoutAnswer: "shootout-answer",
} as const;

/** "True", "False" and the number format, when the session has them; the answer screen's right answer needs them. */
export interface ShowWords {
  readonly labels?: ResultLabels | undefined;
}

/**
 * A question's place as a phone says it ("Question 3 of 8"): its number in its own round and how many the round has — the
 * numbers the big screen shows (Moni 2026-12-17). The results keep the number in the quiz (results.ts), which says which
 * round's points screen lists them.
 */
function placeOf(placed: PlacedQuestion): { readonly no: number; readonly of: number } {
  const { questions } = placed.round;
  const no = Math.max(1, questions.findIndex((question) => question.id === placed.question.id) + 1);
  return { no, of: Math.max(no, questions.length) };
}

/**
 * Returns a question of the quiz as a phone sees it: its number in its round, its text and how it is answered — never
 * its answer (online-core `phoneQuestion`).
 * @param quiz - the quiz
 * @param questionId - the question
 * @returns `null` for a question a phone cannot answer (or one the quiz does not have)
 */
export function phoneQuestionOf(quiz: SoloQuiz, questionId: string): PhoneQuestion | null {
  const placed = quiz.questions.get(questionId);
  if (placed === undefined) return null;
  return phoneQuestion({ question: placed.question, ...placeOf(placed) }, answersOf(placed, quiz));
}

/** A question's head as the phones show it around the questions; `null` for one the quiz does not have. */
function headOf(quiz: SoloQuiz, questionId: string | undefined): PhoneHead | null {
  const placed = questionId === undefined ? undefined : quiz.questions.get(questionId);
  if (placed === undefined) return null;
  return phoneHead({ question: placed.question, ...placeOf(placed) });
}

/** The host's timer as the room needs it: none on a screen without one, else running or not with the time left. */
function clockOf(state: GameState): Clock {
  const { timer } = state;
  if (timer.totalMs <= 0) return null;
  return { run: timer.status === "running", leftMs: Math.max(0, Math.round(timer.leftMs)) };
}

/** Whether the question's time stands still by the host's hand: paused, or covered by the black screen or a break. */
const isPaused = (state: GameState): boolean => state.timer.status === "paused" || state.curtain !== null;

/**
 * The other questions the phones are asked with the open one (a Golden pyramid's, in their order): the questions of this
 * opening (`OpenQuestion.more`) a phone can answer. They are the same from the opening until the room froze them, never
 * read off the teams' sheets: a show that named fewer would make the room hold — and freeze — the answers to fewer, and
 * the time running out on this device makes every team's answer final in its sheet before the room has frozen any (it
 * once left only the first question on show, and the room froze only that one: Moni's game of 2026-12-25).
 */
function moreOf(online: Online, quiz: SoloQuiz): readonly PhoneQuestion[] {
  const more = (online.open?.more ?? []).flatMap((id) => phoneQuestionOf(quiz, id) ?? []);
  // A built-in screen asks at most ASKS_MAX; a longer hand-written pyramid's last ones are answered on paper (by hand).
  return more.slice(0, ASKS_MAX - 1);
}

/** A round of the game as a phone shows it: its place among the rounds that give points, name, kind, rules, questions. */
function roundOf(state: GameState, quiz: SoloQuiz, roundId: string | undefined): PhoneRound | null {
  const round = roundId === undefined ? undefined : quiz.rounds.get(roundId);
  const ids = roundIds(state);
  const at = roundId === undefined ? -1 : ids.indexOf(roundId);
  if (round === undefined || at === -1) return null;
  const numbers = [...quiz.questions.keys()];
  const placed = round.questions.map((question) => numbers.indexOf(question.id) + 1).filter((no) => no > 0);
  const rules = cutText(round.rules?.trim() ?? "", ROUND_RULES_MAX);
  const span = placed.length === 0 ? {} : { from: Math.min(...placed), to: Math.max(...placed) };
  return { no: at + 1, of: ids.length, name: cutText(round.name, ROUND_NAME_MAX), kind: cutText(round.kind, ROUND_KIND_MAX) || "standard", ...(rules === "" ? {} : { rules }), ...span };
}

/** The round after this one, when there is one. */
function nextOf(state: GameState, quiz: SoloQuiz, roundId: string | undefined): PhoneRound | null {
  const ids = roundIds(state);
  const at = roundId === undefined ? -1 : ids.indexOf(roundId);
  return at === -1 ? null : roundOf(state, quiz, ids[at + 1]);
}

/** The lines of a leaderboard as the phones show them: each team with its phone's seat, when it has one. */
function linesOf(online: Online, lines: readonly Standing[], withRound: boolean): readonly PhoneStanding[] {
  return lines.map((line) => {
    const seat = online.seats[line.team.id];
    return { ...(seat === undefined ? {} : { seat }), name: line.team.name, hero: line.team.hero, total: line.total, place: line.rank, ...(withRound ? { round: line.gained } : {}) };
  });
}

/** The round's points screen and its leaderboard: the round, every team's points, the round that comes next. */
function scoreOf(state: GameState, online: Online, quiz: SoloQuiz, at: "score" | "board"): Show {
  const roundId = state.screens[state.index]?.roundId;
  const round = roundOf(state, quiz, roundId);
  const next = nextOf(state, quiz, roundId);
  const teams = linesOf(online, standings(state, roundId), true);
  if (at === "score" && round !== null) return { at, round, teams, ...(next === null ? {} : { next }) };
  return { at: "board", ...(round === null ? {} : { round }), teams, ...(next === null ? {} : { next }) };
}

/** The teams level on first place, as the tiebreak's screens are about them. */
function levelOf(state: GameState, online: Online): Show {
  const level = new Set(leaders(state).map((team) => team.id));
  return { at: "tiebreak", teams: linesOf(online, standings(state).filter((line) => level.has(line.team.id)), false) };
}

/** A question that is not (or no longer) answered on the phones: its words and time, or just "wait" once it closed. */
function taskOf(state: GameState, quiz: SoloQuiz, tiebreak: boolean): Show {
  const screen = state.screens[state.index];
  const head = headOf(quiz, screen?.questionId);
  const isPhones = screen?.questionId !== undefined && phoneQuestionOf(quiz, screen.questionId) !== null;
  if (head === null || (isPhones && !tiebreak)) return { at: "wait" };
  return { at: "task", q: head, clock: clockOf(state), ...(isPaused(state) ? { paused: true as const } : {}), ...(tiebreak ? { tiebreak: true as const } : {}) };
}

/** An answer on the big screen: the question and its right answer, which the stage shows everyone now. */
function answerOf(state: GameState, quiz: SoloQuiz, words: ShowWords): Show {
  const questionId = state.screens[state.index]?.questionId;
  const head = headOf(quiz, questionId);
  const placed = questionId === undefined ? undefined : quiz.questions.get(questionId);
  if (head === null || placed === undefined || words.labels === undefined) return { at: "wait" };
  return { at: "answer", q: head, right: rightText(placed.question, words.labels) };
}

/** What covers the stage when no question is open: the black screen, or a break with its countdown. */
function curtainOf(state: GameState): Show | null {
  const { curtain } = state;
  if (curtain === null) return null;
  if (curtain.kind === "black") return { at: "black" };
  return { at: "break", clock: { run: curtain.paused !== true, leftMs: Math.max(0, Math.round(curtain.leftMs)) } };
}

/** What the phones show on a screen where no question of theirs is open. */
function screenShow(state: GameState, online: Online, quiz: SoloQuiz, words: ShowWords): Show {
  const screen = state.screens[state.index];
  if (screen === undefined) return { at: "wait" };
  switch (screen.screen) {
    case SCREENS.final:
      return { at: "end", teams: linesOf(online, finalStandingsOf(state), false) };
    case SCREENS.rules: {
      const round = roundOf(state, quiz, screen.roundId);
      return round === null ? { at: "wait" } : { at: "round", round };
    }
    case SCREENS.answers:
    case SCREENS.code: {
      const round = roundOf(state, quiz, screen.roundId);
      const next = nextOf(state, quiz, screen.roundId);
      return round === null ? { at: "wait" } : { at: "answers", round, ...(next === null ? {} : { next }) };
    }
    case SCREENS.answer:
      return answerOf(state, quiz, words);
    case SCREENS.question:
      return taskOf(state, quiz, false);
    case SCREENS.shootoutQuestion:
      return taskOf(state, quiz, true);
    case SCREENS.score:
    case SCREENS.tally:
      return scoreOf(state, online, quiz, "score");
    case SCREENS.board:
      return scoreOf(state, online, quiz, "board");
    case SCREENS.shootout:
    case SCREENS.shootoutAnswer:
    case SCREENS.tie:
      return levelOf(state, online);
    default:
      return { at: "wait" };
  }
}

/**
 * Returns what the phones of an online game show now: the lobby before Start; the open question while the game takes
 * (or stops taking, until the room froze them) its answers — with the screen's other questions in `more` (a Golden
 * pyramid's), and `paused` while its time stands still; else the stage's screen as the phones mirror it (a black screen
 * or a break first), and "wait" where nothing is to be shown.
 * @param state - the game
 * @param quiz - the quiz
 * @param words - the answer screen's words; left out = the answer screens show "wait"
 * @returns `null` for a game that is not online
 */
export function showOf(state: GameState, quiz: SoloQuiz, words: ShowWords = {}): Show | null {
  const online = onlineOf(state);
  if (online === undefined) return null;
  if (online.phase === "lobby") return { at: "lobby" };
  const q = online.open?.q;
  const isAsked = q !== undefined && (online.phase === "open" || online.phase === "locking");
  const question = isAsked ? phoneQuestionOf(quiz, q) : null;
  if (question !== null) {
    const more = moreOf(online, quiz);
    return { at: "question", q: question, ...(more.length === 0 ? {} : { more }), clock: clockOf(state), ...(isPaused(state) ? { paused: true as const } : {}) };
  }
  return curtainOf(state) ?? screenShow(state, online, quiz, words);
}

/**
 * A show as it is compared: where, which question, the clock, and the rest of what it says as text (`null` parts = not
 * known, as after a picture).
 */
export interface ShownKey {
  readonly at: Show["at"];
  readonly q: string | null;
  readonly run: boolean | null;
  readonly leftMs: number | null;
  /** Everything else the show carries (a round, points, the paused mark), as JSON; `null` = not known. */
  readonly body: string | null;
}

/** A show's own words without its clock: what changes it besides the time running down. */
function bodyOf(show: Show): string {
  const rest: Record<string, unknown> = { ...show };
  delete rest["clock"];
  return JSON.stringify(rest);
}

/**
 * Returns the key of a show the host sent or is about to send.
 * @param show - the show
 */
export function shownKeyOf(show: Show): ShownKey {
  const clock = "clock" in show ? show.clock : null;
  const q = show.at === "question" ? show.q.id : null;
  return { at: show.at, q, run: clock?.run ?? null, leftMs: clock?.leftMs ?? null, body: bodyOf(show) };
}

/**
 * Returns what a room's picture says it shows: the lobby, the question it is open or locked on (with whether its clock
 * runs), the end, or "wait" when it is idle. How much time is left is not in a picture.
 * @param picture - the room's whole picture
 */
export function pictureKeyOf(picture: HostPicture): ShownKey {
  switch (picture.state) {
    case "lobby":
      return { at: "lobby", q: null, run: null, leftMs: null, body: null };
    case "ended":
      return { at: "end", q: null, run: null, leftMs: null, body: null };
    case "open":
      return { at: "question", q: picture.open?.q ?? null, run: (picture.open?.ends ?? null) !== null, leftMs: null, body: null };
    case "locked":
      return { at: "question", q: picture.frozen?.q ?? null, run: null, leftMs: null, body: null };
    case "idle":
    default:
      // An idle room shows any screen around the questions; which one, the picture does not say: it is sent again.
      return { at: "wait", q: null, run: null, leftMs: null, body: null };
  }
}

/** Whether a show's key says no more than a room's picture can: the lobby, a bare wait or end, a question (its clock aside). */
function isPlain(key: ShownKey): boolean {
  return key.at === "question" || key.body === JSON.stringify({ at: key.at });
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
  // A known body that differs is a change (points, a paused mark); an unknown one is sent again where it says more
  // than the room's state can tell (everything but the lobby, a bare wait, a question and a bare end).
  if (shown.body !== null && now.body !== null && shown.body !== now.body) return false;
  if ((shown.body === null) !== (now.body === null) && !isPlain(shown.body === null ? now : shown)) return false;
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
