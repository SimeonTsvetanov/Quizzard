// The "Play online" button's states on the teams screen (online SPEC B1, O9; screens H1, H1b, H1c): ready, busy while
// the room opens, dimmed with its reason offline or when the day's rooms are used up, and the stage's speech bubble
// under it that says why a tap opened no room. Drawn again in place when the state changes — the connection comes
// or goes, a tap ends — because the player draws the teams screen only when the teams change. Part of the Play chunk.
import { h } from "@simeonts/quizzard-quiz-player/kit";
import { CalendarClock, type IconNode, WifiOff, createElement } from "lucide";
import type { OnlineWords } from "../i18n/online.ts";

/** Why the last tap opened no room; `null` = nothing to say. */
export type OfferNote = "full" | "busy" | "offline" | "unreachable" | "failed" | null;

/** What the button shows. */
export interface OfferLook {
  readonly isOpening: boolean;
  /** The device has no connection: the button cannot open a room (H1b). */
  readonly isOffline: boolean;
  readonly note: OfferNote;
}

/**
 * Returns what the bubble says, and whether it says what the button cannot do now (`off`: dimmed, H1b and H1c).
 * @param look - the button's state
 */
export function noteFor(look: OfferLook): { readonly kind: Exclude<OfferNote, null>; readonly off: boolean } | null {
  if (look.isOffline) return { kind: "offline", off: true };
  if (look.note === "full") return { kind: "full", off: true };
  return look.note === null ? null : { kind: look.note, off: false };
}

/** The bubble's mark: the screens on paper show these two; the others are said in words alone. */
const NOTE_MARKS: Partial<Record<Exclude<OfferNote, null>, IconNode>> = { offline: WifiOff, unreachable: WifiOff, full: CalendarClock };

/** Bubbles drawn so far: each gets an id of its own (the host's stage and panel may both show the button). */
let notesDrawn = 0;

/** A drawn button with its bubble, kept to be drawn again in place. */
export interface ShownOffer {
  readonly button: HTMLButtonElement;
  note: HTMLElement | null;
}

/** The button's beta mark, after its label ("Play online (Beta)"; Moni 2026-12-16): made once, kept through redraws. */
function betaMark(button: HTMLButtonElement, label: HTMLElement | null, words: OnlineWords): HTMLElement {
  const drawn = button.querySelector<HTMLElement>(".qp-online-beta");
  if (drawn) return drawn;
  const mark = h("span", { class: "qp-online-beta" }, words.beta);
  if (label) label.after(mark);
  else button.append(mark);
  return mark;
}

/**
 * Draws a button and its bubble as the look says: the bubble follows the button, `aria-describedby` names it.
 * @param shown - the button as drawn, and its bubble
 * @param look - what to show
 * @param words - the game's words
 */
export function drawOffer(shown: ShownOffer, look: OfferLook, words: OnlineWords): void {
  const { button } = shown;
  const label = button.querySelector("span");
  if (label) label.textContent = look.isOpening ? words.opening : words.play;
  betaMark(button, label, words).hidden = look.isOpening;
  button.toggleAttribute("aria-busy", look.isOpening);
  const said = noteFor(look);
  if (look.isOpening || said?.off === true) button.setAttribute("aria-disabled", "true");
  else button.removeAttribute("aria-disabled");
  shown.note?.remove();
  shown.note = null;
  button.removeAttribute("aria-describedby");
  if (said === null || look.isOpening) return;
  notesDrawn += 1;
  const id = `qp-online-note-${String(notesDrawn)}`;
  const mark = NOTE_MARKS[said.kind];
  // Offline is part of the screen (a note); the others answer a tap, so they are said once, politely.
  const note = h("p", { class: "qp-bubble qp-online-note", id, role: said.kind === "offline" ? "note" : "status", "data-online-note": said.kind },
    ...(mark === undefined ? [] : [createElement(mark, { width: 22, height: 22, "stroke-width": 1.75, "aria-hidden": "true" })]),
    h("span", {}, words[said.kind]));
  button.setAttribute("aria-describedby", id);
  button.after(note);
  shown.note = note;
  // The teams' list scrolls inside the stage: a note that lands under its lower edge is brought into sight whole.
  if (note.isConnected) note.scrollIntoView({ block: "nearest" });
}
