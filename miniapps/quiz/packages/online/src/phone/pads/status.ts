// The line under a pad (SPEC §4b; mock-ups P4a–P4f-kb): „Изпраща се…“ until the room confirms, „Записано.“ only for the
// answer it confirmed (B4) — a confirmed "no answer" says that none is saved —, what is typed and not sent, a refusal
// with the answer that still counts, the time up. A polite live region: it is written only when its words change, so the
// clock's ticks never make it speak again. In a round whose answers stay open until its end the line says so (`isUntilRound`).
import type { PhoneQuestion } from "@simeonts/quizzard-quiz-online-core";
import { h, icon, type PhoneIcon } from "../dom.ts";
import type { PhoneTextKey } from "../i18n/index.ts";
import type { Held, PadStatus } from "../states.ts";
import type { Say } from "../views/frame.ts";
import { givenWords, listLine } from "./words.ts";

/** How "you can change it" is said for this pad: an answer (го), a digit (я), the pyramid's answers (ги). */
export type ChangeWords = Extract<PhoneTextKey, "pad.changeOne" | "pad.changeDigit" | "pad.changeMany">;

/** The same words where the answer can change until the round ends (docs/online/EARLIER-ANSWERS.md §4.3). */
const UNTIL_ROUND: Readonly<Record<ChangeWords, PhoneTextKey>> = { "pad.changeOne": "pad.roundOne", "pad.changeDigit": "pad.roundDigit", "pad.changeMany": "pad.roundMany" };

/** What the line's words are made of. */
interface Line {
  readonly state: string;
  readonly mark: PhoneIcon | null;
  readonly strong: string;
  readonly text: string;
}

/** A line of a status, ready to draw. */
function lineOf(status: PadStatus, options: StatusOptions): Line {
  const { say, question, change, items, isUntilRound } = options;
  const counts = (saved: Held | null): string => (saved === null ? say("pad.noneSaved") : say("pad.counts", { answer: givenWords(saved.given, question, say) }));
  switch (status.kind) {
    case "none":
      return { state: "none", mark: null, strong: "", text: "" };
    case "sending":
      return { state: "sending", mark: "busy", strong: say("pad.sending"), text: say("pad.sendingText") };
    case "draft":
      return { state: "draft", mark: "info", strong: say("pad.draft"), text: `${say("pad.draftText")} ${status.saved === null ? "" : counts(status.saved)}`.trim() };
    case "refused":
      return { state: "refused", mark: "alert", strong: say(status.why === "size" ? "pad.refusedSize" : "pad.refusedShape"), text: counts(status.saved) };
    case "saved":
      // The room holds "no answer" (the team cleared it): nothing is saved to say „Записано“ about.
      if (status.given === null) return { state: "none-saved", mark: "info", strong: say("pad.noneSaved"), text: "" };
      if (items === true && status.given.type === "list") return { state: "saved", mark: "right", strong: say("pad.savedItems"), text: listLine(status.given.items) };
      return { state: "saved", mark: "right", strong: say("pad.saved"), text: say(isUntilRound === true ? UNTIL_ROUND[change] : change) };
    case "timeUp":
      return { state: "time-up", mark: "timeUp", strong: say("pad.timeUp"), text: say("pad.timeUpText") };
    case "timeSoft":
      return { state: "time-up", mark: "timeUp", strong: say("pad.timeSoft"), text: say("pad.timeSoftText") };
    case "tooFar":
      return { state: "too-far", mark: "closed", strong: "", text: say("pad.tooFar") };
  }
}

/** What a status line needs. */
export interface StatusOptions {
  readonly say: Say;
  readonly question: PhoneQuestion;
  readonly change: ChangeWords;
  /** The question takes changes until its round ends: "you can change it" says that, not "while the time runs". */
  readonly isUntilRound?: boolean;
  /** Saved: name the answers ("Записано: Хелий, Неон", the pyramid's window) instead of "you can change them". */
  readonly items?: boolean;
}

/** A status line and how it follows the model. */
export interface StatusLine {
  readonly element: HTMLElement;
  show(status: PadStatus): void;
}

/**
 * Creates a pad's status line, empty until something is given.
 * @param options - the page's words, the question, how "change it" is said
 */
export function statusLine(options: StatusOptions): StatusLine {
  const element = h("p", { class: "join-status", role: "status", "aria-live": "polite" });
  let drawn = "";
  return {
    element,
    show(status) {
      const line = lineOf(status, options);
      const key = `${line.state}|${line.strong}|${line.text}`;
      if (key === drawn) return;
      drawn = key;
      element.dataset["state"] = line.state;
      element.replaceChildren();
      if (line.mark === null) return;
      // A space between the two parts, so a screen reader says "Saved. You can…" and not "Saved.You can…".
      const words = [...(line.strong === "" ? [] : [h("strong", {}, line.strong)]), line.text].filter((part) => part !== "");
      element.append(icon(line.mark), h("span", {}, ...words.flatMap((part, index) => (index === 0 ? [part] : [" ", part]))));
    },
  };
}
