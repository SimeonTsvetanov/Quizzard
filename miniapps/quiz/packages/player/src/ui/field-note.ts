// A short note next to a field (the score entry's stepper, views/stepper.ts): what a typed value was counted as, or why
// it was refused (C-06 of the 2026-12-11 audit). One note in the player at a time, drawn over the stage just above the
// field — a score row has no room of its own for a line, and a note in the row would move the rows. Read out politely
// and tied to the field (`aria-describedby`); gone when the field says nothing more, a few seconds after the field is
// left, at a press elsewhere, and when the list under it scrolls.
import { h } from "../render/h.ts";

/** How long a note stays after its field is left. */
const AFTER_BLUR_MS = 4000;
const NOTE_ID = "qp-field-note";

let note: HTMLElement | null = null;
let timer = 0;
let away = new AbortController();

function hide(): void {
  window.clearTimeout(timer);
  away.abort();
  if (note) {
    note.hidden = true;
    note.textContent = "";
  }
  document.querySelector(`[aria-describedby="${NOTE_ID}"]`)?.removeAttribute("aria-describedby");
}

/** Stands the note over the middle of the field (under it when there is no room above), inside the player. */
function place(field: HTMLElement, player: HTMLElement, shown: HTMLElement): void {
  const box = field.getBoundingClientRect();
  const frame = player.getBoundingClientRect();
  const isBelow = box.top - frame.top < shown.offsetHeight + 8;
  shown.style.left = `${String(box.left - frame.left + box.width / 2)}px`;
  shown.style.top = `${String((isBelow ? box.bottom : box.top) - frame.top)}px`;
  shown.toggleAttribute("data-below", isBelow);
}

/**
 * Shows a note next to a field, or takes it away (`text` empty).
 * @param field - the field it speaks of, in a player
 * @param text - the note
 */
export function showFieldNote(field: HTMLElement, text: string): void {
  hide();
  const player = field.closest<HTMLElement>(".qp-player");
  if (text === "" || player === null) return;
  note ??= h("p", { class: "qp-field-note", id: NOTE_ID, role: "status" });
  // In the player first, then the words: a live region that comes with its text is often not read out.
  if (note.parentElement !== player) player.append(note);
  note.hidden = false;
  note.textContent = text;
  field.setAttribute("aria-describedby", NOTE_ID);
  place(field, player, note);
  away = new AbortController();
  const { signal } = away;
  // A list that scrolls or a window that changes moves the field away from its note.
  for (const name of ["scroll", "resize"]) window.addEventListener(name, hide, { capture: true, signal });
  // A press anywhere else (Next, another row) leaves the field's note behind.
  document.addEventListener("pointerdown", (event) => { if (event.target !== field) hide(); }, { capture: true, signal });
  field.addEventListener("blur", () => { timer = window.setTimeout(hide, AFTER_BLUR_MS); }, { signal });
  field.addEventListener("focus", () => { window.clearTimeout(timer); }, { signal });
}
