// The award ceremony's props (heroes PLAN §3.6): the trophy — in the winner's raised hand, inside the art so it
// follows the win jump (the unicorn balances it on its horn, catalogue `cup`), or standing on the blocks when the
// win is shared — and the confetti behind the texts. The approved director prototype's shapes and timings, built
// with svg()/h() and coloured by class and tokens (styles/final.css); placed with SVG attributes and CSSOM only.
import { h } from "../../render/h.ts";
import { svg } from "../../render/svg.ts";
import type { HeroEntry } from "../catalogue.ts";
import { boxOf } from "../director/fx.ts";
import { HEROES_MARK } from "../mark.ts";

/** The trophy's outline (handles), gold (bowl and base), stem and shine, centred on x 0 with its foot at y 26. */
const CUP_PATHS = {
  "qh-cup-handles": "M-22-22q-12 0-10 12 2 10 14 12M22-22q12 0 10 12-2 10-14 12",
  "qh-cup-gold": "M-20-28h40v8q0 22-20 26-20-4-20-26zM-15 16h30l3 10h-36z",
  "qh-cup-stem": "M-5 6h10v10h-10z",
  "qh-cup-shine": "M-13-24h5v14q-4-4-5-14z",
} as const;

/** Where the trophy sits when a hero's prop cannot be measured (jsdom; Firefox before the art is rendered). */
const PROP_FALLBACK = { x: 150, y: 60, width: 20, height: 80 };

/** The confetti's colours: tokens of the heroes' palette. */
const CONFETTI_COLOURS = ["--qh-bonk-core", "--qh-mane-violet", "--qh-zap", "--qh-mane-pink", "--qh-mane-mint", "--qh-white"] as const;
/** How many bits of confetti fall. */
const CONFETTI_COUNT = 40;

/** A trophy: `cup` pops in when the winner jumps; `element` is what is put in place. */
export interface Trophy {
  readonly element: SVGElement;
  readonly cup: SVGGElement;
}

/** The trophy's drawing (`.qh-cup`, its origin at the middle of its foot for the pop). */
function cupArt(): SVGGElement {
  return svg("g", { class: "qh-cup" }, ...Object.entries(CUP_PATHS).map(([name, d]) => svg("path", { class: name, d })));
}

/**
 * Puts a trophy in a hero's raised hand: on top of its prop (or the catalogue's `cup` part), inside the art's
 * groups, so the pack's win jump carries it.
 * @param art - the hero's `.ch` root (in the page, to be measured)
 * @param entry - the hero's catalogue entry
 */
export function trophyIn(art: SVGSVGElement, entry: HeroEntry): Trophy {
  const prop = (entry.cup === undefined ? null : art.querySelector(entry.cup.selector)) ?? art.querySelector(".ch-prop") ?? art;
  const box = boxOf(prop, PROP_FALLBACK);
  const x = box.x + box.width / 2 + (entry.cup?.dx ?? 0);
  const cup = cupArt();
  const element = svg("g", { transform: `translate(${x.toFixed(1)} ${(box.y - 34).toFixed(1)}) scale(1.35)` }, cup);
  prop.append(element);
  return { element, cup };
}

/** A trophy on its own, standing on the podium's blocks when the win is shared (placed by the ceremony's layout). */
export function standingTrophy(): Trophy {
  const cup = cupArt();
  return { element: svg("svg", { class: "qh-trophy", "data-qh": HEROES_MARK, viewBox: "-36 -32 72 60", "aria-hidden": "true" }, cup), cup };
}

/**
 * Pops a trophy in: up from small, a little too big, then its size.
 * @param trophy - from trophyIn() or standingTrophy()
 */
export function popTrophy(trophy: Trophy): void {
  trophy.cup.animate([
    { transform: "translateY(30px) scale(.2) rotate(-30deg)", opacity: 0 },
    { transform: "translateY(-6px) scale(1.25) rotate(8deg)", opacity: 1, offset: 0.55 },
    { transform: "none", opacity: 1 },
  ], { duration: 650, easing: "ease-out" });
}

/** Confetti over a view, and how to stop it. */
export interface Confetti {
  readonly element: HTMLElement;
  /** Ends the falling (the bits stay where they are until the view goes). */
  stop(): void;
}

/**
 * Creates the confetti over a view: bits falling from its top to below its bottom, again and again — or, when
 * `isFalling` is false (reduced motion), lying still where they are.
 * @param height - the view's height in layout px
 * @param isFalling - whether the confetti moves
 */
export function createConfetti(height: number, isFalling: boolean): Confetti {
  const element = h("span", { class: "qh-confetti", "data-qh": HEROES_MARK, "aria-hidden": "true" });
  const falls: Animation[] = [];
  for (let index = 0; index < CONFETTI_COUNT; index += 1) {
    const bit = h("i");
    bit.style.setProperty("left", `${String((index * 37 + 11) % 100)}%`);
    bit.style.setProperty("background", `var(${CONFETTI_COLOURS[index % CONFETTI_COLOURS.length] ?? "--qh-white"})`);
    element.append(bit);
    if (!isFalling) {
      bit.style.setProperty("top", `${String(((index * 53) % 85) + 5)}%`);
      bit.style.setProperty("rotate", `${String((index * 47) % 180)}deg`);
      continue;
    }
    falls.push(bit.animate([
      { transform: "none" },
      { transform: `translate(${String(((index % 5) - 2) * 14)}px, ${String(height + 30)}px) rotate(${String(360 + index * 40)}deg)` },
    ], { duration: 2200 + ((index * 173) % 1600), delay: (index * 97) % 1800, iterations: Infinity, easing: "linear", fill: "backwards" }));
  }
  return { element, stop: () => { for (const fall of falls) fall.cancel(); } };
}
