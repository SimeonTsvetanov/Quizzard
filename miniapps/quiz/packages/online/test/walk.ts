// Shared by the online game's tests: a whole quiz played to its end — online by several teams through the extension
// (phones join, Start, every question frozen by the room, every answer marked on its reveal, Laugh and Task typed), and
// alone by one team through the player's own reducer with the same answers, marks (on the score screen) and typed points.
import type { QuizFile } from "@simeonts/quizzard-quiz-core/play";
import { type GameAction, type GameState, step } from "@simeonts/quizzard-quiz-player";
import { type SoloQuiz, screenKinds, takesAnswer } from "@simeonts/quizzard-quiz-player/kit";
import { type GameExtension, type OnlineAction, gameExtension, onlineOf } from "../src/host/index.ts";
import { type Play, asksOf, gameOf, quizOf } from "./quiz.ts";

/** The online game's moves and events, with the player's reducer inside. */
export interface Table {
  readonly quiz: SoloQuiz;
  readonly extension: GameExtension;
  move(state: GameState, action: GameAction): GameState;
  apply(state: GameState, action: OnlineAction): GameState;
}

/** A table for a quiz file. */
export function tableOf(file: QuizFile, key: () => string | null = () => null): Table {
  const quiz = quizOf(file);
  const extension = gameExtension({ quiz, key });
  const wrapped = extension.step(step);
  return {
    quiz,
    extension,
    move: (state, action) => wrapped(state, action, screenKinds, quiz),
    apply: (state, action) => extension.apply(state, action, screenKinds),
  };
}

/** The questions the screen on show asks: its own, or a whole round's (a Golden pyramid's). */
export function askedHere(state: GameState, quiz: SoloQuiz): readonly string[] {
  const screen = state.screens[state.index];
  if (screen?.questionId !== undefined) return [screen.questionId];
  return screen?.screen === "pyramid" ? (quiz.rounds.get(screen.roundId ?? "")?.questions.map((question) => question.id) ?? []) : [];
}

/** The round whose points are entered on the screen on show, if it is a score entry. */
function scoreRound(state: GameState): string | undefined {
  const screen = state.screens[state.index];
  return screen?.roundId !== undefined && screen.shootout !== true && screenKinds.get(screen.screen)?.isScoreEntry === true ? screen.roundId : undefined;
}

/** The question whose answer slide is on show (its reveal), if any. */
function revealed(state: GameState): string | undefined {
  const screen = state.screens[state.index];
  return screen?.screen === "answer" && screen.shootout !== true ? screen.questionId : undefined;
}

/** Where a walk marks: on the round's score screen (a game alone) or on each question's reveal (online). */
export type MarkAt = "score" | "reveal";

/**
 * Every mark of a play for the screen on show, as `soloMark` moves (one per question, one per answer of a list): the
 * round's questions on its score screen, or the one question of the reveal on show.
 */
function marksOf(state: GameState, quiz: SoloQuiz, play: Play, at: MarkAt = "score"): readonly { q: string; right: boolean; item?: number }[] {
  const q = at === "reveal" ? revealed(state) : undefined;
  const round = at === "reveal" ? quiz.questions.get(q ?? "")?.round : quiz.rounds.get(scoreRound(state) ?? "");
  if (round === undefined) return [];
  return round.questions.flatMap((question, index) => {
    if (q !== undefined && question.id !== q) return [];
    if (question.answer.type !== "list") return [{ q: question.id, right: play.marks[question.id] ?? false }];
    return Array.from({ length: asksOf(round, index) }, (_, item) => ({ q: question.id, right: play.items[question.id]?.[item] ?? false, item }));
  });
}

/** Whether the round on show is kept by hand in every game (Laugh, Task): its points are typed. */
function isTypedRound(state: GameState, quiz: SoloQuiz): string | undefined {
  const roundId = scoreRound(state);
  const kind = quiz.rounds.get(roundId ?? "")?.kind;
  return kind === "laugh" || kind === "task" ? roundId : undefined;
}

const MOVES = 600;

