// A question on the phone (SPEC O3, O5; mock-ups P4a–P4f): where it is, the room's clock — counted down from the room's
// `ends`, never the phone's wall clock (online-core `phoneLeftMs`) — its words and the answer pad of its kind (pads/),
// drawn from the phone's model (states.ts); or a screen of several questions at once, the Golden pyramid's (PLAN ON-06c).
import type { PhoneQuestion } from "@simeonts/quizzard-quiz-online-core";
import { h } from "../dom.ts";
import { followKeyboard } from "../pads/keyboard.ts";
import { padFor } from "../pads/index.ts";
import { pyramidScreen } from "../pads/pyramid-screen.ts";
import { padViewOf } from "../states.ts";
import type { Screen } from "../screen.ts";
import type { ClockReading, ViewContext } from "./context.ts";
import type { Say, ViewParts } from "./frame.ts";

const SVG = "http://www.w3.org/2000/svg";
/** The ring's length: 2π × its radius of 22 (question.css `stroke-dasharray`). */
const RING = 138.2;
/** At or under this many seconds the clock turns to the warning colour. */
const LOW_SECONDS = 5;
/** How often the clock is redrawn, in ms. */
const TICK_MS = 250;

/** An element in the SVG namespace with its attributes. */
function svg(tag: string, attributes: Readonly<Record<string, string>>): SVGElement {
  const element = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  return element;
}

/** The room's clock: a ring that empties and the seconds left; hidden while no clock runs. */
function clockFace(say: Say): { readonly element: HTMLElement; draw(reading: ClockReading | null): void } {
  const left = svg("circle", { class: "join-clock-left", cx: "26", cy: "26", r: "22" });
  const ring = svg("svg", { viewBox: "0 0 52 52", "aria-hidden": "true" });
  ring.append(svg("circle", { class: "join-clock-track", cx: "26", cy: "26", r: "22" }), left);
  const seconds = document.createTextNode("");
  const element = h("span", { class: "join-clock", role: "timer" }, ring, seconds);
  return {
    element,
    draw(reading) {
      element.hidden = reading === null;
      if (reading === null) return;
      const whole = Math.ceil(reading.leftMs / 1000);
      seconds.textContent = String(whole);
      element.setAttribute("aria-label", say("question.left", { seconds: whole }));
      element.toggleAttribute("data-low", whole <= LOW_SECONDS);
      const gone = reading.totalMs > 0 ? 1 - reading.leftMs / reading.totalMs : 1;
      left.setAttribute("stroke-dashoffset", String(Math.round(RING * gone * 10) / 10));
    },
  };
}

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
    top, centre: false, body: [meta, ...answers.body], actions: [...answers.actions], layers: answers.layers,
    update: sync,
    dispose: () => {
      clearInterval(timer);
      stopKeyboard();
      answers.dispose?.();
    },
  };
}
