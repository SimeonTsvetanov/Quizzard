// The on-screen keyboard (SPEC O10; mock-ups P4c-kb, P4f-kb): with it up, the question, the field and its save line stay
// in sight. Chrome on Android shrinks the page itself (the viewport's `interactive-widget=resizes-content`); Safari on
// iPhone does not, so the visible height is read from `visualViewport`: the page gets it as `--join-visible` (the
// pyramid's window fits into it), and the field being typed in is scrolled back into sight when the keyboard moves. Two
// more things are told to the styles: how much of the page the keyboard covers (`--join-keyboard`, 0 where the page
// shrinks: the bar of actions stands over it), and that little height is left on a phone held upright (`data-keyboard`).

/** The CSS property the visible height is written to, in px. */
export const VISIBLE_HEIGHT = "--join-visible";

/** The CSS property with the height the keyboard covers at the page's bottom, in px. */
const COVERED_HEIGHT = "--join-keyboard";
/** The attribute the root has while a keyboard leaves little of an upright phone's screen. */
const KEYBOARD_UP = "keyboard";
/** Less height than this on a page no wider than it is a phone with its keyboard up: no phone's whole screen is so low. */
const LOW_HEIGHT = 480;

/** How much of the page's bottom is covered; a page zoomed in shows less of itself without any keyboard. */
function coveredBy(viewport: VisualViewport): number {
  return viewport.scale > 1.01 ? 0 : Math.max(0, Math.round(window.innerHeight - viewport.height - viewport.offsetTop));
}

/** Tells the styles where the keyboard is. */
function writeKeyboard(root: HTMLElement, viewport: VisualViewport): void {
  root.style.setProperty(COVERED_HEIGHT, `${String(coveredBy(viewport))}px`);
  const isUp = viewport.scale <= 1.01 && viewport.height < LOW_HEIGHT && window.innerWidth < LOW_HEIGHT;
  if (isUp) root.dataset[KEYBOARD_UP] = "";
  else root.removeAttribute(`data-${KEYBOARD_UP}`);
}

/**
 * Follows the visual viewport while a question is on show; does nothing where the browser has none.
 * @param root - the page's root (`.join-page`), which gets the visible height
 * @returns what stops following it
 */
export function followKeyboard(root: HTMLElement): () => void {
  const viewport = window.visualViewport;
  // `== null`: the type says `null`, a DOM without it (jsdom) has none at all.
  if (viewport == null) return () => undefined;
  const track = (): void => { writeKeyboard(root, viewport); };
  const follow = (): void => {
    track();
    root.style.setProperty(VISIBLE_HEIGHT, `${String(Math.round(viewport.height))}px`);
    const focused = document.activeElement;
    if (focused instanceof HTMLInputElement && root.contains(focused)) focused.scrollIntoView({ block: "nearest" });
  };
  follow();
  viewport.addEventListener("resize", follow);
  // Safari moves the visible part over the page while the keyboard is up: the covered part changes with it.
  viewport.addEventListener("scroll", track);
  return () => {
    viewport.removeEventListener("resize", follow);
    viewport.removeEventListener("scroll", track);
    root.style.removeProperty(VISIBLE_HEIGHT);
    root.style.removeProperty(COVERED_HEIGHT);
    root.removeAttribute(`data-${KEYBOARD_UP}`);
  };
}
