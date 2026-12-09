// The editor's floating bar and the page's scrolling (WCAG 2.4.11 Focus Not Obscured; layout review 2026-12-09):
// while the editor is on show, the page keeps the bar's room as its bottom scroll padding, so a scroll that reads no
// margin of the control it brings into view — the phone's keyboard opening, a screen reader — stops above the bar.

/**
 * Gives the page (`<html>`, the scroll container) a bottom scroll padding of the editor's `--quiz-bar-room`
 * (styles/editor.css: the floating bar's height and gap on a phone, none on a wide screen) until `signal` ends; it
 * follows the screen's size, so turning a tablet past the breakpoint changes it too.
 * @param screen - the editor's screen element, which declares `--quiz-bar-room`
 * @param signal - ends when the editor leaves the screen or the creator is unmounted; the padding goes with it
 */
export function keepBarRoom(screen: HTMLElement, signal: AbortSignal): void {
  if (signal.aborted) return;
  const page = document.documentElement.style;
  // The first call comes once the screen is laid out: before, it is not in the page and has no computed value.
  const observer = new ResizeObserver(() => {
    page.setProperty("scroll-padding-bottom", getComputedStyle(screen).getPropertyValue("--quiz-bar-room").trim() || "0");
  });
  observer.observe(screen);
  signal.addEventListener("abort", () => {
    observer.disconnect();
    page.removeProperty("scroll-padding-bottom");
  }, { once: true });
}
