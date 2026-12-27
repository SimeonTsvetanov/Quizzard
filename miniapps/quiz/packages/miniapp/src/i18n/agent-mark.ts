// The word or two on the assistant's mark in the header (agent/mark.ts) in each language of the creator, where the
// sentences of i18n/agent.ts are too long; they travel in the assistant's own chunk, as those do.
import type { Lang } from "../contract.ts";

/** What the mark says while a session runs. */
export interface MarkWords {
  /** An assistant is connected… */
  readonly markConnected: string;
  /** …and reads or changes something. */
  readonly markWorking: string;
  /** Only the browser's door is on. */
  readonly markBrowser: string;
  /** The device has no internet, so the assistants outside the browser cannot reach it. */
  readonly markOffline: string;
}

/** The mark's words in each language. */
export const MARK_WORDS: Readonly<Record<Lang, MarkWords>> = {
  en: { markConnected: "Assistant connected", markWorking: "Assistant is working…", markBrowser: "This browser's assistant", markOffline: "No internet" },
  bg: { markConnected: "Свързан асистент", markWorking: "Асистентът работи…", markBrowser: "Асистентът на браузъра", markOffline: "Няма интернет" },
  de: { markConnected: "Assistent verbunden", markWorking: "Assistent arbeitet …", markBrowser: "Assistent des Browsers", markOffline: "Kein Internet" },
};
