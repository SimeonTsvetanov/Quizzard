// What a person pastes from their assistant is rarely clean JSON: it comes inside ``` fences, with sentences
// before and after, sometimes in several parts (one per message, when the quiz is long, or cut by the
// assistant's length limit and continued), with marks and slips of chat apps, keyboards and copies, sometimes
// with the instructions' own example or an earlier, refused version above it. The walk is in paste/: this
// gives the draft — the LAST whole quiz, and the rounds (and tiebreak) that follow it — or why there is none.
import type { Raw } from "./reader.ts";
import { type Collected, collect } from "./paste/collect.ts";
import { fromHtmlSource, isHtmlSource } from "./paste/html.ts";
import { isWhole, merge } from "./paste/merge.ts";

export type { Collected } from "./paste/collect.ts";

/** Longest text that is read, in characters: forty questions are about 20,000. */
export const PASTE_MAX_CHARS = 1_000_000;

/**
 * What a pasted text holds. `cut`: the answer stops in the middle and no later part completes it (`parts`: how
 * many were joined so far). `broken`: a part that looks like a quiz is not valid JSON, even after the safe repairs.
 * `no-rounds`: it has JSON, but no rounds, questions or tiebreak questions in it (`{ "name": "…" }`, `{ "rounds": [] }`)
 * — said apart from `no-json`, which tells the person to copy the answer again (audit 2026-12-11, A-05).
 */
export type PastedDraft =
  | { readonly ok: true; readonly draft: Raw }
  | { readonly ok: false; readonly reason: "cut"; readonly parts: number }
  | { readonly ok: false; readonly reason: "empty" | "no-json" | "no-rounds" | "broken" | "too-long" };

/** Whether a walk found an answer to read: a quiz, rounds, tiebreak questions or a check — not only stray values. */
const isRead = (walk: Collected): boolean => !walk.isBroken && walk.cutParts === 0 && (walk.found.some(isWhole) || merge(walk.found) !== undefined);

/** The walk over a paste; the HTML source of a page is read as the text it shows when the paste gives nothing as it is. */
function collected(text: string): Collected {
  const walk = collect(text);
  if (isRead(walk) || !isHtmlSource(text)) return walk;
  const shown = collect(fromHtmlSource(text));
  return isRead(shown) ? shown : walk;
}

/**
 * Every JSON object or list in a pasted text, in order — for an answer that is not a quiz (the check of
 * the answers) — whether a part meant as one could not be read, and how many parts an answer that stops
 * in the middle has (0 when none does).
 * @param pasted - what was pasted
 */
export function pastedValues(pasted: string): Collected {
  const text = pasted.replace(/^\uFEFF/, "");
  if (text.trim() === "" || text.length > PASTE_MAX_CHARS) return { found: [], isBroken: false, cutParts: 0 };
  return collected(text);
}

/**
 * Finds the draft in a pasted text.
 * @param pasted - what was pasted or read from a file
 */
export function readPasted(pasted: string): PastedDraft {
  const text = pasted.replace(/^\uFEFF/, "");
  if (text.trim() === "") return { ok: false, reason: "empty" };
  if (text.length > PASTE_MAX_CHARS) return { ok: false, reason: "too-long" };
  const { found, isBroken, cutParts } = collected(text);
  if (isBroken) return { ok: false, reason: "broken" };
  if (cutParts > 0) return { ok: false, reason: "cut", parts: cutParts };
  const draft = merge(found);
  if (draft) return { ok: true, draft };
  return { ok: false, reason: found.length > 0 ? "no-rounds" : "no-json" };
}
