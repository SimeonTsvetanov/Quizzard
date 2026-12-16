// A question on the phone (SPEC O3, O5; mock-ups P4a–P4f): where it is, the room's clock — counted down from the room's
// `ends`, never the phone's wall clock (online-core `phoneLeftMs`) — its words and the answer pad of its kind (pads/),
// drawn from the phone's model (states.ts); or a screen of several questions at once, the Golden pyramid's (PLAN ON-06c).
import type { PhoneQuestion } from "@simeonts/quizzard-quiz-online-core";
import { h, icon } from "../dom.ts";
import { followKeyboard } from "../pads/keyboard.ts";
import { padFor } from "../pads/index.ts";
import { pyramidScreen } from "../pads/pyramid-screen.ts";
import { padViewOf } from "../states.ts";
import type { Screen } from "../screen.ts";
import { TICK_MS, clockFace } from "./clock.ts";
import type { ViewContext } from "./context.ts";
import type { Say, ViewParts } from "./frame.ts";

/** The answers under the question's place and clock, drawn from the model at every change and tick of the clock. */
interface Answers {
  readonly body: readonly Node[];
  readonly actions: readonly Node[];
  readonly layers: readonly Node[];
  /** Draws the pads with the room's clock as the page reads it (`null`: none runs). */
  readonly sync: (leftMs: number | null) => void;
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
  const pad = padFor({ say, question, words, draft, give: (given) => actions.answer(question, given), refresh, isAway: () => isAway(context) });
  return {
    body: pad.body, actions: pad.actions, layers: pad.layers ?? [], dispose: pad.dispose,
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

/**
 * Creates the line that says the quizmaster paused the time (a question still takes answers; a task only waits).
 * @param say - the page's words
 * @param text - the line under "Paused", or `null` for none
 */
export function pausedLine(say: Say, text: string | null): { readonly element: HTMLElement; show(paused: boolean): void } {
  const element = h("p", { class: "join-paused", role: "status", hidden: "" }, icon("timeUp"), h("span", {}, h("strong", {}, say("question.paused")), ...(text === null ? [] : [" ", text])));
  return { element, show: (paused) => { element.hidden = !paused; } };
}

/**
 * Builds the question's screen: where it is, the clock, the words and the pad of its kind — or, for a screen of several
 * questions (P4f), "Golden pyramid" as its title and every question with its field — drawn from the phone's model at
 * every change and every tick of the clock (a pad locks itself at 0; only the room makes the answer final).
 * @param context - the page's words, state, draft, actions and the room's clock
 * @param screen - the question screen
 */
export function questionView(context: ViewContext, screen: Extract<Screen, { kind: "question" }>): ViewParts {
  const { say, page } = context;
  const [first, ...more] = screen.questions;
  if (first === undefined) throw new Error("a question screen without a question");
  const clock = clockFace(say);
  let sync = (): void => undefined;
  const answers = more.length === 0 ? oneQuestion(context, first, () => { sync(); }) : severalQuestions(context, first, screen.questions);
  // Several questions: the screen's title is the round's ("Golden pyramid"), each question an `h2` under it.
  const where = more.length === 0 ? h("span", {}, say("question.where", { no: first.no, of: first.of })) : h("h1", { class: "join-q-kind", tabindex: "-1" }, say("question.pyramid"));
  const meta = h("div", { class: "join-q-meta" }, where, clock.element);
  const paused = pausedLine(say, say("question.pausedText"));
  paused.show(screen.paused);
  sync = () => {
    const reading = context.clock();
    clock.draw(reading);
    answers.sync(reading?.leftMs ?? null);
  };
  sync();
  const timer = setInterval(sync, TICK_MS);
  const stopKeyboard = followKeyboard(document.documentElement);
  const { picture } = page().model;
  const top: ViewParts["top"] = picture === null ? { kind: "brand" } : { kind: "team", name: picture.name, hero: picture.hero };
  return {
    top, centre: false, body: [meta, paused.element, ...answers.body], actions: [...answers.actions], layers: answers.layers,
    update: (next) => {
      if (next.kind === "question") paused.show(next.paused);
      sync();
    },
    dispose: () => {
      clearInterval(timer);
      stopKeyboard();
      answers.dispose?.();
    },
  };
}
