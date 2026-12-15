// The reducer's solo moves (SOLO-PLAN SO-02): an answer given on the slide, the person's mark of a typed answer, and
// the rules every other move follows in a solo game — "next" held on a score screen with an unmarked answer (S6),
// points by hand refused where the marks give them, the answers dropped when a team joins; and what a move settles —
// the answers it made final, the rounds kept by hand when a game becomes solo, and the points of the rounds whose score
// screen the game has reached, never before: a round's points would tell whether an answer is right ("points are
// computed at the end of the round", Moni; code review 2026-12-08). Pure, like game/step.ts,
// whose HANDLERS map the moves and whose `step` passes every result through {@link settleSolo}. The audience's window
// sends actions too and the channel checks only their type, so every field is checked here.
import { type Question, type Registry, type Round, answersAsked, isAnswerable, judge, judgeItems, ownValue, soloRoundPoints } from "@simeonts/quizzard-quiz-core/play";
import { type ScreenKind, screenKinds } from "./kinds.ts";
import { cleanScore, roundIds, roundScore } from "./scores.ts";
import { type PlacedQuestion, type SoloQuiz, answerOf, answersOf, askedOn, cleanGiven, isClosed, isScoredFromMarks, itemMarksOf, markOf, markingRound, takesAnswer, unmarkedHere, withSolo } from "./solo.ts";
import { PLAYER_SCREENS, type GameAction, type GameState, type Solo, isSolo } from "./state.ts";

type Kinds = Registry<ScreenKind>;

const NOTHING: Solo = { answers: {}, marks: {} };

/**
 * The game with the answers a move made final (S2 "final when the time runs out or the person moves on", §8 P3): the
 * questions asked on every screen from `from` up to the one on show ({@link askedOn}: one, or a Golden pyramid's four),
 * which the game left for a later one — "next", the time's own move on or a jump from the menu alike, so a question
 * skipped by a jump is final too (with no answer) — and those on show once their time has run out. Going back makes
 * nothing final: no screen before a question shows its answer.
 * @param state - the game after the move
 * @param from - the screen the move started from
 * @param quiz - the quiz
 * @param kinds - the screen kinds
 */
export function withLocks(state: GameState, from: number, quiz: SoloQuiz, kinds: Kinds = screenKinds): GameState {
  if (!isSolo(state)) return state;
  const ids: string[] = [];
  for (let index = Math.max(0, from); index < state.index; index += 1) ids.push(...askedOn(state, index, quiz, kinds));
  const { status } = state.timer;
  if (status === "done" || status === "cue") ids.push(...askedOn(state, state.index, quiz, kinds));
  const locked = state.solo?.locked ?? [];
  const added = [...new Set(ids)].filter((id) => !locked.includes(id));
  return added.length === 0 ? state : withSolo(state, { answers: {}, marks: {}, ...state.solo, locked: [...locked, ...added] });
}

/**
 * A game that has just become solo, with the rounds that have points by hand kept so (`solo.byHand`): their points and
 * their stepper stay; every other round is scored from its marks.
 */
function withByHand(state: GameState, quiz: SoloQuiz): GameState {
  const team = state.teams[0];
  if (!team || !isSolo(state)) return state;
  const byHand = roundIds(state).filter((roundId) => isScoredFromMarks(state, roundId, quiz) && roundScore(state, roundId, team.id) > 0);
  return byHand.length === 0 ? state : withSolo(state, { answers: {}, marks: {}, ...state.solo, byHand });
}

/**
 * The index of a round's score entry (not the shootout's); -1 when it has none.
 * @param state - the game
 * @param roundId - the round
 * @param kinds - the screen kinds
 */
export function scoreIndex(state: GameState, roundId: string, kinds: Kinds = screenKinds): number {
  return state.screens.findIndex((screen) => screen.roundId === roundId && screen.shootout !== true && kinds.get(screen.screen)?.isScoreEntry === true);
}

/**
 * The marks of a list's answers made final (§8 P4): the person's own, else the app's proposal made a mark; a fixed one
 * stays without (`null`). `undefined` when nothing changes: not a list, or every answer already settled.
 */
