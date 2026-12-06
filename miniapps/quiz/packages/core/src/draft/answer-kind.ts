// What a text on the clipboard or in the AI window's field is, before any job reads it (the creator's
// screens/ai/paste.ts): a whole answer (taken at once), an answer that stops mid-way (kept, the next part is
// pasted after it), one of the creator's own prompts (never taken: its example would become a quiz), or
// anything else. Only reads: the reader (read-text.ts) and the prompts' own heading decide.
import { isPromptText } from "./hand-over.ts";
import { pastedValues, readPasted } from "./read-text.ts";

/** What a pasted text is. */
export type AnswerKind = "answer" | "cut" | "prompt" | "other";

/** Whether a value is the check's answer: an object with a `check` list. */
function isCheckAnswer(value: unknown): boolean {
  return typeof value === "object" && value !== null && "check" in value && Array.isArray(value.check);
}

/**
 * Says what a pasted text is.
 * @param text - what was pasted, shared or read from the clipboard
 * @returns `answer`: a draft, rounds, questions or a check the jobs can read; `cut`: an answer the reader says stops
 *   mid-way; `prompt`: the creator's own instructions; `other`: anything else (the job says why it cannot take it)
 */
export function answerKind(text: string): AnswerKind {
  if (isPromptText(text)) return "prompt";
  const read = readPasted(text);
  if (read.ok) return "answer";
  // Compared as text: the reason "cut" (an answer that stops mid-way, joined with its next part) is newer than some readers.
  const reason: string = read.reason;
  if (reason === "cut") return "cut";
  const { found, isBroken } = pastedValues(text);
  return !isBroken && found.some(isCheckAnswer) ? "answer" : "other";
}
