// A row of buttons that is one Tab stop (WAI-ARIA toolbar, roving tabindex): ← and → move between its buttons, Home
// and End go to its ends, Tab goes on to the next part of the page. A card's actions are six buttons; as six Tab stops
// each, five rounds took 55 presses to reach the first question (audit 2026-12-11, A-02). Used by card-actions.ts.

/** The keys that move the focus, and where to: one place, or an end. */
const MOVES: Readonly<Record<string, "previous" | "next" | "first" | "last">> = { ArrowLeft: "previous", ArrowRight: "next", Home: "first", End: "last" };

/** The buttons of the row that can take the focus, in order. */
function reachable(row: HTMLElement): HTMLButtonElement[] {
  return [...row.querySelectorAll<HTMLButtonElement>("button")].filter((button) => !button.disabled && !button.hidden);
}

/** Makes `current` the row's one Tab stop. */
function settle(row: HTMLElement, current: HTMLButtonElement | undefined): void {
  for (const button of row.querySelectorAll<HTMLButtonElement>("button")) button.tabIndex = button === current ? 0 : -1;
}

/** The button a key leads to from `index` among `buttons` (round the ends, as a toolbar may). */
function target(buttons: readonly HTMLButtonElement[], index: number, move: (typeof MOVES)[string]): HTMLButtonElement | undefined {
  switch (move) {
    case "first":
      return buttons[0];
    case "last":
      return buttons.at(-1);
    case "previous":
      return buttons.at((index - 1) % buttons.length);
    case "next":
      return buttons[(index + 1) % buttons.length];
    default:
      return undefined;
  }
}

/**
 * Makes a row of buttons a toolbar with one Tab stop: its first button that can be pressed, then the one last focused.
 * The ↑ and ↓ keys are left to the buttons (a card's handle moves its card with them).
 * @param row - the element around the buttons
 * @param label - what the buttons are for, read when the focus enters the row
 */
export function makeToolbar(row: HTMLElement, label: string): void {
  row.setAttribute("role", "toolbar");
  row.setAttribute("aria-label", label);
  settle(row, reachable(row)[0]);
  // Whatever brings the focus in — Tab, a click, a redraw that focuses a button — that button becomes the stop.
  row.addEventListener("focusin", (event) => {
    if (event.target instanceof HTMLButtonElement && row.contains(event.target)) settle(row, event.target);
  });
  row.addEventListener("keydown", (event) => {
    const move = MOVES[event.key];
    const buttons = reachable(row);
    const index = event.target instanceof HTMLButtonElement ? buttons.indexOf(event.target) : -1;
    if (move === undefined || index === -1 || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    target(buttons, index, move)?.focus();
  });
}
