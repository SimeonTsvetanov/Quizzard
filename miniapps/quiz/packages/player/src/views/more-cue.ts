// A list of teams taller than its place scrolls inside the stage and says so (0.45.0 review, WCAG 1.3.3; Moni's rule of
// 2026-12-11: rows are never cut, drawn over a heading or hidden under the bar). While more rows wait below, its last
// visible row fades out (`data-more`), and it shows a thin scroll bar in the stage's colours (styles/scores.css). A list
// that scrolls with nothing to focus inside can be scrolled from the keyboard (WCAG 2.1.1; `data-scrolls`), and a
// field that has the focus is kept in view when the list gets shorter (the keyboard came up). Marked after each layout
// (views/name-fit.ts `fitNames`) and on every scroll of the list.

/** The lists of teams that scroll inside a view when they are taller than their place. */
export const SCROLL_LISTS = ".qp-score-rows, .qp-shoot-rows, .qp-tie-cards, .qp-board-rows, .qp-rest, .qp-solo-rows, .qp-guide, .qp-recap-lines, .qp-rules-text, .qp-teams-box";
const watched = new WeakSet<HTMLElement>();
/** Half a row of room past a list's end: rounding, not a row. */
const SLACK_PX = 2;

/**
 * Whether a list scrolls at all, and whether rows wait below its end.
 * @param box - the list's `scrollTop`, `clientHeight` and `scrollHeight`
 */
export function scrollCue({ scrollTop, clientHeight, scrollHeight }: Pick<Element, "scrollTop" | "clientHeight" | "scrollHeight">): { scrolls: boolean; more: boolean } {
  const scrolls = clientHeight > 0 && scrollHeight > clientHeight + SLACK_PX;
  return { scrolls, more: scrolls && scrollTop + clientHeight < scrollHeight - SLACK_PX };
}

/**
 * Scrolls a list just as far as it takes to show the control inside it that has the focus: a list made shorter (the
 * phone's keyboard came up) keeps the field being typed in on screen. A field that gets the focus is scrolled into view
 * by the browser itself.
 */
function keepFocusInView(list: HTMLElement): void {
  const focused = document.activeElement;
  if (focused === list || !(focused instanceof HTMLElement) || !list.contains(focused)) return;
  const inner = focused.getBoundingClientRect();
  const outer = list.getBoundingClientRect();
  // The list may be drawn scaled (the stage's canvas): its rects are in real px, its scrollTop in its own.
  const scale = outer.height / (list.offsetHeight || outer.height || 1);
  list.scrollTop += (Math.max(0, inner.bottom - outer.bottom) - Math.max(0, outer.top - inner.top)) / scale;
}

/** Brings one list's marks up to date. */
function markList(list: HTMLElement): void {
  const cue = scrollCue(list);
  list.toggleAttribute("data-scrolls", cue.scrolls);
  list.toggleAttribute("data-more", cue.more);
  // A list whose rows hold nothing to focus is a stop of its own while it scrolls, so arrow keys reach every row.
  if (cue.scrolls && !list.querySelector("button, input, [tabindex]") && !list.closest("[inert]")) list.tabIndex = 0;
  else if (!cue.scrolls && list.getAttribute("tabindex") === "0") list.removeAttribute("tabindex");
}

/**
 * Marks every list under `root` that scrolls or has rows below its end, keeps the marks true as it scrolls, and keeps
 * a focused field of a list in view.
 * @param root - a view, the host panel or a break
 */
export function markMore(root: ParentNode): void {
  for (const list of root.querySelectorAll<HTMLElement>(SCROLL_LISTS)) {
    keepFocusInView(list);
    markList(list);
    if (watched.has(list)) continue;
    watched.add(list);
    list.addEventListener("scroll", () => { markList(list); }, { passive: true });
  }
}
