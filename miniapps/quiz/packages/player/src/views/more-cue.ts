// A list of teams that scrolls says so (0.45.0 review, WCAG 1.3.3): while more rows wait below, its last visible row
// fades out (`data-more`, styles/views.css) — the score entry, the tiebreak's rows and the tie screen with many teams
// hide their scroll bars. Marked after each layout (views/name-fit.ts `fitNames`) and on every scroll of the list.

const SCROLL_LISTS = ".qp-score-rows, .qp-shoot-rows, .qp-tie-cards";
const watched = new WeakSet<HTMLElement>();

/**
 * Marks every list under `root` that has rows below its end, and keeps the mark true as it scrolls.
 * @param root - a view, the host panel or a break
 */
export function markMore(root: ParentNode): void {
  for (const list of root.querySelectorAll<HTMLElement>(SCROLL_LISTS)) {
    const mark = (): void => { list.toggleAttribute("data-more", list.scrollTop + list.clientHeight < list.scrollHeight - 2); };
    mark();
    if (watched.has(list)) continue;
    watched.add(list);
    list.addEventListener("scroll", mark, { passive: true });
  }
}
