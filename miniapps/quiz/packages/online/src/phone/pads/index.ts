// The answer pad of a question's kind (SPEC O3; online ARCHITECTURE §7): tapped options for a choice, true / false and the
// Safe's digit, a field and „Запиши“ for an open answer or a number, the Golden pyramid's field and window for a list.
import type { Pad, PadContext } from "./pad.ts";
import { optionsPad } from "./options.ts";
import { pyramidPad } from "./pyramid.ts";
import { typedPad } from "./typed.ts";

export type { Pad, PadContext } from "./pad.ts";

/**
 * Creates the pad for the question's answer type.
 * @param context - the question, its words, the page's words, the draft and the `give` action
 */
export function padFor(context: PadContext): Pad {
  switch (context.question.type) {
    case "choice":
    case "trueFalse":
    case "digit":
      return optionsPad(context);
    case "open":
    case "number":
      return typedPad(context);
    case "list":
      return pyramidPad(context);
  }
}
