// The phone page's DOM helpers: a tiny element builder (the player's render/h.ts, which this page may not import — online
// ARCHITECTURE §1) and its few Lucide marks (ISC), drawn as the player draws them: stroke 1.75, currentColor, hidden.
// Text always goes in as text nodes, never parsed as markup (the page's CSP has no inline anything).
import { ArrowRight, Check, ChevronRight, CircleAlert, CircleCheck, CircleX, Hourglass, Info, LoaderCircle, Lock, Minus, Radio, TimerOff, UserX, createElement } from "lucide";

/** The marks the page draws. */
const ICONS = {
  alert: CircleAlert, busy: LoaderCircle, check: Check, closed: Lock, forward: ArrowRight, info: Info, live: Radio, none: Minus, open: ChevronRight, removed: UserX,
  right: CircleCheck, timeUp: TimerOff, waiting: Hourglass, wrong: CircleX,
} as const;

/** A mark of the phone page. */
export type PhoneIcon = keyof typeof ICONS;

/**
 * Creates an element with string attributes and children.
 * @param tag - the element name
 * @param props - attributes; `class` sets `className`
 * @param children - nodes or text (text becomes a text node, never markup)
 */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Readonly<Record<string, string>> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (name === "class") element.className = value;
    else element.setAttribute(name, value);
  }
  element.append(...children);
  return element;
}

/**
 * Returns the SVG element of a mark.
 * @param name - the mark
 * @param size - width and height in px
 */
export function icon(name: PhoneIcon, size = 20): SVGElement {
  return createElement(ICONS[name], { width: size, height: size, "stroke-width": 1.75, "aria-hidden": "true" });
}
