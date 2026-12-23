// Making a tool's answer: the two shapes, how an id is shown in a sentence, and the size every answer stays under.
import type { Failure, Json, ToolResult } from "./types.ts";

/** The most characters one answer holds, text and data together (SPEC §2: a tool's answer stays small). */
export const RESULT_MAX = 20_000;

/** Longest id shown back in a sentence, in characters. */
const SHOWN_MAX = 60;

/**
 * A good answer.
 * @param text - what happened, in a sentence
 * @param data - compact JSON, when there is any
 */
export function done(text: string, data?: Json): ToolResult {
  return data === undefined ? { ok: true, text } : { ok: true, text, data };
}

/**
 * A refusal: nothing was changed.
 * @param text - why, and what to do instead
 */
export function fail(text: string): Failure {
  return { ok: false, text };
}

/**
 * Whether a value is a refusal (the helpers return "the thing or a refusal").
 * @param value - a helper's result
 */
export function isFailure(value: unknown): value is Failure {
  return typeof value === "object" && value !== null && "ok" in value && value.ok === false;
}

/**
 * A value an assistant sent, as a sentence shows it: in quotes, cut short, whatever it was.
 * @param value - an id, a word
 */
export function shown(value: unknown): string {
  const written = value === undefined ? "nothing" : JSON.stringify(value);
  const text = typeof value === "string" ? value : written;
  return JSON.stringify(text.length > SHOWN_MAX ? `${text.slice(0, SHOWN_MAX)}…` : text);
}

/**
 * The size of a piece of data in an answer, in characters.
 * @param data - any JSON
 */
export function sizeOf(data: Json): number {
  return JSON.stringify(data).length;
}

/**
 * The first items of a list that fit in a number of characters.
 * @param items - the whole list
 * @param room - the characters they may take
 * @returns the items kept, in order — at least one when there is one, so a caller never loops on nothing
 */
export function fitting<T extends Json>(items: readonly T[], room: number): readonly T[] {
  let used = 0;
  const kept: T[] = [];
  for (const item of items) {
    used += sizeOf(item) + 1;
    if (used > room && kept.length > 0) break;
    kept.push(item);
  }
  return kept;
}

/**
 * The first lines of a list of sentences that fit in a number of characters, with a last line that says how many were left out.
 * @param lines - the sentences
 * @param room - the characters they may take
 */
export function fittingLines(lines: readonly string[], room: number): string {
  let used = 0;
  const kept: string[] = [];
  for (const line of lines) {
    used += line.length + 1;
    if (used > room && kept.length > 0) break;
    kept.push(line);
  }
  const left = lines.length - kept.length;
  return [...kept, ...(left > 0 ? [`- … and ${String(left)} more.`] : [])].join("\n");
}

/**
 * The answer as it leaves the catalogue: one that is too large loses its data and says so (no tool should get here).
 * @param result - a tool's answer
 */
export function capped(result: ToolResult): ToolResult {
  const size = result.text.length + (result.ok && result.data !== undefined ? sizeOf(result.data) : 0);
  if (size <= RESULT_MAX) return result;
  const text = `${result.text.slice(0, RESULT_MAX / 2)}\n(The answer was too large and was cut: ask for less at a time.)`;
  return result.ok ? { ok: true, text } : { ok: false, text };
}
