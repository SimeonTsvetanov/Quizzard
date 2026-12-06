// The short celebration of a first playable quiz (design research 2026-12-05, Top 10 #10), once per device: when
// Play is first on show after the edit that made the quiz playable (app/first-playable.ts), a line says the quiz
// is ready and — unless motion is reduced — a burst of the wizard's gold stars leaves Play while Play rises into
// place. CSS only (styles/celebrate.css: transform and opacity), at most 600 ms; any tap or key ends it at once,
// and it never takes a press (no pointer events, nothing prevented).
import type { App } from "../app/state.ts";
import { finishCelebration, isWaitingToCelebrate } from "../app/first-playable.ts";
import { h } from "../dom/h.ts";

/** The longest the burst may last; the CSS animations end earlier (duration-sheet + a short stagger). */
const CELEBRATION_MS = 600;
/** How many stars leave Play, evenly around it. */
const STAR_COUNT = 10;
const MOTION_OK = "(prefers-reduced-motion: no-preference)";

/** What the celebration plays on: the row of actions and its Play button. */
export interface CelebrationParts {
  /** `.quiz-actions`: the stars are laid over its first row, where Play is. */
  readonly row: HTMLElement;
  readonly play: HTMLElement;
}

/** The stars, each turned its share of the circle (the CSS flies a star outwards along its turn). */
function stars(): HTMLElement {
  const layer = h("span", { class: "quiz-burst", "aria-hidden": "true", "data-burst": "" });
  for (let index = 0; index < STAR_COUNT; index += 1) {
    const star = h("span", { class: "quiz-burst-star" });
    star.style.setProperty("--quiz-burst-turn", `${String(index / STAR_COUNT)}turn`);
    layer.append(star);
  }
  return layer;
}

/** Plays the burst and Play's lift; the first tap, key or the end of the time takes both away. */
function burst(app: App, { row, play }: CelebrationParts): void {
  const layer = stars();
  const stop = new AbortController();
  const end = (): void => {
    stop.abort();
    layer.remove();
    play.removeAttribute("data-celebrate");
  };
  row.append(layer);
  play.setAttribute("data-celebrate", "");
  const options = { capture: true, passive: true, signal: stop.signal } as const;
  document.addEventListener("pointerdown", end, options);
  document.addEventListener("keydown", end, options);
  app.signal.addEventListener("abort", end, { signal: stop.signal });
  const timer = window.setTimeout(end, CELEBRATION_MS);
  stop.signal.addEventListener("abort", () => { window.clearTimeout(timer); });
}

/**
 * Celebrates the quiz's first playable moment, once per device, if it is waiting for it and Play is on show.
 * @param app - the mounted creator
 * @param quiz - the id of the quiz whose actions are drawn
 * @param parts - the actions' row and Play, already in their box
 */
export function celebrateFirstPlayable(app: App, quiz: string, parts: CelebrationParts): void {
  if (!isWaitingToCelebrate(app, quiz)) return;
  // A live region filled after it is in the page, so a screen reader reads the line out.
  const note = h("p", { class: "quiz-hint quiz-ready", role: "status", "data-ready-note": "" });
  parts.row.after(note);
  requestAnimationFrame(() => {
    // Not drawn yet, drawn over, or hidden (a phone's round pane): the next drawing of Play celebrates instead.
    if (app.signal.aborted || !parts.play.isConnected || parts.play.getClientRects().length === 0) {
      note.remove();
      return;
    }
    finishCelebration(app);
    note.textContent = app.t("quiz.ready");
    if (matchMedia(MOTION_OK).matches) burst(app, parts);
  });
}
