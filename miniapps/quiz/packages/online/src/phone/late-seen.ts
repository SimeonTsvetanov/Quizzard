// Whether the team has seen that a change came too late (docs/online/EARLIER-ANSWERS.md §9): the model keeps saying it, from
// screen to screen and into the next round, until the page says it was shown. Drawn is not shown — a locked phone draws
// too —, so the page counts it only after it stood on a visible page for a moment. Started after every draw (run.ts).
import type { PhoneInput } from "@simeonts/quizzard-quiz-online-core";
import { lateNotes } from "./handed.ts";
import type { PageState } from "./screen.ts";

/** How long a line stands on a visible page before it counts as seen, in ms: time to look at the phone and read it. */
export const LATE_SEEN_MS = 4_000;

/** The page's count of how long its late lines have been visible. */
export interface LateSeen {
  /**
   * Counts on for what the page shows now, from the start when that is something else, or not at all.
   * @param page - the page's state, as drawn
   */
  follow(page: PageState): void;
  /** Stops counting: the page is hidden, or over. What was not seen yet is counted anew once it is visible again. */
  stop(): void;
}

/**
 * Creates the count.
 * @param document - the page's document, for whether it is visible
 * @param tell - puts `lateShown` through the phone's model
 */
export function createLateSeen(document: Document, tell: (input: Extract<PhoneInput, { type: "lateShown" }>) => void): LateSeen {
  let counted = "";
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = (): void => {
    clearTimeout(timer);
    counted = "";
  };
  return {
    follow: ({ model }) => {
      // Every late change not seen yet is on the page: in the round's list, or in a line over the screen (render.ts).
      const notes = document.visibilityState === "hidden" ? [] : lateNotes(model);
      const key = notes.length === 0 ? "" : JSON.stringify(notes);
      if (key === counted) return;
      stop();
      counted = key;
      if (key !== "") timer = setTimeout(() => { counted = ""; tell({ type: "lateShown" }); }, LATE_SEEN_MS);
    },
    stop,
  };
}
