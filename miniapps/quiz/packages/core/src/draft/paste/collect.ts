// The walk over a whole paste: every JSON value in it, in order, with brackets matched and the strings between
// them left alone. A value that reads like a quiz but never closes is an answer cut by the assistant's length
// limit: the pieces after it (the next blocks, the next pastes) are joined on to it until it closes. A later
// whole answer takes the place of a cut or broken one above it.
import { withCleanTexts } from "./clean-texts.ts";
import { isJsonPrefix } from "./json-prefix.ts";
import { joinParts, repeats, restarts } from "./join.ts";
import { parseLoose, strictJson } from "./loose-json.ts";
import { isWhole } from "./merge.ts";
import { fencedPieces, isCode } from "./pieces.ts";
import { seams, valueEnd } from "./scan.ts";

/** What the walk found in a paste. */
export interface Collected {
  /** Every JSON object or list, in order. */
  readonly found: readonly unknown[];
  /** A part meant as a quiz could not be read, and no whole answer after it takes its place. */
  readonly isBroken: boolean;
  /** The parts of an answer that stops in the middle (1 = only its first); 0 when none does. */
  readonly cutParts: number;
}

/** More parts than this are not joined: no quiz is that long, and each join reads the whole answer again. */
const MAX_JOINS = 40;
/** Unclosed brackets of prose passed over before a piece is given up: each one is read to the piece's end. */
const MAX_SKIPS = 16;
/** The start of a JSON value: its bracket, then a quote, a bracket or the line's end — not a bracket of prose ("[draft"). */
const JSON_START = /^[{[]\s*(?:["'“”„‟«»‘’{}[\]]|$)/;

/** The walk so far. */
interface Walk {
  readonly found: unknown[];
  /** The last part that could not be read, and `found.length` when it was met. */
  broken: { readonly text: string; readonly at: number } | undefined;
  /** The answer that does not close yet, from its first bracket, and how many parts it has. */
  pending: { readonly text: string; readonly parts: number } | undefined;
  joins: number;
}

const newWalk = (): Walk => ({ found: [], broken: undefined, pending: undefined, joins: 0 });

/** Notes a part that could not be read. */
function markBroken(walk: Walk, text: string): void {
  walk.broken = { text, at: walk.found.length };
}

/**
 * A part that starts like the broken one is the assistant's answer sent again: it takes the broken one's place,
 * with what was read between them.
 */
function sentAgain(walk: Walk, text: string): void {
  if (!walk.broken || !restarts(walk.broken.text, text)) return;
  walk.found.splice(walk.broken.at);
  walk.broken = undefined;
}

/** Whether a piece of text that is not JSON was meant to be a part of a quiz (or of the check of its answers). */
function looksLikeQuiz(text: string): boolean {
  return /["'“”„‟«»‘’](?:rounds|questions|tiebreak|check|problem)["'“”‟»‘’]\s*:/.test(text);
}

/**
 * A part of a quiz that did not read and may be joined: the rest of the text, from it, is cut at its blank
 * lines — where pasted parts met — and the first part waits for the next ones.
 */
function joinFrom(walk: Walk, rest: string, parts: number): void {
  const [first = rest, ...others] = seams(rest);
  sentAgain(walk, first);
  walk.pending = { text: first, parts };
  for (const piece of others) feed(walk, piece);
}

/**
 * Whether a value that did not read is a part of a quiz, to be joined on or said broken. Where parts met (a
 * blank line inside it) or it never closes, its brackets may be counted wrong: the whole rest is judged.
 */
function isQuizPart(text: string, at: number, json: string, isJoined: boolean): boolean {
  if (!isJoined) return looksLikeQuiz(json);
  const rest = text.slice(at);
  return JSON_START.test(rest) && looksLikeQuiz(rest);
}

/**
 * A closed value, parsed; `undefined` when it does not read. A blank line inside it may be where two pasted
 * parts met: such a value is taken only as written (no repair across parts), and not when a part repeats the
 * end of the one before it or starts the answer again — its brackets only seemed to close.
 */
function readValue(json: string): unknown {
  const parts = seams(json);
  const [first = ""] = parts;
  if (parts.length === 1) return parseLoose(json);
  const isRepeat = parts.some((part, index) => index > 0 && (restarts(first, part) || repeats(parts[index - 1] ?? "", part)));
  return isRepeat ? undefined : parseLoose(json, true);
}

/** Reads every value of a piece of text; one that never closes waits for the next pieces. */
function readPiece(walk: Walk, text: string, parts: number): void {
  let at = 0;
  let skips = 0;
  while (at < text.length && skips <= MAX_SKIPS) {
    const sign = text[at];
    if (sign !== "{" && sign !== "[") {
      at += 1;
      continue;
    }
    const end = valueEnd(text, at);
    const json = text.slice(at, end < 0 ? undefined : end);
    const value = end < 0 ? undefined : readValue(json);
    const isJoined = end < 0 || (value === undefined && seams(json).length > 1);
    if (value !== undefined) {
      sentAgain(walk, json);
      walk.found.push(withCleanTexts(value));
      at = end;
    } else if (!isQuizPart(text, at, json, isJoined)) {
      // Not a part of a quiz (a bracket in prose): the values inside and after it are read.
      if (end < 0) skips += 1;
      at += 1;
    } else if (isJoined) {
      joinFrom(walk, text.slice(at), parts);
      return;
    } else {
      markBroken(walk, json);
      at = end;
    }
  }
}

/** Whether a piece holds a whole answer on its own (a quiz written again after "continue"). */
function holdsWhole(piece: string): boolean {
  const scratch = newWalk();
  readPiece(scratch, piece, 1);
  return scratch.found.some(isWhole);
}

/** The next piece: read on its own, or joined on to the answer that waits for it. */
function feed(walk: Walk, piece: string): void {
  const pending = walk.pending;
  if (!pending) {
    readPiece(walk, piece, 1);
    return;
  }
  // Prose between the parts ("continue", "Here is the rest:") joins nothing.
  if (!isCode(piece)) return;
  walk.pending = undefined;
  if (restarts(pending.text, piece) || holdsWhole(piece)) {
    readPiece(walk, piece, 1);
    return;
  }
  walk.joins += 1;
  const joined = walk.joins <= MAX_JOINS ? joinParts(pending.text, piece) : undefined;
  const parts = pending.parts + 1;
  if (joined === undefined) markBroken(walk, pending.text);
  // Still open: it waits for the next part as it is, however little of a quiz it shows yet.
  else if (valueEnd(joined, 0) < 0) walk.pending = { text: joined, parts };
  else readPiece(walk, joined, parts);
}

/**
 * Walks a paste for its JSON values, joining the parts of a cut answer.
 * @param text - what was pasted, without a byte order mark
 */
export function collect(text: string): Collected {
  const walk = newWalk();
  for (const piece of fencedPieces(text)) feed(walk, piece);
  const { found, broken, pending } = walk;
  const isBroken = broken !== undefined && !found.slice(broken.at).some(isWhole);
  if (!pending) return { found, isBroken, cutParts: 0 };
  const isCut = !isBroken && isJsonPrefix(strictJson(pending.text));
  return { found, isBroken: !isCut, cutParts: isCut ? pending.parts : 0 };
}
