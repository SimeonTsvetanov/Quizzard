// What the shootout's views share (TIEBREAK-PLAN §5.3): the part of the outcome a screen shows (a question's
// own result only from its reveal on), the tracker of dots, the result line, the host's skip button, the
// fit and the redraw key. The rules themselves are game/shootout.ts's; this file only draws them.
import { SHOOTOUT_SCREENS } from "@simeonts/quizzard-quiz-core/play";
import { type ShootOutcome, type ShootRow, shootersAt, shootoutAnswers, shootoutOutcome } from "../game/shootout.ts";
import type { GameScreen, GameState } from "../game/state.ts";
import type { HeroShootout } from "../hero-types.ts";
import { h } from "../render/h.ts";
import type { PlayEnv, ViewContext } from "./context.ts";
import { pillButton, scoreDigest } from "./parts.ts";

/** From more tiebreak questions than this a tracker row ends in "+n". */
const DOTS_MAX = 10;

/**
 * The outcome as a screen shows it: the questions before the screen's own, and its own once its answer is
 * revealed (step 1 of its answer screen). Marks typed before the reveal change nothing that shows.
 * @param state - the game; its screen and step decide
 */
export function shownOutcome(state: GameState): ShootOutcome {
  const screen = state.screens[state.index];
  const answers = shootoutAnswers(state);
  const at = answers.findIndex((one) => one.questionId === screen?.questionId);
  const isRevealed = screen?.screen === SHOOTOUT_SCREENS.answer && state.step >= 1;
  if (at < 0) return shootoutOutcome(state, answers[0]?.questionId);
  return shootoutOutcome(state, answers[isRevealed ? at + 1 : at]?.questionId);
}

/**
 * The text a shootout view's structure hangs on: the scores, the rows that show and the reveal step. A mark
 * typed before the reveal leaves it as it is (the view only syncs, a field keeps its caret); after it, the
 * question's marks are in it, so the result is drawn again.
 * @param state - the game
 */
export function shootDigest(state: GameState): string {
  const shown = shownOutcome(state);
  const questionId = state.screens[state.index]?.questionId ?? "";
  const marks = state.step >= 1 ? (state.shootout?.marks[questionId] ?? {}) : {};
  return `${scoreDigest(state)}|${JSON.stringify([shown.rows, shown.alive, shown.winner, state.step, marks, state.shootout?.skipped === true])}`;
}

/** How one dot of a team's tracker row reads. */
type Dot = "scored" | "missed" | "todo" | "none";

/** A team's dots: scored or missed on the shown questions it played, to play on the rest; none once it is out. */
function dotsOf(teamId: string, rows: readonly ShootRow[], total: number): readonly Dot[] {
  const played = rows.map((row): Dot => {
    if (!row.inBefore.includes(teamId)) return "none";
    if (!row.counted) return "todo";
    return row.scored.includes(teamId) ? "scored" : "missed";
  });
  const isOut = rows.some((row) => row.out.includes(teamId));
  return [...played, ...Array.from({ length: Math.max(0, total - rows.length) }, (): Dot => (isOut ? "none" : "todo"))];
}

/** The stylesheet draws the discs (filled, a ring); a miss is a cross. */
const DOT_MARKS: Readonly<Record<Dot, string>> = { scored: "", missed: "✕", todo: "", none: "" };

/**
 * A team's dots: scored, missed or to play, one per tiebreak question (up to ten, then "+n"), with the same in
 * words for screen readers; marked when the team won the shootout or is out of it.
 * @param env - the words
 * @param state - the game
 * @param teamId - the team
 * @param shown - the outcome as the screen shows it ({@link shownOutcome})
 */
export function trackMarks(env: PlayEnv, state: GameState, teamId: string, shown: ShootOutcome): HTMLElement {
  const dots = dotsOf(teamId, shown.rows, shootoutAnswers(state).length);
  const count = (dot: Dot): number => dots.filter((one) => one === dot).length;
  const marks = dots.slice(0, DOTS_MAX).map((dot) => h("span", { class: "qp-shoot-dot", "data-dot": dot }, DOT_MARKS[dot]));
  const more = dots.length > DOTS_MAX ? [h("span", { class: "qp-shoot-more" }, `+${String(dots.length - DOTS_MAX)}`)] : [];
  const isOut = shown.rows.some((row) => row.out.includes(teamId));
  return h("span", { class: "qp-shoot-track", "data-track-team": teamId, ...(shown.winner === teamId ? { "data-winner": "" } : {}), ...(isOut ? { "data-out": "" } : {}) },
    h("span", { class: "qp-shoot-dots", "aria-hidden": "true" }, ...marks, ...more),
    h("span", { class: "qp-visually-hidden" }, env.t("shootout.dots", { team: nameOf(state, teamId), scored: count("scored"), missed: count("missed") })));
}

/**
 * A team's name in the game.
 * @param state - the game
 * @param teamId - the team
 */
export function nameOf(state: GameState, teamId: string): string {
  return state.teams.find((team) => team.id === teamId)?.name ?? "";
}

/**
 * The tracker, like a penalty shootout's: a row per team level on first place, its name and its dots.
 * @param env - the words
 * @param state - the game
 * @param shown - the outcome as the screen shows it ({@link shownOutcome})
 */