/** One team's game alone with a play, to the end. */
export function playAlone(file: QuizFile, play: Play): GameState {
  const quiz = quizOf(file);
  const move = (state: GameState, action: GameAction): GameState => step(state, action, screenKinds, quiz);
  let game = gameOf(file, 1);
  for (let count = 0; count < MOVES; count += 1) {
    for (const q of askedHere(game, quiz)) if (takesAnswer(game, q, quiz)) game = move(game, { type: "soloAnswer", questionId: q, given: play.given[q] ?? null });
    for (const mark of marksOf(game, quiz, play)) game = move(game, { type: "soloMark", questionId: mark.q, right: mark.right, ...(mark.item === undefined ? {} : { item: mark.item }) });
    const typed = isTypedRound(game, quiz);
    const team = game.teams[0];
    if (typed !== undefined && team !== undefined) game = move(game, { type: "setScore", roundId: typed, teamId: team.id, value: play.typed[typed] ?? 0 });
    const next = move(game, { type: "next" });
    if (next.index === game.index && next.step === game.step) return game;
    game = next;
  }
  return game;
}

/** The game moved to its teams screen, where the host opens the room ("Play online" is one of its buttons). */
export function onTeamsScreen(table: Table, state: GameState): GameState {
  return table.move(state, { type: "jump", index: state.screens.findIndex((screen) => screen.screen === "teams") });
}

/** On the teams screen of a new game of `defaults` default teams the room opens, phones join and the host presses Start. */
export function started(table: Table, file: QuizFile, names: readonly string[], defaults = 2): GameState {
  let game = table.apply(onTeamsScreen(table, gameOf(file, defaults)), { type: "opened", pin: "123456", joinUrl: "https://example.test/join#123456", lang: "en" });
  names.forEach((name, index) => { game = table.apply(game, { type: "seat", seat: index + 1, name, hero: "wizard", state: "in" }); });
  return table.move(game, { type: "next" });
}

/** The seat of each team, by team id. */
function seatsOf(state: GameState): Readonly<Record<string, number>> {
  return onlineOf(state)?.seats ?? {};
}

/** The room freezes every question the screen asks (the open one last, so a held "next" runs after them all). */
function freezeHere(table: Table, state: GameState, plays: readonly Play[]): GameState {
  const open = onlineOf(state)?.open?.q;
  const asked = askedHere(state, table.quiz).filter((q) => q !== open);
  const order = open === undefined ? asked : [...asked, open];
  const seats = seatsOf(state);
  return order.reduce((game, q) => {
    const by = Object.fromEntries(state.teams.flatMap((team, index) => {
      const given = plays[index]?.given[q];
      const seat = seats[team.id];
      return given === undefined || seat === undefined ? [] : [[seat, given] as const];
    }));
    for (const team of state.teams) {
      const seat = seats[team.id];
      if (seat !== undefined && Object.hasOwn(by, seat)) game = table.apply(game, { type: "answered", q, seat });
    }
    return table.apply(game, { type: "frozen", q, by });
  }, state);
}

/** One step of the online walk: answers and marks for the screen on show, then "next" (held while the phones answer). */
function onlineTurn(table: Table, state: GameState, plays: readonly Play[]): GameState {
  let game = state;
  state.teams.forEach((team, index) => {
    const play = plays[index];
    if (play === undefined) return;
    for (const mark of marksOf(game, table.quiz, play, "reveal")) game = table.apply(game, { type: "mark", q: mark.q, teams: [team.id], right: mark.right, ...(mark.item === undefined ? {} : { item: mark.item }) });
    const typed = isTypedRound(game, table.quiz);
    if (typed !== undefined) game = table.move(game, { type: "setScore", roundId: typed, teamId: team.id, value: play.typed[typed] ?? 0 });
  });
  const isOpen = onlineOf(game)?.phase === "open";
  const next = table.move(game, { type: "next" });
  return isOpen ? freezeHere(table, next, plays) : next;
}

/** Several teams' online game, one play each, to the end. */
export function playOnline(file: QuizFile, plays: readonly Play[]): { readonly table: Table; readonly game: GameState } {
  const table = tableOf(file);
  let game = started(table, file, plays.map((_, index) => `Team ${String(index + 1)}`));
  for (let count = 0; count < MOVES; count += 1) {
    const next = onlineTurn(table, game, plays);
    if (next.index === game.index && next.step === game.step && onlineOf(next)?.phase !== "open") return { table, game: next };
    game = next;
  }
  return { table, game };
}
