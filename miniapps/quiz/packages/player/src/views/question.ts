import { type Round, effectivePoints, isApart, playedRounds } from "@simeonts/quizzard-quiz-core/play";
import { isSoloQuestion, soloQuiz } from "../game/solo.ts";
import { isSolo } from "../game/state.ts";
import { fitSlideText } from "../render/fit.ts";
import { h } from "../render/h.ts";
import type { SlidePhase } from "../render/registry.ts";
import { pointsText, renderSlide } from "../render/slide.ts";
import type { DrawnView, HostAnswer, ViewContext, ViewEntry } from "./context.ts";
import { giveWay, leastSize, shareOf } from "./give-way.ts";
import { viewRoot } from "./parts.ts";
import { shootPlace } from "./shootout-parts.ts";
import { soloSlide } from "./solo-slide.ts";

/**
 * The right answer of the context's question in words, for the host.
 * @param context - a question or answer screen
 */
export function hostAnswer({ env, round, question }: ViewContext): HostAnswer | null {
  if (!round || !question) return null;
  // A task has no answer to keep from the room: the card says what the host does instead.
  const type = env.parts.answers.get(question.answer.type);
  const text = type?.isTask === true ? env.t("task.host") : (type?.text(question.answer, env.labels) ?? "");
  // A tiebreak question is played for no points.
  const points = isApart(round) ? "" : pointsText(effectivePoints(round, question), env.labels);
  return { text, explanation: question.explanation?.trim() ?? "", points, note: question.note?.trim() ?? "" };
}

/** A round's place among the rounds that are played (those with questions; never the tiebreak). */
function roundPlace(env: ViewContext["env"], round: Round): { n: number; total: number } {
  const played = playedRounds(env.file.quiz).filter((candidate) => candidate.questions.length > 0);
  return { n: played.indexOf(round) + 1, total: played.length };
}

/**
 * The slide of the context's question.
 * @param context - a question or answer screen
 * @param isRevealed - whether the answer shows
 * @param clock - what stands where the time is (see `SlideInput.clock`)
 * @param phase - a question screen or an answer screen (a special round's picture follows it)
 */
export function slideOf({ env, state, screen, round, question, media }: ViewContext, isRevealed: boolean, clock: HTMLElement | null | undefined, phase: SlidePhase = "question"): HTMLElement | null {
  if (!round || !question) return null;
  // Played alone nobody is there to make laugh or to tell the joke to: the laugh round's task in one person's words (E-03).
  const labels = isSolo(state) ? { ...env.labels, roundTask: (kind: string) => (kind === "laugh" ? env.t("solo.laughTask") : undefined) } : env.labels;
  // A shootout question: no points, and "Tiebreak · Question 2" (its place among the questions played) on top.
  const shootout = screen.shootout === true ? { apart: true as const, title: env.t("shootout.kicker", { n: shootPlace(state, screen) }) } : {};
  return renderSlide({
    ...shootout,
    question,
    round,
    // By its id: a view may draw a question under other words (the Safe's whole code), and it is still that question's place.
    number: round.questions.findIndex((one) => one.id === question.id) + 1,
    roundPlace: roundPlace(env, round),
    reveal: isRevealed,
    phase,
    ui: env.parts,
    labels,
    ...(clock === undefined ? {} : { clock }),
    ...(env.mediaUrl ? { mediaUrl: env.mediaUrl } : {}),
    entryOf: env.entryOf,
    ...(media ? { media } : {}),
  });
}

/**
 * The host's answer card of a question screen. Played alone, a question answered on the slide keeps its right answer
 * for the answer slides after the round's questions (SOLO-SPEC §6 Q2): the person answers in the host's panel (S12),
 * so the card says so instead. A round scored by hand (S9) keeps the answer: there the person is their own host.
 */
function questionAnswer(context: ViewContext): HostAnswer | string | null {
  const { env, state, question, screen } = context;
  const isAsked = question !== undefined && isSolo(state) && screen.shootout !== true && isSoloQuestion(state, question.id, soloQuiz(env.file.quiz, env.lang));
  return isAsked ? env.t("solo.answerLater") : hostAnswer(context);
}

/** The smallest a crowded slide is drawn at, against its normal size. */
const FIT_MIN = 0.5;
const FIT_STEP = 0.05;

/** The smallest a question is drawn beside its round's picture at full size (the Safe's vault): the picture yields first. */
const BESIDE_ART_MIN = 0.7;

/** The texts of a question's slide the room must read, whatever is around them. */
const QUESTION_TEXTS = ".quiz-slide-prompt, .quiz-slide-option-text";

