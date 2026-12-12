// A list of teams taller than its place scrolls inside the stage and says so (0.45.0 review, WCAG 1.3.3; Moni's rule of
// 2026-12-11: rows are never cut, drawn over a heading or hidden under the bar). While more rows wait below, its last
// visible row fades out (`data-more`, styles/scores.css). A list
// that scrolls with nothing to focus inside can be scrolled from the keyboard (WCAG 2.1.1; `data-scrolls`), and a
// field that has the focus is kept in view when the list gets shorter (the keyboard came up). Marked after each layout
// (views/name-fit.ts `fitNames`), on every scroll of the list and when its rows' entrance ends.

/** The lists of teams that scroll inside a view when they are taller than their place. */
export const SCROLL_LISTS = ".qp-score-rows,.qp-shoot-rows,.qp-tie-cards,.qp-board-rows,.qp-rest,.qp-solo-rows,.qp-guide,.qp-recap-lines,.qp-rules-text,.qp-teams-box";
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
  if (focused !== list && list.contains(focused)) focused?.scrollIntoView({ block: "nearest" });
}

/**
 * Names a list while it is a stop of its own, so it is announced (WCAG 4.1.2): after its own title (the points guide's) or
 * its view's heading. A paragraph or a box, whose role takes no name, is a region then. No view names or gives a role to
 * one of these lists itself: what is set here is taken back when the list stops scrolling.
 */
function nameStop(list: HTMLElement, isStop: boolean): void {
  const title = list.querySelector(".qp-guide-title") ?? list.closest("[data-view]")?.querySelector("h1, h2");
  const name = isStop ? title?.textContent.trim() ?? "" : "";
  if (name === "") list.removeAttribute("aria-label");
  else list.setAttribute("aria-label", name);
  if (name !== "" && !list.matches("ol, ul, aside")) list.setAttribute("role", "region");
  else list.removeAttribute("role");
}

/** Brings one list's marks up to date. */
function markList(list: HTMLElement): void {
  const cue = scrollCue(list);
  list.setAttribute("data-list", "");
  list.toggleAttribute("data-scrolls", cue.scrolls);
  list.toggleAttribute("data-more", cue.more);
  // A list whose rows hold nothing to focus is a stop of its own while it scrolls, so arrow keys reach every row (an
  // inert one, a preview, takes no focus whatever its tabindex).
  const isStop = cue.scrolls && !list.querySelector("button, input, [tabindex]");
  if (isStop) list.tabIndex = 0;
  else list.removeAttribute("tabindex");
  nameStop(list, isStop);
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
    // Rows that rise in (styles/board.css) reach past the list's end until they stand: marked again when they do.
    for (const type of ["scroll", "animationend"]) list.addEventListener(type, () => { markList(list); }, { passive: true });
  }
}
