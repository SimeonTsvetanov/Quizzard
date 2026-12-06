// The AI window's status lines (window.ts): one under each group of buttons — the form's kinds of answer, "Copy and
// open", Paste and the job's button, the list of problems — so a message shows next to the press it answers and never
// lies over a button. One message shows at a time: saying something in one line empties the others.
import { h } from "../../dom/h.ts";
import { icon } from "../../dom/icons.ts";

/** Says something in a status line; `""` empties it. An error is read out at once and shown with a mark. */
export type Say = (text: string, isError?: boolean) => void;

/** A status line: news in a polite live region, errors in an alert; empty, it takes no room. */
export interface StatusLine {
  readonly say: Say;
  /**
   * Groups buttons (or a group of ticks) with the line under them; the line moves there from where it was.
   * @param above - what the line speaks for
   */
  under(...above: HTMLElement[]): HTMLElement;
}

/** The lines of one window. */
export interface StatusLines {
  /** Makes a new line of this window. */
  line(): StatusLine;
}

/** A line and the way its window empties it. */
interface Kept {
  readonly line: StatusLine;
  empty(): void;
}

/** Makes one line; `onSay` empties the window's other lines first. */
function kept(onSay: () => void): Kept {
  // Both regions are in the page from the start: a live region that appears with its first words is not read out.
  const polite = h("p", { class: "quiz-ai-status", "data-ai-status": "", role: "status" });
  const alert = h("p", { class: "quiz-ai-status quiz-ai-status--error", "data-ai-status": "", role: "alert" });
  let pending: ReturnType<typeof setTimeout> | undefined;
  const empty = (): void => {
    clearTimeout(pending);
    polite.replaceChildren();
    alert.replaceChildren();
  };
  const say: Say = (text, isError = false) => {
    onSay();
    // Emptied first, so the same words said twice are read out twice; a newer word cancels an older one.
    empty();
    if (text === "") return;
    pending = setTimeout(() => {
      const region = isError ? alert : polite;
      if (isError) region.replaceChildren(icon("alert", 18), h("span", {}, text));
      else region.textContent = text;
      // The line sits under the buttons that were pressed; on a short screen it may start below the window's edge.
      region.scrollIntoView({ block: "nearest" });
    }, 40);
  };
  return { line: { say, under: (...above) => h("div", {}, ...above, polite, alert) }, empty };
}

/**
 * Makes the status lines of one AI window.
 * @returns a maker of lines that show one message at a time
 */
export function statusLines(): StatusLines {
  const all: Kept[] = [];
  return {
    line() {
      const one: Kept = kept(() => {
        for (const other of all) if (other !== one) other.empty();
      });
      all.push(one);
      return one.line;
    },
  };
}