/** The canvas's own size on this layout (`--qp-zoom`: larger on an upright screen, smaller beside a round's picture). */
const layoutZoom = (canvas: HTMLElement): number => Number(getComputedStyle(canvas).getPropertyValue("--qp-zoom")) || 1;

/**
 * Makes a slide's content fit its height: the texts give way first (render/fit.ts), and when even their smallest is not
 * enough the whole slide is drawn smaller, step by step, until nothing is cut off. A slide that fits is left at its full
 * size. The size is the canvas's `zoom`: the stylesheet names the layout's own (`--qp-zoom`) and this sets the number — a
 * plain number, which every engine that knows `zoom` takes.
 */
function fitWhole(slide: HTMLElement, canvas: HTMLElement): void {
  fitSlideText(slide);
  const base = layoutZoom(canvas);
  for (let fit = 1; fit >= FIT_MIN; fit -= FIT_STEP) {
    canvas.style.setProperty("zoom", (base * fit).toFixed(3));
    if (canvas.scrollHeight <= canvas.clientHeight + 1) return;
  }
}

/**
 * The smallest a question's texts may be drawn at, against their normal size, and still be readable: none under the
 * stage's least size, except one its layout already sets smaller, which stays as it is.
 */
function readableFit(root: HTMLElement, canvas: HTMLElement): number {
  const least = leastSize(root) / layoutZoom(canvas);
  return Math.max(0, ...[...canvas.querySelectorAll(QUESTION_TEXTS)].map((text) => shareOf(least, text)));
}

/**
 * Fits the slide of a view. A question's texts are not drawn under the stage's least size while something around them
 * can give way (views/give-way.ts): the round's picture, the row at the view's foot.
 * @param root - the slide's view
 */
export function fitSlide(root: HTMLElement): void {
  const canvas = root.querySelector<HTMLElement>(".quiz-slide-canvas");
  const slide = canvas?.closest<HTMLElement>(".quiz-slide");
  if (!canvas || !slide) return;
  canvas.style.removeProperty("zoom");
  if (slide.hasAttribute("data-reveal")) {
    fitWhole(slide, canvas);
    return;
  }
  const least = readableFit(root, canvas);
  const besideArt = slide.querySelector(".quiz-slide-art") === null ? least : Math.max(least, BESIDE_ART_MIN);
  giveWay(root, (isLast) => {
    if (!isLast) return fitSlideText(slide, root.hasAttribute("data-gives") ? least : besideArt);
    fitWhole(slide, canvas);
    return true;
  });
}

/**
 * The view of a question's slide: the slide in the middle of the stage, the kind's colour glowing
 * from the stage's own corner (the slide keeps a slide's width on a very wide screen).
 * @param context - a question or answer screen
 * @param slide - the slide, from {@link slideOf}
 */
export function slideView({ env, state, question }: ViewContext, slide: HTMLElement | null): DrawnView {
  const root = viewRoot("slide-view", slide ?? "");
  root.setAttribute("data-tone", env.parts.kinds.get(question?.kind ?? "")?.tone ?? "none");
  // Played alone nobody reads the question out first: the answer comes in at once (E-13, styles/clock.css).
  root.toggleAttribute("data-solo", isSolo(state));
  return { element: root, layout: () => { fitSlide(root); } };
}

/**
 * The number of the context's question in its round, from 1; 0 when the screen has none.
 * @param context - a question or answer screen
 */
export function questionNumber({ round, question }: ViewContext): number {
  return round && question ? round.questions.indexOf(question) + 1 : 0;
}

/** A question with its timer: the shared slide, the running dial where the time chip is; played alone, answered on it. */
export const questionView: ViewEntry = {
  id: "question",
  // A team added or removed on this screen turns the slide's answer into controls or back into painted text.
  structure: (state) => (isSolo(state) ? "solo" : ""),
  stage: (context) => {
    // In a preview there is no dial: the slide shows the question's time as its chip.
    const slide = slideOf(context, false, context.clock ?? undefined);
    const view = slideView(context, slide);
    // Played alone, the answer is given on the slide: an answer brings the controls up to date, never draws them anew.
    const sync = soloSlide(context, slide);
    return sync ? { ...view, sync } : view;
  },
  // Played alone with the room's window open, the answer is given in the host's panel: the slide with its controls (S12).
  panel: (context) => {
    if (!isSolo(context.state)) return null;
    const slide = slideOf(context, false, undefined);
    const sync = soloSlide(context, slide);
    return sync ? { element: h("div", { class: "qp-panel-slide" }, slide ?? ""), sync } : null;
  },
  answer: questionAnswer,
  tile: (context) => ({ mark: String(questionNumber(context)), name: context.env.t("question.name", { n: questionNumber(context) }), group: context.env.t("tile.questions") }),
};
