// A "Copy" that takes a web page's HTML source instead of its text: the answer comes inside <pre><code> with its
// quotes as &quot;. Read only when the text as pasted gives nothing, so a quiz about HTML keeps its own &quot;.

/** Signs of HTML source: an escaped quote, or a code tag. */
const HTML_SOURCE = /&(?:quot|#34|#x22);|<(?:pre|code)\b/i;
/** Tags that end a line. */
const LINE_END = /<br\s*\/?>|<\/(?:p|div|li|h[1-6]|pre)>/gi;
/** Tags that only wrap text. */
const TAG = /<\/?(?:pre|code|span|div|p|b|i|strong|em|li|ul|ol|h[1-6]|a)\b[^<>]{0,300}>/gi;
/** An entity: by number, or by one of the names below. */
const ENTITY = /&(?:#(\d{1,7})|#x([\da-f]{1,6})|([a-z]{2,6}));/gi;
const NAMED = new Map([["quot", '"'], ["amp", "&"], ["lt", "<"], ["gt", ">"], ["apos", "'"], ["nbsp", "\u00A0"], ["laquo", "«"], ["raquo", "»"], ["ldquo", "“"], ["rdquo", "”"], ["bdquo", "„"], ["lsquo", "‘"], ["rsquo", "’"]]);

/**
 * Whether a paste looks like HTML source.
 * @param text - what was pasted
 */
export const isHtmlSource = (text: string): boolean => HTML_SOURCE.test(text);

/** The sign an entity stands for; the entity itself when it is not known. */
function entity(whole: string, decimal: string | undefined, hex: string | undefined, name: string | undefined): string {
  if (decimal === undefined && hex === undefined) return NAMED.get((name ?? "").toLowerCase()) ?? whole;
  const code = decimal === undefined ? Number.parseInt(hex ?? "", 16) : Number(decimal);
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
}

/**
 * The text that HTML source shows: tags taken out, entities read.
 * @param text - HTML source
 */
export function fromHtmlSource(text: string): string {
  return text.replace(LINE_END, "\n").replace(TAG, "").replace(ENTITY, entity);
}
