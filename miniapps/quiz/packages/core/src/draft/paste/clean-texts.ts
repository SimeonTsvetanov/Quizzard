// The marks an assistant or a copy leaves inside the texts of a valid answer: Gemini's [cite_start] and
// [cite: 1, 2], ChatGPT's 【4†source】 and its hidden citation signs, zero-width spaces. They are taken out of
// every text and key; a text without them is left exactly as written.

/** A text that holds a mark. */
const HAS_MARK = /\[cite|【|[\u200B\u2060\uFEFF\uE200]/;
/** Marks that stand after the words they cite, with the space before them. */
const MARK_AFTER = /\s*(?:\[cite:[^\]\n]{0,40}\]|【[^】\n]{0,60}】|\uE200[^\uE201]{0,80}\uE201)/g;
/** Marks that stand before the words they cite, with the space after them. */
const MARK_BEFORE = /\[cite_(?:start|end)\]\s*/g;
/** Signs that cannot be seen; the joiners of emoji and scripts (U+200C, U+200D) stay. */
const INVISIBLE = /[\u200B\u2060\uFEFF]/g;
/** Values deeper than this are left as they are (a parsed text cannot be deeper than the walk can follow). */
const MAX_DEPTH = 64;

/** A text without its marks. */
function cleanText(text: string): string {
  if (!HAS_MARK.test(text)) return text;
  return text.replace(MARK_AFTER, "").replace(MARK_BEFORE, "").replace(INVISIBLE, "").replace(/ {2,}/g, " ").trim();
}

/**
 * A parsed value with the marks taken out of its texts and keys.
 * @param value - what JSON.parse gave
 * @param depth - how deep the value is in the answer
 */
export function withCleanTexts(value: unknown, depth = 0): unknown {
  if (typeof value === "string") return cleanText(value);
  if (depth > MAX_DEPTH || typeof value !== "object" || value === null) return value;
  if (Array.isArray(value)) return value.map((item: unknown) => withCleanTexts(item, depth + 1));
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [cleanText(key), withCleanTexts(item, depth + 1)]));
}
