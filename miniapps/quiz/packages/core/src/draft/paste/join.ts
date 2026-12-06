// Putting the parts of a cut answer together. After "continue" an assistant resumes exactly where it stopped,
// starts again from the cut line (or a few lines, or the cut round, above it), or writes the whole answer again.
// The part that repeats the end of the one before it is found by its overlap — spaces and indentation aside —
// and taken once. Nothing is added: a join must read as JSON (whole, or the start of it) to be used.
import { isJsonPrefix } from "./json-prefix.ts";
import { parseLoose, strictJson } from "./loose-json.ts";
import { withoutLeadingProse } from "./pieces.ts";
import { squeezed, valueEnd } from "./scan.ts";

/** The shortest overlap taken as a repeat (spaces aside): shorter ones are chance (`", "` and the like). */
const MIN_OVERLAP = 5;
/** The longest overlap looked for: a round of 20 questions written again. */
const MAX_OVERLAP = 20_000;
/** How many overlaps are tried, longest first. */
const MAX_TRIES = 4;
/** How many whole lines a part that starts again at a line may repeat. */
const MAX_LINES = 8;
/** How much of the start two parts must share to be the same answer written again. */
const SAME_START = 64;

/** For each place in a text, the length of the longest start of the text that ends there (the KMP table). */
function borders(text: string): number[] {
  const border = Array.from<number>({ length: text.length }).fill(0);
  for (let at = 1; at < text.length; at += 1) {
    let length = border[at - 1] ?? 0;
    while (length > 0 && text[at] !== text[length]) length = border[length - 1] ?? 0;
    if (text[at] === text[length]) length += 1;
    border[at] = length;
  }
  return border;
}

/**
 * Where `next` goes on after repeating the end of `head` (spaces aside), longest repeat first. A repeat starts
 * where a line of the head starts: an assistant writes a line again, not half of one, so "[1910] [1910]" cut
 * between the two is not a repeat.
 */
function overlaps(head: string, next: string): number[] {
  const end = head.slice(-MAX_OVERLAP * 2);
  const ending = squeezed(end);
  const tail = ending.text.slice(-MAX_OVERLAP);
  const start = squeezed(next.slice(0, MAX_OVERLAP * 2));
  // "\uFFFF" is no character: no overlap runs across it.
  const border = borders(`${start.text.slice(0, MAX_OVERLAP)}\uFFFF${tail}`);
  const isLineStart = (length: number): boolean => /(?:^|\n)[ \t]*$/.test(end.slice(0, (ending.ends[ending.text.length - length] ?? 1) - 1));
  const places: number[] = [];
  for (let length = border.at(-1) ?? 0; length >= MIN_OVERLAP && places.length < MAX_TRIES; length = border[length - 1] ?? 0) {
    if (isLineStart(length)) places.push(start.ends[length - 1] ?? 0);
  }
  return places;
}

/**
 * The joins when the next part starts again at a line (lines too short to be an overlap of signs: `},`, `{`,
 * `"q`): the head's last lines are the next part's first ones, the last of them maybe only begun. Longest first.
 */
function linesAgain(head: string, next: string): string[] {
  // Cut in a line's indentation: that line holds nothing yet.
  const lines = head.replace(/\s+$/, "").split("\n");
  const starts = next.split("\n", MAX_LINES).map((line) => line.trim());
  const isRepeated = (line: string, index: number, count: number): boolean => {
    const again = starts[index] ?? "";
    return index < count - 1 ? line === again : line !== "" && again.startsWith(line);
  };
  const joins: string[] = [];
  for (let count = Math.min(MAX_LINES, lines.length, starts.length); count >= 1; count -= 1) {
    const ends = lines.slice(-count).map((line) => line.trim());
    if (ends.every((line, index) => isRepeated(line, index, count))) joins.push(`${lines.slice(0, -count).join("\n")}\n${next}`);
  }
  return joins;
}

/**
 * How good a join is: 4 whole as written, 3 the start of JSON as written, 2 whole after the safe repairs, 1 the
 * start of JSON after them (only when the head needed them already), 0 not JSON. A repair is the last resort:
 * across a wrong join, it can make two halves of different lines read as one text.
 */
function score(text: string, isStrictHead: boolean): number {
  const end = valueEnd(text, 0);
  if (end < 0) {
    if (isJsonPrefix(text)) return 3;
    return !isStrictHead && isJsonPrefix(strictJson(text)) ? 1 : 0;
  }
  if (parseLoose(text.slice(0, end), true) !== undefined) return 4;
  return parseLoose(text.slice(0, end)) === undefined ? 0 : 2;
}

/** Two parts as they meet: the line breaks of the paste between them, and prose lines before the second, taken off. */
function seam(head: string, next: string): [string, string] {
  return [head.replace(/[\r\n]+$/, ""), withoutLeadingProse(next).replace(/^[\r\n]+/, "")];
}

/**
 * The cut part and the next one as one text — the repeat taken once — or `undefined` when they do not fit.
 * @param head - the answer so far, from its first bracket; it does not close
 * @param next - the next piece pasted
 */
export function joinParts(head: string, next: string): string | undefined {
  const [first, second] = seam(head, next);
  const isStrictHead = isJsonPrefix(first);
  // A part that resumed after a space it also repeats would give two spaces.
  const rest = (at: number): string => (/[ \t]$/.test(first) ? second.slice(at).replace(/^[ \t]+/, "") : second.slice(at));
  const joins = [...overlaps(first, second).map((at) => first + rest(at)), ...linesAgain(first, second), first + second];
  let best: { readonly text: string; readonly score: number } | undefined;
  for (const text of joins) {
    const value = score(text, isStrictHead);
    if (value > (best?.score ?? 0)) best = { text, score: value };
  }
  return best?.text;
}

/**
 * Whether the next piece starts by repeating the end of the one before it (signs, or whole lines).
 * @param head - a piece
 * @param next - the piece after it
 */
export function repeats(head: string, next: string): boolean {
  const [first, second] = seam(head, next);
  return overlaps(first, second).length > 0 || linesAgain(first, second).length > 0;
}

/**
 * Whether the next piece is the same answer written again from its start: its first signs (spaces aside) are
 * the head's — enough of them that a round named like its quiz is not taken for the quiz. A list's bracket is
 * passed over: a round refused on its own comes back in the list of rounds.
 * @param head - the answer so far
 * @param next - the next piece pasted
 */
export function restarts(head: string, next: string): boolean {
  const start = (text: string): string => squeezed(text.slice(0, SAME_START * 8)).text.replace(/^\[+/, "").slice(0, SAME_START);
  const before = start(head);
  return before.length === SAME_START && before === start(withoutLeadingProse(next));
}
