// Small DOM parts of the host's online views, made of the player's own: a team's hero figure (the heroes' API), the
// teams list's round remove button, the QR code as an SVG built node by node (no markup is parsed: CSP, no HTML sinks)
// and the host player's root, where its dialogs open.
import type { HeroId } from "@simeonts/quizzard-quiz-player";
import { type PlayEnv, h, icon } from "@simeonts/quizzard-quiz-player/kit";
import type { QrCode } from "./host-ui.ts";

const SVG_NS = "http://www.w3.org/2000/svg";

/**
 * Returns a team's hero, still, as the teams list draws it; `null` when the heroes are not here (the caller draws the
 * team's number instead) or the hero is not one this version has. Asks for the heroes when they are not here: each
 * phone picked one, so they show online even when the host's game has them off; the player draws its stage again
 * once they come.
 * @param env - the game's fixed parts (its heroes)
 * @param hero - the hero's id, as the phone chose it
 * @param colour - the team's colour, 0–11
 */
export function teamFigure(env: PlayEnv, hero: string, colour: number): HTMLElement | null {
  const api = env.cast.get();
  if (api === null) {
    env.cast.want();
    return null;
  }
  try {
    // Because figure() refuses an id or a colour it does not know: that throw is caught here.
    return api.figure({ hero: hero as HeroId, colour, mode: "still" }).element;
  } catch {
    // Because a phone of a newer version may have picked a hero this one lacks: its number stands in.
    return null;
  }
}

/**
 * Returns a team's place in a disc, where its hero would stand (the teams list's `.qp-team-number`).
 * @param n - the place, from 1
 */
export function teamNumber(n: number): HTMLElement {
  return h("span", { class: "qp-team-number", "aria-hidden": "true" }, String(n));
}

/**
 * Returns the teams list's round ✕ button.
 * @param label - its name: "Remove Owls"
 * @param props - more attributes
 */
export function removeButton(label: string, props: Readonly<Record<string, string>> = {}): HTMLButtonElement {
  return h("button", { type: "button", class: "qp-round-button qp-team-remove", "aria-label": label, title: label, ...props }, icon("x", 24));
}

/**
 * Returns a QR code as an SVG image: the dark modules in the text colour, the plate left to its box (always white, so
 * a camera reads it in the dark theme too).
 * @param code - the modules
 * @param label - its accessible name
 */
export function qrImage(code: QrCode, label: string): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  const side = String(code.side);
  svg.setAttribute("class", "qp-lobby-qr-code");
  svg.setAttribute("viewBox", `0 0 ${side} ${side}`);
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", label);
  svg.setAttribute("shape-rendering", "crispEdges");
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("fill", "currentColor");
  path.setAttribute("d", code.path);
  svg.append(path);
  return svg;
}

/** Returns the host's player root (its dialogs open inside it, also in full screen); `null` when none is on the page. */
export function hostRoot(): HTMLElement | null {
  // No page at all under the session's tests (Node): nothing to ask in.
  return typeof document === "undefined" ? null : document.querySelector<HTMLElement>('.qp-player[data-role="host"]');
}
