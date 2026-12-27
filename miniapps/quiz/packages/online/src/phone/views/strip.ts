// The strip of the open round's questions (docs/online/EARLIER-ANSWERS.md §4; mock-ups P9a–P9c): a chip per question shown
// so far, wrapping to a next row, never scrolling sideways. The one the phone shows is filled, the one on the big screen
// has its own mark, and under each number stands how its answer is — shapes, and the chip's name says them in words.
// Changed in place, so a chip keeps the focus while the answers and the big screen move on.
import { h, icon, type PhoneIcon } from "../dom.ts";
import type { PhoneTextKey } from "../i18n/index.ts";
import type { Chip, ChipState, Strip } from "../viewing.ts";
import type { Say } from "./frame.ts";

/** Each state's mark and the chip's name. */
const STATES: Readonly<Record<ChipState, { readonly mark: PhoneIcon; readonly name: PhoneTextKey }>> = {
  answered: { mark: "check", name: "strip.answered" },
  sending: { mark: "busy", name: "strip.sending" },
  unsaved: { mark: "alert", name: "strip.unsaved" },
  empty: { mark: "none", name: "strip.empty" },
};

/** The marks under a chip's number: the big screen's, then the answer's — no "no answer" for the question just asked. */
function marksOf({ state, isLive }: Chip): readonly PhoneIcon[] {
  const answer = STATES[state].mark;
  if (!isLive) return [answer];
  return state === "empty" ? ["live"] : ["live", answer];
}

/** Draws a chip's number, marks, name and state. */
function drawChip(button: HTMLButtonElement, chip: Chip, say: Say): void {
  const name = say(STATES[chip.state].name, { no: chip.no });
  button.dataset["q"] = chip.q;
  button.dataset["state"] = chip.state;
  button.toggleAttribute("data-live", chip.isLive);
  button.setAttribute("aria-label", chip.isLive ? say("strip.live", { name }) : name);
  if (chip.isViewed) button.setAttribute("aria-current", "true");
  else button.removeAttribute("aria-current");
  button.replaceChildren(String(chip.no), h("span", { class: "join-strip-marks" }, ...marksOf(chip).map((mark) => icon(mark, 16))));
}

/** The strip on the page and how it is drawn. */
export interface StripView {
  readonly element: HTMLElement;
  /** Draws the round's questions; hidden while there is no other question to go to (`null`). */
  draw(strip: Strip | null): void;
}

/**
 * Creates the strip of the round's questions.
 * @param say - the page's words
 * @param onOpen - a chip was tapped: its question's id
 */
export function stripView(say: Say, onOpen: (q: string) => void): StripView {
  const list = h("ul", { class: "join-strip" });
  const element = h("nav", { class: "join-strip-nav", "aria-label": say("strip.label"), hidden: "" }, list);
  const buttons: HTMLButtonElement[] = [];
  let drawn: readonly string[] = [];
  const buttonAt = (index: number): HTMLButtonElement => {
    const known = buttons[index];
    if (known !== undefined) return known;
    const button = h("button", { class: "join-strip-chip", type: "button" });
    button.addEventListener("click", () => { onOpen(button.dataset["q"] ?? ""); });
    buttons.push(button);
    list.append(h("li", {}, button));
    return button;
  };
  return {
    element,
    draw(strip) {
      const chips = strip?.chips ?? [];
      element.hidden = chips.length === 0;
      const keys = chips.map((chip) => JSON.stringify(chip));
      chips.forEach((chip, index) => { if (keys[index] !== drawn[index]) drawChip(buttonAt(index), chip, say); });
      for (const button of buttons.splice(chips.length)) button.parentElement?.remove();
      drawn = keys;
    },
  };
}
