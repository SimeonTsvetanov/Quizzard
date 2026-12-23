// Reading what an assistant sent. The schema is only what the assistant is told: every tool checks its input here,
// field by field, and a call with anything wrong is refused whole — with every problem named, so one more call fixes
// them all. `null` is read as "not given" everywhere: assistants send it for what they leave out.
import { ID_MAX, fail, isId, shown } from "./result.ts";
import type { Failure, InputSchema } from "./types.ts";

/** A JSON object as it came. */
export type Raw = Readonly<Record<string, unknown>>;

/** An input being read: its values and what is wrong with them so far. */
export interface Input {
  readonly values: Raw;
  readonly problems: string[];
}

/** Whether a value is a JSON object (not a list, not null). */
export function isRaw(value: unknown): value is Raw {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Starts reading an input: it must be an object with only the tool's fields and all its required ones.
 * @param value - what the assistant sent
 * @param schema - the tool's input schema: its property names and the required ones
 */
export function openInput(value: unknown, schema: InputSchema): Input {
  const names = Object.keys(schema.properties);
  const takes = names.length === 0 ? "This tool takes no fields." : `This tool takes: ${names.join(", ")}.`;
  if (value === undefined || value === null) return openInput({}, schema);
  if (!isRaw(value)) return { values: {}, problems: [`The input must be one JSON object. ${takes}`] };
  const problems: string[] = [];
  for (const name of Object.keys(value)) {
    if (!names.includes(name)) problems.push(`Unknown field ${shown(name)}. ${takes}`);
  }
  for (const name of schema.required) {
    if (!has({ values: value, problems }, name)) problems.push(`"${name}" is required.`);
  }
  return { values: value, problems };
}

/**
 * The refusal of an input with problems; `undefined` when it has none.
 * @param input - the input, after its fields were read
 */
export function refusal(input: Input): Failure | undefined {
  if (input.problems.length === 0) return undefined;
  return fail(`Nothing was done. Fix the call and send it again:\n${input.problems.map((problem) => `- ${problem}`).join("\n")}`);
}

/**
 * Whether a field was given (`null` is not).
 * @param input - the input
 * @param name - the field
 */
export function has(input: Input, name: string): boolean {
  return input.values[name] !== undefined && input.values[name] !== null;
}

/**
 * An id that must be there: a text without spaces around it. A problem (and `""`) when it is anything else.
 * @param input - the input
 * @param name - the field
 */
export function requiredId(input: Input, name: string): string {
  // A missing required field was already said by `openInput`.
  return optionalId(input, name) ?? "";
}

/**
 * An id that may be left out. Only what is shaped like an id is taken (letters, digits, "-" and "_", at most
 * `ID_MAX` characters): no tool then looks for, or shows back, a text that is none.
 * @param input - the input
 * @param name - the field
 */
export function optionalId(input: Input, name: string): string | undefined {
  if (!has(input, name)) return undefined;
  const value = input.values[name];
  const id = typeof value === "string" ? value.trim() : undefined;
  if (id === undefined || !isId(id)) {
    // Shown back only when it is short: it is the assistant's own text, cut and in quotes.
    input.problems.push(`"${name}" must be an id as the reading tools give it (letters, digits, "-" and "_", at most ${String(ID_MAX)} characters), not ${shown(value)}.`);
    return undefined;
  }
  return id;
}

/**
 * A text, trimmed; `undefined` when it was not given. Its length is the tool's to judge.
 * @param input - the input
 * @param name - the field
 */
export function textField(input: Input, name: string): string | undefined {
  if (!has(input, name)) return undefined;
  const value = input.values[name];
  if (typeof value !== "string") {
    input.problems.push(`"${name}" must be a text.`);
    return undefined;
  }
  return value.trim();
}

/**
 * A number; `undefined` when it was not given. Its range is the tool's to judge.
 * @param input - the input
 * @param name - the field
 */
export function numberField(input: Input, name: string): number | undefined {
  if (!has(input, name)) return undefined;
  const value = input.values[name];
  if (typeof value !== "number" || !Number.isFinite(value)) {
    input.problems.push(`"${name}" must be a number, without quotes.`);
    return undefined;
  }
  return value;
}

/**
 * `true` or `false`; `undefined` when it was not given.
 * @param input - the input
 * @param name - the field
 */
export function flagField(input: Input, name: string): boolean | undefined {
  if (!has(input, name)) return undefined;
  const value = input.values[name];
  if (typeof value !== "boolean") {
    input.problems.push(`"${name}" must be true or false, without quotes.`);
    return undefined;
  }
  return value;
}

/**
 * One word of a closed list; `undefined` when it was not given.
 * @param input - the input
 * @param name - the field
 * @param allowed - the words
 */
export function wordField<T extends string>(input: Input, name: string, allowed: readonly T[]): T | undefined {
  if (!has(input, name)) return undefined;
  const value = input.values[name];
  const found = allowed.find((word) => word === value);
  if (found === undefined) input.problems.push(`"${name}" must be one of: ${allowed.join(", ")}; not ${shown(value)}.`);
  return found;
}

/**
 * A list of words of a closed list, each once; empty when it was not given.
 * @param input - the input
 * @param name - the field
 * @param allowed - the words
 */
export function wordsField<T extends string>(input: Input, name: string, allowed: readonly T[]): readonly T[] {
  if (!has(input, name)) return [];
  const value = input.values[name];
  const list: readonly unknown[] = Array.isArray(value) ? value : [value];
  const found = allowed.filter((word) => list.includes(word));
  const unknown = list.find((word) => !allowed.some((one) => one === word));
  if (unknown !== undefined) input.problems.push(`"${name}" may list only: ${allowed.join(", ")}; not ${shown(unknown)}.`);
  return found;
}
