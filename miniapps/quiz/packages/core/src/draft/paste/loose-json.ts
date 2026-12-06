// The safe repairs of JSON as people paste it, used only when JSON.parse refuses the text as it is. Outside the
// texts: comments, citation marks ([1], [cite: 2], 【4†source】), invisible signs, the backslashes of "Copy as
// Markdown", a comma before a closing bracket, Python's True/False/None and keys without quotes are put right.
// Quotes: any quote mark that opens a text ("…", “…”, „…“, «…», '…', ‘…’) is read as one, and a mark inside a
// text closes it only where JSON truly goes on — so „Под игото“ or a plain "Hamlet" inside a text stays text.
import { INVISIBLE } from "./scan.ts";

/** Each quote mark that may open a text, with the marks that may close it. */
const CLOSERS = new Map<string, string>(
  [
    { openers: ['"'], closers: '"' },
    { openers: ["“", "”", "„", "‟"], closers: '“”„‟"' },
    { openers: ["«", "»"], closers: "«»" },
    { openers: ["‹", "›"], closers: "‹›" },
    { openers: ["'", "‘", "’", "‚"], closers: "'‘’" },
  ].flatMap(({ openers, closers }) => openers.map((mark): [string, string] => [mark, closers])),
);

/** What may stand between two tokens: spaces, invisible signs, comments, citation marks, a Markdown backslash before a bracket. */
const GAP = String.raw`(?:[\s${INVISIBLE}\u00AD]|\/\/[^\n]*|\/\*[\s\S]*?\*\/|\[(?:\d{1,3}(?:\s*,\s*\d{1,3})*|cite[^\]\n]{0,40})\]|【[^】\n]{0,60}】|\\(?=[[\]{}]))*`;
const QUOTE = "[\"'“”„‟«»‹›‘’‚]";
const KEY = String.raw`(?:${QUOTE}[^\n]{0,100}?${QUOTE}|[A-Za-z_$][\w$]*)${GAP}:`;
/** After a key's closing quote: a colon. */
const AFTER_KEY = new RegExp(`^${GAP}:`);
/** After a value in an object: its end, or a comma and the next key. */
const AFTER_OBJECT_VALUE = new RegExp(String.raw`^${GAP}(?:$|\\?\}|,${GAP}(?:$|\\?[}\]]|${KEY}))`);
/** After a value in a list: its end, or a comma and the next value. */
const AFTER_LIST_VALUE = new RegExp(String.raw`^${GAP}(?:$|\\?\]|,${GAP}(?:$|\\?[[\]{}]|[-\d]|${QUOTE}|true|false|null|True|False|None))`);
/** A quote mark that cannot be inside a text: the line ends after it, or a space and another quote follow (a missing comma). */
const NOT_INNER = /^[ \t]*(?:[\r\n]|$)|^[ \t]+["“”„‟«»‘’']/;
/** A comma before a closing bracket. */
const TRAILING_COMMA = new RegExp(String.raw`^${GAP}\\?[}\]]`);
/** A citation mark outside the texts. Bare numbers ([1]) only right after a value. */
const MARK = /^(?:\[cite[^\]\n]{0,40}\]|【[^】\n]{0,60}】|\[\d{1,3}(?:\s*,\s*\d{1,3})*\])/;
/** Signs after a backslash that "Copy as Markdown" escapes, and the `\'` of single-quoted texts. */
const MARKDOWN = "_*[]{}()#+-.!`>|~<'";
/** An invisible sign or a soft hyphen: dropped outside the texts. */
const DROPPED_SIGN = new RegExp(`[${INVISIBLE}\\u00AD]`);
/** A space JSON does not know (no-break, thin, ideographic …): a plain space outside the texts. */
const WIDE_SPACE = /[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/;
/** Python's words for JSON's. */
const PYTHON = new Map([["True", "true"], ["False", "false"], ["None", "null"]]);

/** The walk over a text, written out as strict JSON. */
interface Walk {
  readonly text: string;
  out: string;
  at: number;
  /** The brackets open outside the texts. */
  readonly stack: string[];
  /** The last sign written outside a text, spaces aside. */
  last: string;
  /** The marks that close the text being read; `""` outside a text. */
  closers: string;
  isKey: boolean;
}

/** How a sign is written inside a JSON text. */
function inText(sign: string): string {
  if (sign === '"') return '\\"';
  // A line break inside a text is where two pasted parts met (or a copy wrapped the line): the text goes on.
  if (sign === "\n" || sign === "\r") return "";
  if (sign === "\t") return "\\t";
  return sign < " " ? `\\u${sign.charCodeAt(0).toString(16).padStart(4, "0")}` : sign;
}

/** Whether the quote mark at the walk's place closes the text: JSON goes on after it, or it cannot be a mark inside the text. */
function closes(walk: Walk): boolean {
  const rest = walk.text.slice(walk.at + 1, walk.at + 241);
  const top = walk.stack.at(-1);
  if (walk.isKey) return AFTER_KEY.test(rest) || NOT_INNER.test(rest);
  if (top === undefined) return true;
  return (top === "{" ? AFTER_OBJECT_VALUE : AFTER_LIST_VALUE).test(rest) || NOT_INNER.test(rest);
}

/** A backslash inside a text: JSON's escapes stay, a Markdown escape gives its sign, any other backslash is text. */
function escape(walk: Walk): void {
  const { text, at } = walk;
  const next = text[at + 1];
  if (next === undefined) {
    // A cut answer may stop right after a backslash.
    walk.at += 1;
  } else if ('"\\/bfnrt'.includes(next) || (next === "u" && /^[\da-fA-F]{4}$/.test(text.slice(at + 2, at + 6)))) {
    const length = next === "u" ? 6 : 2;
    walk.out += text.slice(at, at + length);
    walk.at += length;
  } else if (MARKDOWN.includes(next) || walk.closers.includes(next)) {
    walk.out += inText(next);
    walk.at += 2;
  } else {
    walk.out += "\\\\";
    walk.at += 1;
  }
}

/** One step inside a text. */
function inside(walk: Walk): void {
  const sign = walk.text[walk.at] ?? "";
  if (sign === "\\") {
    escape(walk);
    return;
  }
  if (walk.closers.includes(sign) && closes(walk)) {
    walk.out += '"';
    walk.closers = "";
    walk.last = '"';
  } else {
    walk.out += inText(sign);
  }
  walk.at += 1;
}

/** How long the comment at `at` is; 0 when none starts there. */
function commentLength(text: string, at: number): number {
  if (text[at] !== "/") return 0;
  if (text[at + 1] === "/") {
    const end = text.indexOf("\n", at);
    return (end < 0 ? text.length : end) - at;
  }
  if (text[at + 1] !== "*") return 0;
  const end = text.indexOf("*/", at + 2);
  return (end < 0 ? text.length : end + 2) - at;
}

/** How long the citation mark at the walk's place is; 0 when none. A bare number ([1]) is one only right after a value. */
function markLength(walk: Walk): number {
  const mark = MARK.exec(walk.text.slice(walk.at, walk.at + 64))?.[0];
  if (mark === undefined) return 0;
  return /^\[\d/.test(mark) && !/["\d}\]el]/.test(walk.last) ? 0 : mark.length;
}

/** How many signs at the walk's place are dropped: invisible signs, comments, citation marks, Markdown backslashes, a trailing comma. */
function dropped(walk: Walk): number {
  const { text, at } = walk;
  const sign = text[at] ?? "";
  if (DROPPED_SIGN.test(sign)) return 1;
  if (sign === "\\") return /[[\]{}]/.test(text[at + 1] ?? "") ? 1 : 0;
  if (sign === "," && TRAILING_COMMA.test(text.slice(at + 1, at + 241))) return 1;
  if (sign === "[" || sign === "【") return markLength(walk);
  return commentLength(text, at);
}

/** A bare word outside a text: a key without quotes, Python's True/False/None, or JSON's own words. */
function word(walk: Walk): void {
  const name = /^[A-Za-z_$][\w$]*/.exec(walk.text.slice(walk.at, walk.at + 80))?.[0] ?? "";
  const rest = walk.text.slice(walk.at + name.length, walk.at + name.length + 240);
  const isKey = walk.stack.at(-1) === "{" && (walk.last === "{" || walk.last === ",") && AFTER_KEY.test(rest);
  const written = isKey ? JSON.stringify(name) : (PYTHON.get(name) ?? name);
  walk.out += written;
  walk.last = written.at(-1) ?? "";
  walk.at += name.length;
}

/** One step outside the texts. */
function outside(walk: Walk): void {
  const sign = walk.text[walk.at] ?? "";
  const skip = dropped(walk);
  const closers = CLOSERS.get(sign);
  if (skip > 0) {
    walk.at += skip;
  } else if (closers !== undefined) {
    walk.isKey = walk.last === "{" || (walk.last === "," && walk.stack.at(-1) === "{");
    walk.closers = closers;
    walk.out += '"';
    walk.at += 1;
  } else if (/[A-Za-z_$]/.test(sign)) {
    word(walk);
  } else {
    if (sign === "{" || sign === "[") walk.stack.push(sign);
    if (sign === "}" || sign === "]") walk.stack.pop();
    const written = /[\u2028\u2029]/.test(sign) ? "\n" : sign.replace(WIDE_SPACE, " ");
    if (written.trim() !== "") walk.last = written;
    walk.out += written;
    walk.at += 1;
  }
}

/**
 * The text as strict JSON, with the safe repairs made. The result is only used when JSON.parse takes it.
 * @param json - a value as pasted, or the start of one
 */
export function strictJson(json: string): string {
  const walk: Walk = { text: json, out: "", at: 0, stack: [], last: "", closers: "", isKey: false };
  while (walk.at < json.length) {
    if (walk.closers === "") outside(walk);
    else inside(walk);
  }
  return walk.out;
}

/**
 * A value as pasted: as written, else with the safe repairs; `undefined` when neither parses.
 * @param json - one bracketed value
 * @param isStrict - only as written
 */
export function parseLoose(json: string, isStrict = false): unknown {
  try {
    return JSON.parse(json) as unknown;
  } catch {
    // The repaired text is tried next.
  }
  if (isStrict) return undefined;
  try {
    return JSON.parse(strictJson(json)) as unknown;
  } catch {
    return undefined;
  }
}
