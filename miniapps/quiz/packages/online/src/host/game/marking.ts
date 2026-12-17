// Where and how the host marks in an online game (SPEC O6; ARCHITECTURE §6 steps 7–9): on the reveal of a question the
// phones answered — its answer slide — as well as on its round's score screen, where a game alone marks (there one
// question at a time, the first with an answer still to mark: a round with its answers together has no answer slides). Playing alone
// takes marks only on the score screen (`markingRound`), so a mark on the reveal is made on the team's game alone shown at
// its round's score screen and only its sheet is kept: the solo code judges and writes it, unchanged, and the points still
// come when the score screen is reached (SPEC B3). The same view of the game says which teams still have an answer of the
// question to mark (`unmarkedHere`, asked per team; a perfect match is the app's "right" and waits for no tap), which holds "next" on the
// reveal. Pure; used by online.ts, move.ts and the views.
import type { AnswerGroup } from "@simeonts/quizzard-quiz-online-core";
import { type GameAction, type GameState, type Judgement, type PlacedQuestion, type Solo, type SoloQuiz, answersOf, judge, judgeItems, scoreIndex, screenKinds, soloMark, unmarkedHere, withSolo } from "@simeonts/quizzard-quiz-player/kit";
import { type Online, type OnlineAction, type OnlineRules, asTeam, onlineOf, sheetOf } from "./model.ts";

/** What marking reads: the quiz and the screen kinds (never the player's reducer). */
export type MarkRules = Pick<OnlineRules, "quiz" | "kinds">;

/** Whether some team's sheet has made the answers to `q` final: the phones were asked it. */
function isAsked(state: GameState, online: Online, q: string): boolean {
  return state.teams.some((team) => sheetOf(online, team.id).locked?.includes(q) === true);
}

/**
 * The first question of the score screen's round that the phones answered and that still has an answer to mark: a round
 * that shows its answers together has no answer slides, and a jump from a question to the score screen passes them.
 */
function scoreQuestion(state: GameState, online: Online, rules: MarkRules): string | undefined {
  const screen = state.screens[state.index];
  const kind = screen === undefined ? undefined : (rules.kinds ?? screenKinds).get(screen.screen);
  if (screen?.roundId === undefined || screen.shootout === true || kind?.isScoreEntry !== true) return undefined;
  const round = rules.quiz.rounds.get(screen.roundId);
  return round?.questions.find((question) => isAsked(state, online, question.id) && unmarkedOn(state, question.id, rules).length > 0)?.id;
}

/**
 * Returns the question whose answers the host marks on the screen on show, which the phones answered: on an answer slide
 * (never the tiebreak's), its question once some team's sheet has made its answers final; on a round's score screen, the
 * first of the round's questions with an answer still to mark (then the next, …; none = the points table).
 * @param state - the game
 * @param rules - the screen kinds and the quiz; without the quiz only an answer slide is read (a view's structure)
 * @returns `undefined` on any other screen, and in a game that is not online
 */
export function revealedQuestion(state: GameState, rules: Pick<OnlineRules, "kinds"> & { readonly quiz?: SoloQuiz | undefined }): string | undefined {
  const online = onlineOf(state);
  const screen = state.screens[state.index];
  if (online === undefined || screen === undefined || screen.shootout === true) return undefined;
  const q = screen.questionId;
  if ((rules.kinds ?? screenKinds).get(screen.screen)?.isAnswer === true) return q !== undefined && isAsked(state, online, q) ? q : undefined;
  return rules.quiz === undefined ? undefined : scoreQuestion(state, online, { quiz: rules.quiz, kinds: rules.kinds });
}

/**
 * Returns the game alone of a team (`asTeam`) shown at its round's score screen, where solo's code marks and asks what is
 * left to mark.
 * @param state - the online game
 * @param teamId - the team
 * @param roundId - the round
 * @param rules - the quiz and the screen kinds
 */
export function aloneAtScore(state: GameState, teamId: string, roundId: string, rules: MarkRules): GameState {
  const alone = asTeam(state, teamId);
  const at = scoreIndex(alone, roundId, rules.kinds ?? screenKinds);
  return at < 0 || at === alone.index ? alone : { ...alone, index: at };
}

/**
 * Returns the game alone of a team (`asTeam`) shown at the screen where solo's code marks `q`: the round's score screen
 * when the online game is on the reveal of `q`; else the game alone as it is (on the score screen it already is there;
 * anywhere else solo refuses the mark).
 * @param state - the online game
 * @param teamId - the team
 * @param q - the question
 * @param rules - the quiz and the screen kinds
 */
export function aloneForMarks(state: GameState, teamId: string, q: string, rules: MarkRules): GameState {
  const roundId = rules.quiz.questions.get(q)?.round.id;
  if (roundId === undefined || revealedQuestion(state, rules) !== q) return asTeam(state, teamId);
  return aloneAtScore(state, teamId, roundId, rules);
}

