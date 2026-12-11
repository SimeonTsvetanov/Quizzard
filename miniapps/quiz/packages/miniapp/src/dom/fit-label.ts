// A button never shows a cut label (Moni 2026-12-11, LEARNINGS): when its words do not fit — a narrow phone, a long
// language, larger text, wider text spacing — a button with a mark shows the mark alone, and its words stay in it,
// visually hidden, as its accessible name. Measured, not guessed: each time the button's size, its words or the fonts
// change, the words are laid out once more in full and the button goes back to them as soon as they fit again.

/** Every button whose label is watched; a button that left the page is dropped at its next resize (to 0 × 0). */
const watched = new Set<HTMLElement>();
/** Buttons to measure in the next frame. */
const pending = new Set<HTMLElement>();
let frame = 0;
let resizes: ResizeObserver | null = null;
let edits: MutationObserver | null = null;

/**
 * Whether a button's words are cut: wider than the room their own box or the button leaves them. The words' own width,
 * not `scrollWidth`: that is rounded to whole pixels, and the browser ends words with "…" a quarter pixel over.
 */
function isCut(button: HTMLElement, label: HTMLElement): boolean {
  const words = document.createRange();
  words.selectNodeContents(label);
  return words.getBoundingClientRect().width > label.getBoundingClientRect().width + 0.01 || button.scrollWidth > button.clientWidth + 1;
}

/** Shows the words when they fit, else the mark alone; the words are laid out in full first, so a button that grew gets them back. */
function fit(button: HTMLElement): void {
  if (!button.isConnected) {
    resizes?.unobserve(button);
    watched.delete(button);
    return;
  }
  const label = button.querySelector<HTMLElement>(":scope > span");
  // Not laid out (inside a closed `<details>`, a hidden part): measured when it shows, which resizes it.
  if (label === null || button.clientWidth === 0) return;
  button.removeAttribute("data-icon-only");
  const isIconOnly = isCut(button, label);
  button.toggleAttribute("data-icon-only", isIconOnly);
  showName(button, label, isIconOnly);
}

/**
 * An icon shown alone names itself on hover, as every icon button does (A-13): its words become its `title` while they
 * are hidden. A title of the button's own is never touched; one set here goes when the words show again.
 */
function showName(button: HTMLElement, label: HTMLElement, isIconOnly: boolean): void {
  const isOwnTitle = button.hasAttribute("title") && !button.hasAttribute("data-fit-title");
  if (isOwnTitle) return;
  button.toggleAttribute("data-fit-title", isIconOnly);
  if (isIconOnly) button.title = label.textContent.trim();
  else button.removeAttribute("title");
}

function flush(): void {
  frame = 0;
  const buttons = [...pending];
  pending.clear();
  for (const button of buttons) fit(button);
}

/** Measures in the next frame: a size changed inside a ResizeObserver's own callback is reported as an error. */
function schedule(buttons: Iterable<HTMLElement>): void {
  for (const button of buttons) pending.add(button);
  if (frame === 0 && pending.size > 0) frame = requestAnimationFrame(flush);
}

/** The observers, made once for every button of the creator. */
function observers(): { readonly resizes: ResizeObserver; readonly edits: MutationObserver } {
  if (resizes === null || edits === null) {
    resizes = new ResizeObserver((entries) => { schedule(entries.map((entry) => entry.target as HTMLElement)); });
    // Words that change in place (an export's progress, Preview ↔ Hide preview) are measured again.
    edits = new MutationObserver((records) => {
      const buttons = records.map(({ target }) => (target instanceof Element ? target : target.parentElement)?.closest<HTMLElement>("[data-fit-label]") ?? null);
      schedule(buttons.filter((button) => button !== null));
    });
    // A font that lands late changes every label's width; so does a stylesheet added later — a lazy part's own CSS, or
    // a person's text spacing (WCAG 1.4.12 tools add theirs to the head): neither resizes a button of fixed width.
    (document.fonts as FontFaceSet | undefined)?.addEventListener("loadingdone", () => { schedule(watched); });
    new MutationObserver(() => { schedule(watched); }).observe(document.head, { childList: true });
  }
  return { resizes, edits };
}

/**
 * Keeps a button's words whole: while they do not fit, the button shows only its mark (`data-icon-only`, base.css)
 * and the words stay its accessible name. Only for a button with a mark and its words in a `<span>` of its own.
 * @param button - the button; it may be off the page yet: it is measured once it is laid out
 */
export function fitLabel(button: HTMLElement): void {
  if (button.querySelector(":scope > svg") === null || button.querySelector(":scope > span") === null) return;
  // A document without layout (the unit tests' jsdom) has nothing to measure.
  if (typeof ResizeObserver === "undefined") return;
  const watch = observers();
  button.setAttribute("data-fit-label", "");
  watched.add(button);
  watch.resizes.observe(button);
  watch.edits.observe(button, { childList: true, characterData: true, subtree: true });
}