function frozenItems(state: GameState, round: Round, question: Question, index: number, quiz: SoloQuiz): readonly (boolean | null)[] | undefined {
  const asks = answersAsked(round, index, quiz.rules.rounds);
  if (isAnswerable(question) || asks === 0) return undefined;
  const own = itemMarksOf(state, question.id);
  const judgements = judgeItems(question, answerOf(state, question.id), asks);
  if (judgements.every((judgement, item) => judgement.fixed || typeof own?.[item] === "boolean")) return undefined;
  return judgements.map((judgement, item) => {
    const mark = own?.[item];
    if (typeof mark === "boolean") return mark;
    return judgement.fixed ? null : judgement.proposed === "right";
  });
}

/**
 * A round left behind, closed (`solo.closed`: no mark of it changes again, SOLO-SPEC §7) with every question final and
 * every typed answer marked — also each answer of a list: the person's own mark, else the app's proposal made a mark
 * (a perfect match right, anything else wrong). Its points then never depend on the language a number is read in.
 */
function withFrozenMarks(state: GameState, round: Round, quiz: SoloQuiz): GameState {
  const { answers = {}, marks = {}, itemMarks = {}, locked = [], closed = [] } = state.solo ?? {};
  const frozen = round.questions.flatMap((question) => {
    if (!isAnswerable(question)) return [];
    const judgement = judge(question, ownValue(answers, question.id), quiz.rules);
    return judgement.fixed || ownValue(marks, question.id) !== undefined ? [] : [[question.id, judgement.proposed === "right"] as const];
  });
  const items = round.questions.flatMap((question, index) => {
    const kept = frozenItems(state, round, question, index, quiz);
    return kept ? [[question.id, kept] as const] : [];
  });
  // A closed round is fixed: a question of it the move did not pass (a save of a quiz edited since) is final too.
  const open = round.questions.flatMap((question) => (locked.includes(question.id) ? [] : [question.id]));
  if (frozen.length === 0 && items.length === 0 && open.length === 0 && closed.includes(round.id)) return state;
  const marked = { marks: { ...marks, ...Object.fromEntries(frozen) }, itemMarks: { ...itemMarks, ...Object.fromEntries(items) } };
  return withSolo(state, { answers, ...state.solo, ...marked, locked: [...locked, ...open], closed: closed.includes(round.id) ? closed : [...closed, round.id] });
}

/**
 * The game with a round's points from its marks written as the one team's score (S5), cleaned as `setScore` cleans
 * them — also 0, so a round counted shows its points and one still played shows none. The same game for a round not
 * scored from marks.
 */
function withRoundPoints(state: GameState, quiz: SoloQuiz, roundId: string): GameState {
  const round = quiz.rounds.get(roundId);
  const team = state.teams[0];
  if (!round || !team || !isScoredFromMarks(state, roundId, quiz)) return state;
  const points = soloRoundPoints(round, state.solo?.answers ?? {}, state.solo?.marks ?? {}, quiz.rules, state.solo?.itemMarks);
  if (points === undefined || state.scores[roundId]?.[team.id] === cleanScore(points)) return state;
  return { ...state, scores: { ...state.scores, [roundId]: { ...state.scores[roundId], [team.id]: cleanScore(points) } } };
}

/**
 * The game with its closed rounds fixed (§7): their marks frozen ({@link withFrozenMarks}) wherever the game is — also
 * on their own score screen, so a typed answer an edit moved into one never holds "next" — and their points kept as
 * written: a quiz edited since never moves them (third review, 2026-12-08), as typed points of a team game never move.
 * Only a closed round without points gets them from its marks. Reads no position: a restore that cannot trust the
 * saved one runs only this.
 * @param state - the game
 * @param quiz - the quiz
 */
export function withClosedRounds(state: GameState, quiz: SoloQuiz): GameState {
  const team = state.teams[0]?.id ?? "";
  return (state.solo?.closed ?? []).reduce((game, roundId) => {
    const round = quiz.rounds.get(roundId);
    if (!round || !isScoredFromMarks(game, roundId, quiz)) return game;
    const frozen = withFrozenMarks(game, round, quiz);
    return game.scores[roundId]?.[team] === undefined ? withRoundPoints(frozen, quiz, roundId) : frozen;
  }, state);
}

/**
 * The game with the points of every open round scored from marks whose score screen it has reached written again; a
 * round left behind gets its marks first and is closed ({@link withFrozenMarks}), a closed one stays as
 * {@link withClosedRounds} keeps it. The other rounds keep what they have (nothing, while played). After a move, a
 * restored game, a quiz edited since, a player started in another language.
 * @param state - the game
 * @param quiz - the quiz
 * @param kinds - the screen kinds
 */
