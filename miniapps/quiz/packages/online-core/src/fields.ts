// The small checks every reader of guards.ts and parts.ts is made of: one value in, the same value (or a fresh copy)
// out, or BAD. `undefined` and `null` are values here (an absent optional field, a nullable one), so failure has a
// marker of its own.
import { HERO_ID_MAX, ID_MAX, MAX_SEATS, SECRET_LENGTH, fitsText } from "./limits.ts";
import type { Seat } from "./protocol.ts";

/** Marks a value that failed its check. */
export const BAD: unique symbol = Symbol("bad");
/** A checked value, or {@link BAD}. */
export type Checked<T> = T | typeof BAD;
/** Checks one value. */
export type Check<T> = (value: unknown) => Checked<T>;
/** A plain object read off the wire. */
export type Fields = Readonly<Record<string, unknown>>;
/** One check per member of the union `T`, keyed by the value of its tag `K` — the compiler names a missing member. */
export type Members<T, K extends keyof T> = { readonly [V in T[K] & string]: Check<Extract<T, Readonly<Record<K, V>>>> };

const HERO_ID = new RegExp(`^[a-z0-9-]{1,${String(HERO_ID_MAX)}}$`);
const SECRET = new RegExp(`^[A-Za-z0-9_-]{${String(SECRET_LENGTH)}}$`);

/**
 * Tells whether a value is a plain object (not `null`, not an array).
 * @param value - anything
 */
export function isFields(value: unknown): value is Fields {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Checks a text of at most `max` characters (and at least `min`), and at most `max` × `UNITS_PER_CHARACTER` UTF-16
 * units, so one character with a thousand combining marks cannot pass as one (`fitsText`).
 * @param max - the most characters
 * @param min - the fewest characters
 */
export function text(max: number, min = 0): Check<string> {
  return (value) => (typeof value === "string" && value.length >= min && fitsText(value, max) ? value : BAD);
}

/** Checks an id: a text of 1 to {@link ID_MAX} characters. */
export const id: Check<string> = text(ID_MAX, 1);

/** Checks a hero id: lower-case letters, digits and hyphens. */
export const hero: Check<string> = (value) => (typeof value === "string" && HERO_ID.test(value) ? value : BAD);

/** Checks a host key or a seat token: {@link SECRET_LENGTH} base64url characters. */
export const secret: Check<string> = (value) => (typeof value === "string" && SECRET.test(value) ? value : BAD);

/**
 * Checks a whole number from `min` to `max`.
 * @param min - the smallest allowed
 * @param max - the largest allowed
 */
export function whole(min: number, max = Number.MAX_SAFE_INTEGER): Check<number> {
  return (value) => (typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max ? value : BAD);
}

/** Checks a running number or a version: a whole number from 0. */
export const count: Check<number> = whole(0);

/** Checks a seat: a whole number from 1. */
export const seat: Check<Seat> = whole(1);

/** Checks a moment on the room's clock, in ms: a whole number from 0. */
export const moment: Check<number> = whole(0);

/**
 * Checks a finite number from `min` to `max` (a duration, which need not be whole).
 * @param min - the smallest allowed
 * @param max - the largest allowed
 */
export function between(min: number, max: number): Check<number> {
  return (value) => (typeof value === "number" && value >= min && value <= max ? value : BAD);
}

/**
 * Adds a rule across fields to a check (a question's number within its count).
 * @param check - checks the value first
 * @param rule - must hold for the checked value
 */
export function where<T>(check: Check<T>, rule: (value: T) => boolean): Check<T> {
  return (value) => {
    const checked = check(value);
    return checked !== BAD && rule(checked) ? checked : BAD;
  };
}

/** Checks a boolean. */
export const flag: Check<boolean> = (value) => (typeof value === "boolean" ? value : BAD);

/** Checks the value `true` (a flag that is left out when it is not set). */
export const yes: Check<true> = (value) => (value === true ? true : BAD);

/** Checks a finite number. */
export const finite: Check<number> = (value) => (typeof value === "number" && Number.isFinite(value) ? value : BAD);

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
 * Checks a value that is exactly one word (a message's `t`, a show's `at`).
 * @param word - the word
 */
export function literal<const W extends string>(word: W): Check<W> {
  return oneOf([word]);
}

/**
 * Checks a list of at most `max` items, each by `check`; returns a fresh list of the checked items.
 * @param check - checks each item
 * @param max - the most items
 * @param min - the fewest items
 */
export function list<T>(check: Check<T>, max: number, min = 0): Check<readonly T[]> {
  return (value) => {
    if (!Array.isArray(value) || value.length < min || value.length > max) return BAD;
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
 * Checks an object keyed by seat (`{ "1": …, "4": … }`) with at most {@link MAX_SEATS} entries; returns a fresh one.
 * @param check - checks each entry's value
 */
export function bySeat<T>(check: Check<T>): Check<Readonly<Record<Seat, T>>> {
  return (value) => {
    if (!isFields(value)) return BAD;
    const keys = Object.keys(value);
    if (keys.length > MAX_SEATS) return BAD;
    const entries: Record<Seat, T> = {};
    for (const key of keys) {
      // A key is a seat written as JSON writes it ("4", never "04" or "4.0").
      const number = Number(key);
      const checked = check(value[key]);
      if (seat(number) === BAD || String(number) !== key || checked === BAD) return BAD;
      entries[number] = checked;
    }
    return entries;
  };
}

/**
 * Checks a value that may be `null`.
 * @param check - checks it when it is not `null`
 */
export function nullable<T>(check: Check<T>): Check<T | null> {
  return (value) => (value === null ? null : check(value));
}

/**
 * Checks a field that may be left out: absent (`undefined`) passes as `undefined`.
 * @param check - checks it when it is there
 */
export function optional<T>(check: Check<T>): Check<T | undefined> {
  return (value) => (value === undefined ? undefined : check(value));
}

/**
 * Checks one member of a union by its tag: the tag must be one of the table's keys (an allowlist), then that
 * member's check decides.
 * @param tag - the field that names the member (`t`, `type`, `at`)
 * @param members - one check per tag
 */
export function byTag<T>(tag: string, members: Readonly<Record<string, Check<T>>>): Check<T> {
  return (value) => {
    if (!isFields(value)) return BAD;
    const name = value[tag];
    if (typeof name !== "string" || !Object.hasOwn(members, name)) return BAD;
    const member = members[name];
    return member === undefined ? BAD : member(value);
  };
}

/**
 * Checks the fields of an object, each by its own check; BAD when the value is no object or any field fails.
 * @param checks - one check per field
 * @returns a fresh object with exactly these fields (an optional one left out when absent), or BAD
 */
export function fields<T extends object>(checks: { readonly [K in keyof T]-?: Check<T[K]> }): Check<T> {
  return (value) => {
    if (!isFields(value)) return BAD;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(checks)) {
      // Safe: `key` is one of `checks`' own keys.
      const check: Check<unknown> = checks[key as keyof T];
      const checked = check(value[key]);
      if (checked === BAD) return BAD;
      if (checked !== undefined) out[key] = checked;
    }
    // Safe: every key of `checks` passed its check above; an absent optional field is left out, as T allows.
    return out as T;
  };
}