/**
 * Returns a team's game alone with its mark of `q` — one answer of a list by `item` — made by solo's own `soloMark` where
 * solo takes it; the screen on show is the online game's again. `null` when solo refuses the mark (the same mark, a
 * fixed one, another screen, a closed round).
 * @param state - the online game
 * @param teamId - the team
 * @param mark - the question, the mark and the list's place
 * @param rules - the quiz and the screen kinds
 */
export function markedAlone(state: GameState, teamId: string, mark: { readonly q: string; readonly right: boolean; readonly item?: number | undefined }, rules: MarkRules): GameState | null {
  const shown = aloneForMarks(state, teamId, mark.q, rules);
  const action: Extract<GameAction, { type: "soloMark" }> = { type: "soloMark", questionId: mark.q, right: mark.right, ...(mark.item === undefined ? {} : { item: mark.item }) };
  const marked = soloMark(shown, action, rules.kinds ?? screenKinds, rules.quiz);
  return marked === shown ? null : withSolo(asTeam(state, teamId), marked.solo);
}

/** Whether a team is marked from its answers to the question's round: asked it, the round not by hand nor closed. */
function isMarkedFrom(sheet: Solo, q: string, roundId: string): boolean {
  return sheet.locked?.includes(q) === true && sheet.byHand?.includes(roundId) !== true && sheet.closed?.includes(roundId) !== true;
}

/** Whether a sheet's answer to a question has a part the core does not fix and the host has not marked. */
function waitsForTap(sheet: Solo, placed: PlacedQuestion, rules: MarkRules): boolean {
  const { question } = placed;
  const id = question.id;
  const given = Object.hasOwn(sheet.answers, id) ? sheet.answers[id] : undefined;
  // A perfect match is the app's own "right" until the host says otherwise (Moni 2026-12-17): it waits for no tap.
  const isOpen = (judged: Judgement, mark: boolean | null | undefined): boolean => !judged.fixed && judged.proposed !== "right" && typeof mark !== "boolean";
  if (question.answer.type !== "list") return isOpen(judge(question, given, rules.quiz.rules), Object.hasOwn(sheet.marks, id) ? sheet.marks[id] : undefined);
  const own = sheet.itemMarks !== undefined && Object.hasOwn(sheet.itemMarks, id) ? sheet.itemMarks[id] : undefined;
  return judgeItems(question, given, answersOf(placed, rules.quiz)).some((judged, slot) => isOpen(judged, own?.[slot]));
}

/**
 * Whether a team's answer to a question waits for the host: it is marked from its answers (asked, the round neither kept
 * by hand nor closed) and a written answer that is no perfect match has no mark of the host's; a list's answers each in
 * its place. A perfect match counts as right from the start (the core proposes it, the points count it), so it waits for nobody.
 * @param sheet - the team's sheet
 * @param placed - the question
 * @param rules - the quiz
 */
export function waitsForHost(sheet: Solo, placed: PlacedQuestion, rules: MarkRules): boolean {
  return isMarkedFrom(sheet, placed.question.id, placed.round.id) && waitsForTap(sheet, placed, rules);
}

/**
 * Returns the teams with an answer to `q` that still needs the host's mark: the question solo asks (`unmarkedHere`, of
 * each team's game alone at its round's score screen), and what a sheet says the same way (`waitsForHost`). A team
 * whose round is kept by hand, or closed, has none.
 * @param state - the online game
 * @param q - the question
 * @param rules - the quiz and the screen kinds
 */
export function unmarkedOn(state: GameState, q: string, rules: MarkRules): readonly string[] {
  const online = onlineOf(state);
  const placed = rules.quiz.questions.get(q);
  if (online === undefined || placed === undefined) return [];
  return state.teams.filter((team) => waitsForHost(sheetOf(online, team.id), placed, rules) || unmarkedHere(aloneAtScore(state, team.id, placed.round.id, rules), rules.quiz, rules.kinds).includes(q)).map((team) => team.id);
}

/**
 * Whether "next" (or the timer's move on) stays on the reveal on show: a team still has an answer of its question to mark.
 * @param state - the online game
 * @param rules - the quiz and the screen kinds
 */
export function isRevealHeld(state: GameState, rules: MarkRules): boolean {
  const q = revealedQuestion(state, rules);
  return q !== undefined && unmarkedOn(state, q, rules).length > 0;
}

/**
 * Returns the host's tap on ✓ or ✗ of a row of the marking view as one `mark`: the row's team, a list's answer in
 * its own place; `null` for the row of no answer, which the app marks.
 * @param q - the question
 * @param group - the row's teams (online-core `groupAnswers`)
 * @param right - ✓ or ✗
 * @param text - the row's answer as shown, for Undo's label
 */
export function markOfGroup(q: string, group: AnswerGroup, right: boolean, text: string): Extract<OnlineAction, { type: "mark" }> | null {
  switch (group.kind) {
    case "given":
      return { type: "mark", q, teams: group.teams, right, text };
    case "item":
      return { type: "mark", q, teams: group.members.map((member) => member.team), right, slots: Object.fromEntries(group.members.map((member) => [member.team, member.slot])), text };
    case "none":
      return null;
  }
}
