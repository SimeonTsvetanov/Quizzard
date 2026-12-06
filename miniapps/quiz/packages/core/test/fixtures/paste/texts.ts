// Text transforms the paste corpus (corpus.ts) builds its pastes with: the ways a quiz's JSON reaches the field
// after a chat app, a phone keyboard, a "Copy as Markdown" or an answer cut off by the assistant's length limit.

/** JSON as assistants print it: two spaces of indentation. */
export const pretty = (value: unknown): string => JSON.stringify(value, null, 2);

/** The place right after the first `needle` in `text` (plus `offset`); throws when it is not there, so a fixture never silently changes. */
export function after(text: string, needle: string, offset = 0): number {
  const at = text.indexOf(needle);
  if (at < 0) throw new Error(`fixture: "${needle}" not found`);
  return at + needle.length + offset;
}

/** The start of the line `at` is on. */
export const lineStart = (text: string, at: number): number => text.lastIndexOf("\n", at - 1) + 1;

/** The start of the line `count` lines above the line `at` is on. */
export function linesAbove(text: string, at: number, count: number): number {
  let start = lineStart(text, at);
  for (let step = 0; step < count; step += 1) start = lineStart(text, start - 1);
  return start;
}

/** The text moved left by its first line's indentation: an assistant starts a new block at column 0. */
export function dedent(text: string): string {
  const lines = text.split("\n");
  const indent = /^ */.exec(lines[0] ?? "")?.[0].length ?? 0;
  return lines.map((line) => line.replace(new RegExp(`^ {0,${String(indent)}}`), "")).join("\n");
}

/** A value with every text (and key) changed by `change`. */
export function mapTexts(value: unknown, change: (text: string) => string): unknown {
  if (typeof value === "string") return change(value);
  if (Array.isArray(value)) return value.map((item: unknown) => mapTexts(item, change));
  if (typeof value === "object" && value !== null) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, mapTexts(item, change)]));
  return value;
}

/** A value with every question's `q` (and the quiz's tiebreak questions') changed by `change`. */
export function mapPrompts(value: unknown, change: (text: string) => string): unknown {
  if (Array.isArray(value)) return value.map((item: unknown) => mapPrompts(item, change));
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, key === "q" && typeof item === "string" ? change(item) : mapPrompts(item, change)]));
}

/**
 * JSON with other quote marks as its delimiters (a keyboard's smart quotes, French or Bulgarian typography,
 * Python's repr): every string's opening and closing quote is replaced; `\"` inside becomes a plain `"`,
 * and a text's own `open`/`close` mark is escaped with a backslash when `escapeOwn` (Python's `\'`).
 */
export function requote(json: string, open: string, close: string, escapeOwn = false): string {
  return json.replace(/"((?:[^"\\]|\\.)*)"/g, (_match, inner: string) => {
    let text = inner.replace(/\\"/g, '"');
    if (escapeOwn) text = text.replace(new RegExp(`[${open}${close}]`, "g"), (mark) => `\\${mark}`);
    return `${open}${text}${close}`;
  });
}

/** Python's repr of a dict: single quotes, `True`/`False`. */
export const pythonRepr = (value: unknown): string => requote(pretty(value), "'", "'", true).replace(/: true\b/g, ": True").replace(/: false\b/g, ": False");

/** JSON with every character outside ASCII written as `\uXXXX`, as some assistants and tools print it. */
export const asciiOnly = (json: string): string => json.replace(/[\u0080-\uFFFF]/g, (sign) => `\\u${sign.charCodeAt(0).toString(16).padStart(4, "0")}`);

/** A text after "Copy as Markdown": brackets, underscores and asterisks escaped with a backslash. */
export const markdownEscaped = (text: string): string => text.replace(/[[\]_*]/g, (sign) => `\\${sign}`);

/** A text as a web page's HTML source shows it (a "Copy" that takes the page's markup). */
export const htmlSource = (text: string): string => `<pre><code class="language-json">${text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")}</code></pre>`;

/** A JSON text with a comma before every closing bracket (a slip assistants make). */
export const trailingCommas = (json: string): string => json.replace(/([^[{,\s])\n(\s*)([}\]])/g, "$1,\n$2$3");