export function tracker(env: PlayEnv, state: GameState, shown: ShootOutcome): HTMLElement {
  const rows = shown.contenders.map((teamId) => h("li", { class: "qp-shoot-tracker-row" }, h("span", { class: "qp-shoot-track-name" }, nameOf(state, teamId)), trackMarks(env, state, teamId, shown)));
  return h("ol", { class: "qp-shoot-tracker", "data-shoot-tracker": "" }, ...rows);
}

/**
 * What the question's reveal decided, in words: the winner, who is out, or still level (after the last
 * question: the questions are used up, Next goes to the tie screen); nothing while the question does not count.
 * @param env - the words
 * @param state - the game (the teams' names, the questions)
 * @param row - the question's row as shown
 * @param winner - the shootout's winner as shown
 */
export function resultText(env: PlayEnv, state: GameState, row: ShootRow | undefined, winner: string | null): string {
  if (row?.counted !== true) return "";
  if (winner !== null) return env.t("shootout.wins", { team: nameOf(state, winner) });
  if (row.out.length > 0) return env.t("shootout.knocked", { teams: row.out.map((teamId) => nameOf(state, teamId)).join(", ") });
  const isLast = shootoutAnswers(state).at(-1)?.questionId === row.questionId;
  return env.t(isLast ? "shootout.levelLast" : "shootout.level");
}

/**
 * The host's way out: on to the tie screen (with Undo, ui/guards.ts).
 * @param env - the words and how to make a move
 */
export function skipButton(env: PlayEnv): HTMLButtonElement {
  const button = pillButton("right", env.t("shootout.skip"), { "data-shoot-skip": "", "data-focus": "shoot-skip" });
  button.addEventListener("click", () => { env.dispatch({ type: "shootSkip", value: true }); });
  return button;
}

/**
 * The host's way back from the tie screen after a skip: "Tiebreak!" again, with the marks kept.
 * @param env - the words and how to make a move
 */
export function replayButton(env: PlayEnv): HTMLButtonElement {
  const button = pillButton("right", env.t("shootout.replay"), { "data-shoot-replay": "", "data-focus": "shoot-replay" });
  button.addEventListener("click", () => { env.dispatch({ type: "shootSkip", value: false }); });
  return button;
}

/**
 * The place of a tiebreak question among those the shootout plays, from 1 ("Tiebreak · Question 2").
 * @param state - the game
 * @param screen - its question or answer screen
 */
export function shootPlace(state: GameState, screen: GameScreen): number {
  return shootoutAnswers(state).findIndex((one) => one.questionId === screen.questionId) + 1;
}

/** What the screen's own question shows as decided: nothing before its reveal or while it does not count. */
function shownResult(state: GameState): Omit<HeroShootout, "teams" | "react"> | null {
  const shown = shownOutcome(state);
  const row = shown.rows.find((one) => one.questionId === state.screens[state.index]?.questionId);
  if (row?.counted !== true) return null;
  return { scored: row.scored, out: row.out, ...(shown.winner === null ? {} : { winner: shown.winner }) };
}

/**
 * What a tiebreak answer hands its heroes (TIEBREAK-PLAN §6): the teams in at its question and the result the
 * screen shows. `react` comes from what the stage showed last, not from the outcome alone: the marks are typed
 * before the reveal, so the outcome is final before the room sees it.
 * @param context - the answer view's context
 * @param questionId - its question
 */
export function answerHeroes({ state, before }: ViewContext, questionId: string): HeroShootout {
  const result = shownResult(state);
  const isNew = result !== null && before?.index === state.index && (before.step < 1 || JSON.stringify(shownResult(before)) !== JSON.stringify(result));
  return { teams: shootersAt(state, questionId), ...(result ?? {}), ...(isNew ? { react: true } : {}) };
}

/** The smallest a crowded shootout view is drawn at, against its normal size. */
const FIT_MIN = 0.4;
const FIT_STEP = 0.05;
/** The body's type at its normal size, and the least a team's name is drawn at: `--qp-read`, 0.3 of `--qp-touch` (about 13 real px). */
const BODY_PX = 32;
const NAME_READ = 0.3;

/**
 * Draws a shootout view's body a step smaller while it is taller than its box (12 teams on a phone): its
 * sizes are in `em` of `--qp-shoot-fit`. An answer's rows stop where a name would be drawn below the stage's least
 * readable size and scroll instead (M-01c: twelve rows on a phone or a low laptop were drawn at 6–11 px). A view not
 * laid out yet is left alone.
 * @param root - the view's root, in the page
 */
export function fitShootout(root: HTMLElement): void {
  const body = root.querySelector<HTMLElement>(".qp-shoot-body");
  if (!body || body.clientHeight === 0) return;
  const rows = body.querySelector<HTMLElement>(":scope > .qp-shoot-rows");
  const touch = parseFloat(getComputedStyle(body).getPropertyValue("--qp-touch")) || 0;
  const least = rows === null ? FIT_MIN : Math.max(FIT_MIN, (touch * NAME_READ) / BODY_PX);
  const isOver = (): boolean => body.scrollHeight > body.clientHeight + 1 || (rows !== null && rows.scrollHeight > rows.clientHeight + 1);
  body.style.setProperty("--qp-shoot-fit", "1");
  for (let fit = 1 - FIT_STEP; isOver() && fit >= least - 0.001; fit -= FIT_STEP) body.style.setProperty("--qp-shoot-fit", fit.toFixed(2));
}
