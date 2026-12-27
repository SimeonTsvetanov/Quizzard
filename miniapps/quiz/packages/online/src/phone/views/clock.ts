// The room's clock on the phone (SPEC O5; mock-ups P4a–P4f): a ring that empties and the time left, as the stage's dial
// draws it — counted down from the room's `ends`, never the phone's wall clock (run.ts `clockNow`). A question's and a
// task's clock sit beside its number; a break's is the screen's big sign (`big`); on an earlier question of the round the
// clock of the one on the big screen is small, in the button that goes back to it (`mini`).
import { h } from "../dom.ts";
import type { ClockReading } from "./context.ts";
import type { Say } from "./frame.ts";

const SVG = "http://www.w3.org/2000/svg";
/** The ring's length: 2π × its radius of 22 (question.css `stroke-dasharray`). */
const RING = 138.2;
/** At or under this many seconds the clock turns to the warning colour. */
const LOW_SECONDS = 5;
/** From this many seconds the clock writes minutes and seconds ("4:05"). */
const MINUTE = 60;
/** How often a clock is redrawn, in ms. */
export const TICK_MS = 250;

/** An element in the SVG namespace with its attributes. */
function svg(tag: string, attributes: Readonly<Record<string, string>>): SVGElement {
  const element = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  return element;
}

/**
 * Returns the time left as the clock writes it: seconds, or minutes and seconds from a minute on.
 * @param seconds - whole seconds left
 */
export function clockText(seconds: number): string {
  if (seconds < MINUTE) return String(seconds);
  return `${String(Math.floor(seconds / MINUTE))}:${String(seconds % MINUTE).padStart(2, "0")}`;
}

/** A clock's size: beside a question's number, the screen's big sign, or small in a button. */
export type ClockSize = "beside" | "big" | "mini";

/** The classes of each size (question.css, stage.css, strip.css). */
const CLASSES: Readonly<Record<ClockSize, string>> = { beside: "join-clock", big: "join-clock join-clock--big", mini: "join-clock join-clock--mini" };

/** A clock on the page and how it is drawn. */
export interface ClockFace {
  readonly element: HTMLElement;
  /** Draws the reading; hidden while no clock runs (`null`). */
  draw(reading: ClockReading | null): void;
}

/**
 * Creates the room's clock: a ring that empties and the time left; hidden while no clock runs.
 * @param say - the page's words
 * @param size - `big` = the screen's sign (a break); `mini` = in a button, hidden from a screen reader, whose words the
 *   seconds would change at every tick
 */
export function clockFace(say: Say, size: ClockSize = "beside"): ClockFace {
  const left = svg("circle", { class: "join-clock-left", cx: "26", cy: "26", r: "22" });
  const ring = svg("svg", { viewBox: "0 0 52 52", "aria-hidden": "true" });
  ring.append(svg("circle", { class: "join-clock-track", cx: "26", cy: "26", r: "22" }), left);
  const seconds = h("span", { class: "join-clock-text" });
  const element = h("span", { class: CLASSES[size], ...(size === "mini" ? { "aria-hidden": "true" } : { role: "timer" }) }, ring, seconds);
  return {
    element,
    draw(reading) {
      element.hidden = reading === null;
      if (reading === null) return;
      const whole = Math.ceil(reading.leftMs / 1000);
      seconds.textContent = clockText(whole);
      element.toggleAttribute("data-long", whole >= MINUTE);
      if (size !== "mini") element.setAttribute("aria-label", say("question.left", { seconds: whole }));
      element.toggleAttribute("data-low", whole <= LOW_SECONDS);
      const gone = reading.totalMs > 0 ? 1 - reading.leftMs / reading.totalMs : 1;
      left.setAttribute("stroke-dashoffset", String(Math.round(RING * gone * 10) / 10));
    },
  };
}