export function withSoloPoints(state: GameState, quiz: SoloQuiz, kinds: Kinds = screenKinds): GameState {
  return roundIds(state).reduce((game, roundId) => {
    const at = scoreIndex(game, roundId, kinds);
    const round = quiz.rounds.get(roundId);
    if (!round || at < 0 || game.index < at || isClosed(game, roundId) || !isScoredFromMarks(game, roundId, quiz)) return game;
    return withRoundPoints(game.index > at ? withFrozenMarks(game, round, quiz) : game, quiz, roundId);
  }, withClosedRounds(state, quiz));
}

function without<T>(record: Readonly<Record<string, T>>, key: string): Readonly<Record<string, T>> {
  return Object.fromEntries(Object.entries(record).filter(([name]) => name !== key));
}

/**
 * Whether "Play alone" can be pressed: the Teams screen is on show and there is more than one team.
 * @param state - the game
 */
export function canPlayAlone(state: GameState): boolean {
  return state.screens[state.index]?.screen === PLAYER_SCREENS.teams && state.teams.length > 1;
}

/**
 * Keeps the answer given on a screen that asks the question (S2; a Golden pyramid's list on its one screen, §8 P2,
 * cleaned to the answers it asks for); its points wait for the round's score screen. Refused (the same state) outside
 * a solo game, on another screen, once the answer is final (time up, its screen left), for a question not answered on
 * the slide and for an answer that does not fit it. An empty answer (or `null`) clears the record; a changed one drops
 * the person's marks of it.
 * @param state - the game; never changed
 * @param action - the question and the answer
 * @param kinds - the screen kinds
 * @param quiz - the quiz; left out = refused
 */
export function soloAnswer(state: GameState, action: Extract<GameAction, { type: "soloAnswer" }>, kinds: Kinds, quiz: SoloQuiz | undefined): GameState {
  const { questionId } = action;
  const placed = quiz?.questions.get(questionId);
  if (!quiz || !placed || !takesAnswer(state, questionId, quiz, kinds)) return state;
  const given: unknown = action.given;
  const cleaned = given === null ? null : cleanGiven(placed.question, given, answersOf(placed, quiz));
  if (cleaned === undefined || JSON.stringify(cleaned) === JSON.stringify(answerOf(state, questionId) ?? null)) return state;
  const solo = state.solo ?? NOTHING;
  const kept = cleaned === null ? without(solo.answers, questionId) : { ...solo.answers, [questionId]: cleaned };
  return withSolo(state, { ...solo, answers: kept, marks: without(solo.marks, questionId), itemMarks: without(solo.itemMarks ?? {}, questionId) });
}

/** The person's mark of an answer given alone; the same state for a fixed one (S3, empty) and for the same mark. */
function markAlone(state: GameState, { question }: PlacedQuestion, right: boolean, quiz: SoloQuiz): GameState {
  if (judge(question, answerOf(state, question.id), quiz.rules).fixed || markOf(state, question.id) === right) return state;
  const solo = state.solo ?? NOTHING;
  return withSolo(state, { ...solo, marks: { ...solo.marks, [question.id]: right } });
}

/**
 * The person's mark of answer `item` of a list (§8 P4), the others kept; the same state for an item that is not one
 * of the answers asked for, a fixed one (empty, typed twice) and the same mark.
 */
function markItem(state: GameState, placed: PlacedQuestion, item: unknown, right: boolean, quiz: SoloQuiz): GameState {
  const { question } = placed;
  const asks = answersOf(placed, quiz);
  if (typeof item !== "number" || !Number.isInteger(item) || item < 0 || item >= asks) return state;
  const own = itemMarksOf(state, question.id);
  if (judgeItems(question, answerOf(state, question.id), asks)[item]?.fixed !== false || own?.[item] === right) return state;
  const solo = state.solo ?? NOTHING;
  const marks = Array.from({ length: asks }, (_, index) => (index === item ? right : (own?.[index] ?? null)));
  return withSolo(state, { ...solo, itemMarks: { ...solo.itemMarks, [question.id]: marks } });
}

