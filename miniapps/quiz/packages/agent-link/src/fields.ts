// The small checks guards.ts is made of: one value in, a fresh checked value out, or BAD. An object is read strictly: a
// key the reader does not know is a bad frame, not a field to drop — the link has one writer on each side, both ours.
import { JSON_DEPTH_MAX, utf8Length } from "./limits.ts";
import type { Json, JsonObject } from "./protocol.ts";

/** Marks a value that failed its check. */
export const BAD: unique symbol = Symbol("bad");
/** A checked value, or {@link BAD}. */
export type Checked<T> = T | typeof BAD;
/** Checks one value. */
export type Check<T> = (value: unknown) => Checked<T>;
/** A plain object read off the wire. */
export type Fields = Readonly<Record<string, unknown>>;
/** One check per field of `T`; an optional field's check also takes `undefined`. */
export type Shape<T> = { readonly [K in keyof T]-?: Check<T[K]> };

/**
 * Tells whether a value is a plain object (not `null`, not an array).
 * @param value - anything
 */
export function isFields(value: unknown): value is Fields {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Checks a text of `min` to `max` UTF-16 units.
 * @param max - the most units
 * @param min - the fewest units
 */
export function text(max: number, min = 0): Check<string> {
  return (value) => (typeof value === "string" && value.length >= min && value.length <= max ? value : BAD);
}

/**
 * Checks a text against a pattern.
 * @param pattern - what the whole text must match
 */
export function matching(pattern: RegExp): Check<string> {
  return (value) => (typeof value === "string" && pattern.test(value) ? value : BAD);
}

/** Checks a boolean. */
export const flag: Check<boolean> = (value) => (typeof value === "boolean" ? value : BAD);

/**
 * Checks a value that is one of a few words.
 * @param words - the allowed words
 */
export function oneOf<const W extends string>(words: readonly W[]): Check<W> {
  const allowed: ReadonlySet<unknown> = new Set(words);
  // Safe: the set holds exactly `words`.
  return (value) => (allowed.has(value) ? (value as W) : BAD);
}

/**
 * Checks a value that is exactly one word (a message's `t`).
 * @param word - the word
 */
export function literal<const W extends string>(word: W): Check<W> {
  return oneOf([word]);
}

/**
 * Makes a field optional: `undefined` (the key left out) passes.
 * @param check - checks the value when there is one
 */
export function optional<T>(check: Check<T>): Check<T | undefined> {
  return (value) => (value === undefined ? undefined : check(value));
}

/**
 * Checks a list of at most `max` items, each by `check`; returns a fresh list.
 * @param check - checks each item
 * @param max - the most items
 */
export function list<T>(check: Check<T>, max: number): Check<readonly T[]> {
  return (value) => {
    if (!Array.isArray(value) || value.length > max) return BAD;
    const items: T[] = [];
    for (const item of value) {
      const checked = check(item);
      if (checked === BAD) return BAD;
      items.push(checked);
    }
    return items;
  };
}

/**
 * Checks an object strictly: every key is one of the shape's, every field passes its check; returns a fresh object with
 * the fields that are there (an optional one left out stays left out).
 * @param shape - one check per field
 * @param extra - keys that may be there and are not read (the envelope's `mark` and `v`)
 */
export function strict<T extends object>(shape: Shape<T>, extra: readonly string[] = []): Check<T> {
  const known = new Set<string>([...Object.keys(shape), ...extra]);
  return (value) => {
    if (!isFields(value)) return BAD;
    for (const key of Object.keys(value)) if (!known.has(key)) return BAD;
    const out: Record<string, unknown> = {};
    for (const [key, check] of Object.entries<Check<unknown>>(shape)) {
      const checked = check(value[key]);
      if (checked === BAD) return BAD;
      if (checked !== undefined) out[key] = checked;
    }
    // Safe: every field of the shape was checked by its own check, and no other key is there.
    return out as T;
  };
}

function jsonCopy(value: unknown, depth: number): Checked<Json> {
  if (value === null || typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number") return Number.isFinite(value) ? value : BAD;
  if (depth >= JSON_DEPTH_MAX) return BAD;
  if (Array.isArray(value)) return list((item) => jsonCopy(item, depth + 1), Number.MAX_SAFE_INTEGER)(value);
  if (!isFields(value)) return BAD;
  const out: Record<string, Json> = {};
  for (const [key, inner] of Object.entries(value)) {
    const checked = jsonCopy(inner, depth + 1);
    // `__proto__` as a key would set the copy's prototype instead of a field.
    if (checked === BAD || key === "__proto__") return BAD;
    out[key] = checked;
  }
  return out;
}

/**
 * Checks any JSON value of at most `maxBytes` UTF-8 bytes as JSON text, nested at most `JSON_DEPTH_MAX` deep; returns a
 * fresh copy.
 * @param maxBytes - the most bytes of its JSON
 */
export function json(maxBytes: number): Check<Json> {
  return (value) => {
    const copy = jsonCopy(value, 0);
    return copy !== BAD && utf8Length(JSON.stringify(copy)) <= maxBytes ? copy : BAD;
  };
}

/**
 * Checks a JSON object ({@link json} that is an object).
 * @param maxBytes - the most bytes of its JSON
 */
export function jsonObject(maxBytes: number): Check<JsonObject> {
  const any = json(maxBytes);
  return (value) => {
    const copy = any(value);
    return copy !== BAD && isFields(copy) ? copy : BAD;
  };
}
