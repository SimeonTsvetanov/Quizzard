// A question on the phone (SPEC O3, O5; mock-ups P4a–P4f): where it is, the room's clock — counted down from the room's
// `ends`, never the phone's wall clock (online-core `phoneLeftMs`) — its words and the answer pad of its kind (pads/),
// drawn from the phone's model (states.ts).
import { h } from "../dom.ts";
import { followKeyboard } from "../pads/keyboard.ts";
import { padFor } from "../pads/index.ts";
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

/**
 * Builds the question's screen: where it is, the clock, the words and the pad of its kind, drawn from the phone's model
 * at every change and every tick of the clock (the pad locks itself at 0; only the room makes the answer final).
 * @param context - the page's words, state, draft, actions and the room's clock
 * @param screen - the question screen
 */
export function questionView(context: ViewContext, screen: Extract<Screen, { kind: "question" }>): ViewParts {
  const { say, page, draft, actions } = context;
  const { question } = screen;
  const clock = clockFace(say);
  const meta = h("div", { class: "join-q-meta" }, h("span", {}, say("question.where", { no: question.no, of: question.of })), clock.element);
  const words = h("h1", { class: "join-q-text", tabindex: "-1" }, question.text);
  let sync = (): void => undefined;
  const pad = padFor({ say, question, words, draft, give: (given) => actions.answer(question, given), refresh: () => { sync(); } });
  sync = () => {
    const reading = context.clock();
    clock.draw(reading);
    pad.update(padViewOf(page().model, { leftMs: reading?.leftMs ?? null, isDraft: draft.typed?.q === question.id }));
  };
  sync();
  const timer = setInterval(sync, TICK_MS);
  const stopKeyboard = followKeyboard(document.documentElement);
  const { picture } = page().model;
  const top: ViewParts["top"] = picture === null ? { kind: "brand" } : { kind: "team", name: picture.name, hero: picture.hero };
  return {
    top, centre: false, body: [meta, ...pad.body], actions: [...pad.actions],
    update: sync,
    dispose: () => {
      clearInterval(timer);
      stopKeyboard();
      pad.dispose?.();
    },
  };
}
