// Making a tool's answer: the two shapes, how an id is shown in a sentence, and the size every answer stays under.
import type { Failure, Json, ToolResult } from "./types.ts";

/** The most characters one answer holds, text and data together (SPEC §2: a tool's answer stays small). */
export const RESULT_MAX = 20_000;

/** Longest id shown back in a sentence, in characters. */
const SHOWN_MAX = 60;

/**
 * The most characters a call's input holds, written as JSON (a whole quiz of the largest size the draft format
 * allows is far below it). A larger one is refused before any of it is read.
 */
export const INPUT_MAX = 200_000;

/** Longest id an answer shows and a call may name, in characters (a UUID has 36). */
export const ID_MAX = 64;

/** What an id is made of: letters, digits, "-" and "_". Anything else in a stored quiz came from a file, not from the app. */
const ID_SHAPE = /^[A-Za-z0-9_-]+$/;

/** What an answer shows in the place of an id that is not shaped like one (SPEC R6: it could be a sentence for the assistant). */
export const ID_HIDDEN = "(id not shown)";

/** What an answer shows in the place of a round, question or answer kind this version does not know. */
export const KIND_UNKNOWN = "unknown";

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
 * Whether a text is shaped like an id of the app's: short, and only letters, digits, "-" and "_".
 * @param value - an id a call named, or one a stored quiz holds
 */
export function isId(value: unknown): value is string {
  return typeof value === "string" && value.length <= ID_MAX && ID_SHAPE.test(value);
}

/**
 * An id as an answer shows it: itself, or a fixed mark when it is not shaped like one.
 * @param id - an id of a stored quiz, round or question
 */
export function idOut(id: string): string {
  return isId(id) ? id : ID_HIDDEN;
}

/**
 * A kind as an answer names it: itself when this version knows it, a fixed word otherwise (a kind from a file is text
 * somebody typed).
 * @param kind - a round's, question's or answer's kind
 * @param known - the registry of that kind
 */
export function kindOut(kind: string, known: { has(id: string): boolean }): string {
  return known.has(kind) ? kind : KIND_UNKNOWN;
}

/** Whether a field of an answer's data holds an id or a list of ids, by its name (`id`, `quizId`, `questionIds`). */
function isIdField(name: string): boolean {
  return name === "id" || name.endsWith("Id") || name.endsWith("Ids");
}

/**
 * An answer's data with every id that is not shaped like one replaced by a fixed mark, however deep it is.
 * @param data - any JSON
 * @param isIds - the value stands in a field that holds ids
 */
export function withSafeIds(data: Json, isIds = false): Json {
  if (typeof data === "string") return isIds ? idOut(data) : data;
  if (typeof data !== "object" || data === null) return data;
  if (Array.isArray(data)) return data.map((item: Json) => withSafeIds(item, isIds));
  return Object.fromEntries(Object.entries(data).map(([name, value]) => [name, withSafeIds(value, isIdField(name))]));
}

/**
 * Why an input is too large to be read; `undefined` when it is not. Never throws: an input JSON cannot write is refused too.
 * @param input - what the assistant sent (anything)
 */
export function oversized(input: unknown): Failure | undefined {
  let size: number;
  try {
    size = input === undefined ? 0 : JSON.stringify(input).length;
  } catch {
    return fail("Nothing was done: the input must be plain JSON.");
  }
  return size <= INPUT_MAX ? undefined : fail(`Nothing was done: the input is too large (${String(size)} characters as JSON; the most is ${String(INPUT_MAX)}). Send less at a time: a quiz first, then its rounds with add_round, its questions with add_questions.`);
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
