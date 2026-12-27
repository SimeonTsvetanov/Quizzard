// A question on the phone (SPEC O3, O5; mock-ups P4a–P4f): where it is, the room's clock — counted down from the room's
// `ends`, never the phone's wall clock (online-core `phoneLeftMs`) — its words and the answer pad of its kind (pads/),
// drawn from the phone's model (states.ts); or a screen of several questions at once, the Golden pyramid's (PLAN ON-06c).
// In a round whose answers stay open until its end the strip of its questions stands over the words (strip.ts), and the
// screen may be an earlier question's: no clock of its own, and one main button back to the big screen (round-ways.ts).
import type { PhoneModel, PhoneQuestion } from "@simeonts/quizzard-quiz-online-core";
import { h, icon } from "../dom.ts";
import { followKeyboard } from "../pads/keyboard.ts";
import { padFor } from "../pads/index.ts";
import { pyramidScreen } from "../pads/pyramid-screen.ts";
import { isClockSoft, padViewOf } from "../states.ts";
import type { Screen } from "../screen.ts";
import { TICK_MS, clockFace } from "./clock.ts";
import type { ViewContext } from "./context.ts";
import { type Say, type ViewParts, teamTop } from "./frame.ts";
import { roundWays } from "./round-ways.ts";
import { stripView } from "./strip.ts";

/** The answers under the question's place and clock, drawn from the model at every change and tick of the clock. */
interface Answers {
  readonly body: readonly Node[];
  readonly actions: readonly Node[];
  readonly layers: readonly Node[];
  /** Draws the pads with the room's clock as the page reads it (`null`: none runs). */
  readonly sync: (leftMs: number | null) => void;
  /** Sends what is typed and not sent; whether something went out. */
  readonly flush?: (() => boolean) | undefined;
  readonly dispose?: (() => void) | undefined;
}

/** Whether the room is out of reach now: the link is not on (lost, or coming back). */
function isAway(context: ViewContext): boolean {
  return context.page().model.link !== "on";
}

/** One question: the pad of its kind, under its words (the screen's `h1`). */
function oneQuestion(context: ViewContext, question: PhoneQuestion, refresh: () => void): Answers {
  const { say, page, draft, actions } = context;
  const words = h("h1", { class: "join-q-text", tabindex: "-1" }, question.text);
  const pad = padFor({ say, question, words, draft, isUntilRound: isClockSoft(page().model), give: (given) => actions.answer(question, given), refresh, isAway: () => isAway(context) });
  return {
    body: pad.body, actions: pad.actions, layers: pad.layers ?? [], flush: pad.flush, dispose: pad.dispose,
    sync: (leftMs) => { pad.update(padViewOf(page().model, { leftMs, isDraft: draft.typed?.q === question.id, q: question.id })); },
  };
}

/** Several questions on one screen (the Golden pyramid's): each with its field, one save line (pyramid-screen.ts). */
function severalQuestions(context: ViewContext, first: PhoneQuestion, questions: readonly PhoneQuestion[]): Answers {
  const { say, page, actions } = context;
  const pad = pyramidScreen({ say, first, questions, give: (question, given) => actions.answer(question, given), isAway: () => isAway(context) });
  return {
    body: pad.body, actions: pad.actions, layers: pad.layers, dispose: pad.dispose,
    sync: (leftMs) => { pad.update(questions.map((question) => padViewOf(page().model, { leftMs, isDraft: false, q: question.id }))); },
  };
}

/** Whether the question on the big screen has a clock: the strip then keeps its place on the questions without one. */
function isTimed(model: PhoneModel): boolean {
  const show = model.picture?.show;
  return show?.at === "question" && show.clock !== null;
}

/**
 * Creates the line that says the quizmaster paused the time (a question still takes answers; a task only waits).
 * @param say - the page's words
 * @param text - the line under "Paused", or `null` for none
 */
export function pausedLine(say: Say, text: string | null): { readonly element: HTMLElement; show(paused: boolean): void } {
  const element = h("p", { class: "join-paused", role: "status", hidden: "" }, icon("timeUp"), h("span", {}, h("strong", {}, say("question.paused")), ...(text === null ? [] : [" ", text])));
  return { element, show: (paused) => { element.hidden = !paused; } };
}

/** Runs `send` once: the screen that takes this one's place asks again while what went out is being drawn. */
function once(send: (() => boolean) | undefined): () => boolean {
  let isDone = false;
  return () => {
    if (isDone) return false;
    isDone = true;
    return send?.() ?? false;
  };
}

/** Where the question is and its clock; on a screen of several, the round's title ("Golden pyramid"), each question an `h2` under it. */
function metaRow(say: Say, first: PhoneQuestion, isSeveral: boolean, clock: HTMLElement): HTMLElement {
  const where = isSeveral ? h("h1", { class: "join-q-kind", tabindex: "-1" }, say("question.pyramid")) : h("span", {}, say("question.where", { no: first.no, of: first.of }));
  return h("div", { class: "join-q-meta" }, where, clock);
}

/**
 * Builds the question's screen: where it is, the clock, the round's strip, the words and the pad of its kind — or, for a
 * screen of several questions (P4f), "Golden pyramid" as its title and every question with its field — drawn from the
 * phone's model at every change and every tick of the clock (a pad locks itself at 0, unless its round takes answers
 * until it ends; only the room makes an answer final). The question on the big screen can become an earlier one while
 * the team is on it: the screen stays and only what is around the pad changes.
 * @param context - the page's words, state, draft, actions and the room's clock
 * @param screen - the question screen
 */
export function questionView(context: ViewContext, screen: Extract<Screen, { kind: "question" }>): ViewParts {
  const { say, page, actions, lang } = context;
  const [first] = screen.questions;
  if (first === undefined) throw new Error("a question screen without a question");
  const isSeveral = screen.questions.length > 1;
  let current = screen;
  const clock = clockFace(say);
  const strip = stripView(say, actions.open);
  const ways = roundWays({ say, lang, open: actions.open });
  let sync = (): void => undefined;
  const answers = isSeveral ? severalQuestions(context, first, screen.questions) : oneQuestion(context, first, () => { sync(); });
  const meta = metaRow(say, first, isSeveral, clock.element);
  const paused = pausedLine(say, say("question.pausedText"));
  sync = () => {
    const reading = context.clock();
    // An earlier question has no time of its own: the room's clock is the big screen's.
    const isLive = current.strip?.isLive !== false;
    clock.draw(isLive ? reading : null);
    ways.draw(current.strip, reading);
    answers.sync(isLive ? (reading?.leftMs ?? null) : null);
  };
  const draw = (next: typeof screen): void => {
    current = next;
    strip.draw(next.strip);
    meta.toggleAttribute("data-timed", next.strip !== null && isTimed(page().model));
    paused.show(next.paused && next.strip?.isLive !== false);
    sync();
  };
  draw(screen);
  const timer = setInterval(sync, TICK_MS);
  const stopKeyboard = followKeyboard(document.documentElement);
  return {
    top: teamTop(page().model), centre: false, body: [meta, strip.element, paused.element, ...answers.body, ways.todo, ways.said], actions: [...answers.actions, ways.back], layers: answers.layers,
    update: (next) => { if (next.kind === "question") draw(next); },
    flush: once(answers.flush),
    dispose: () => {
      clearInterval(timer);
      stopKeyboard();
      answers.dispose?.();
    },
  };
}