/**
 * The person marks a typed answer right or wrong (S4) on its round's score screen — one answer of a list by its `item`
 * (§8 P4); {@link settleSolo} writes the points. Refused outside a solo game, on another screen, in a round not scored
 * from marks or closed (its score screen was left: SOLO-SPEC §7), for a mark the app fixes (S3, an empty typed answer,
 * an answer typed twice), for the same mark, and for an `item` on a question answered alone or one a list does not have.
 * @param state - the game; never changed
 * @param action - the question and the mark
 * @param kinds - the screen kinds
 * @param quiz - the quiz; left out = refused
 */
export function soloMark(state: GameState, action: Extract<GameAction, { type: "soloMark" }>, kinds: Kinds, quiz: SoloQuiz | undefined): GameState {
  const right: unknown = action.right;
  const item: unknown = action.item;
  const placed = quiz?.questions.get(action.questionId);
  if (!quiz || !placed || typeof right !== "boolean" || markingRound(state, quiz, kinds) !== placed.round || isClosed(state, placed.round.id)) return state;
  if (!isAnswerable(placed.question)) return markItem(state, placed, item, right, quiz);
  return item === undefined ? markAlone(state, placed, right, quiz) : state;
}

/** The press of "next" refused (S6): the game stays and counts it, for the view's bubble. */
function nudge(state: GameState): GameState {
  return { ...state, soloNudge: (state.soloNudge ?? 0) + 1 };
}

/** The game without its count of refused presses. */
function withoutNudge(state: GameState): GameState {
  // A fresh copy, so taking the key out of it leaves the given state as it was.
  const rest: { -readonly [K in keyof GameState]: GameState[K] } = { ...state };
  delete rest.soloNudge;
  return rest;
}

/**
 * Whether a move that leaves the screen is held: "next" and the timer's own move on (auto-advance) never leave a
 * solo score screen with an unmarked answer; Back and a jump from the menu do (the person can come back).
 */
function isHeld(before: GameState, after: GameState, action: GameAction, kinds: Kinds, quiz: SoloQuiz | undefined): boolean {
  const isOn = action.type === "next" || action.type === "tick";
  return isOn && quiz !== undefined && after.index !== before.index && unmarkedHere(before, quiz, kinds).length > 0;
}

/** A solo game whose points typed for a round are kept so (`solo.byHand`): a quiz edited since never recomputes them. */
function withTypedPoints(state: GameState, roundId: string): GameState {
  const byHand = state.solo?.byHand ?? [];
  return byHand.includes(roundId) ? state : withSolo(state, { answers: {}, marks: {}, ...state.solo, byHand: [...byHand, roundId] });
}

/**
 * A move's result with the solo rules applied: "next" or auto-advance held (S6); `setScore` refused for a round
 * scored from marks (solo.ts `isScoredFromMarks`), and the round of one taken kept by hand; the answers dropped by
 * "Start the game again" and when a team is added (a normal game: the points so far stay); the count of refused
 * presses dropped on another screen. Then what the move settled: a game just made solo keeps its rounds with points
 * by hand and the questions already passed are final; the questions passed by the move and one whose time ran out are
 * final; the points of the rounds whose score screen is reached are written, and a round whose score screen is left
 * is closed.
 * @param before - the game the move was made on
 * @param after - the game after the move
 * @param action - the move
 * @param kinds - the screen kinds
 * @param quiz - the quiz; left out = only the answers are dropped as above
 */
export function settleSolo(before: GameState, after: GameState, action: GameAction, kinds: Kinds, quiz: SoloQuiz | undefined): GameState {
  if (after === before) return after;
  if (isHeld(before, after, action, kinds, quiz)) return action.type === "next" ? nudge(before) : { ...before, timer: { ...before.timer, status: "done", leftMs: 0, cueMs: 0 } };
  if (action.type === "setScore" && isScoredFromMarks(before, action.roundId, quiz)) return before;
  const moved = after.index === before.index || after.soloNudge === undefined ? after : withoutNudge(after);
  if (action.type === "restart" || !isSolo(moved)) return withSolo(moved, undefined);
  // Without the quiz nothing is read or kept of a solo game but the answers dropped (a restore without it reads none).
  if (quiz === undefined) return moved;
  if (action.type === "setScore") return withTypedPoints(moved, action.roundId);
  const isNew = !isSolo(before);
  const settled = withLocks(isNew ? withByHand(moved, quiz) : moved, isNew ? 0 : before.index, quiz, kinds);
  return isNew || settled.index !== before.index || settled.solo !== before.solo ? withSoloPoints(settled, quiz, kinds) : settled;
}
