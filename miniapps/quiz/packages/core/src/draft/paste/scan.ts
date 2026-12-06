// Walking a pasted text (collect.ts): where a string or a bracketed value ends, with the strings between the
// brackets left alone, and where the parts of an answer pasted one after another meet.

/** Where a string that opens at `start` ends (the place after its closing quote); the text's end when it never closes. */
export function stringEnd(text: string, start: number): number {
  for (let at = start + 1; at < text.length; at += 1) {
    const sign = text[at];
    if (sign === "\\") at += 1;
    else if (sign === '"') return at + 1;
  }
  return text.length;
}

/** Where the bracket that opens at `start` closes (the place after it), strings skipped; `-1` when it never does. */
export function valueEnd(text: string, start: number): number {
  let depth = 0;
  for (let at = start; at < text.length; at += 1) {
    const sign = text[at];
    if (sign === '"') {
      at = stringEnd(text, at) - 1;
    } else if (sign === "{" || sign === "[") {
      depth += 1;
    } else if (sign === "}" || sign === "]") {
      depth -= 1;
      if (depth === 0) return at + 1;
    }
  }
  return -1;
}

/** Spaces and the signs a copy adds that cannot be seen. */
export const INVISIBLE = "\\u200B-\\u200D\\u2060\\uFEFF";

/** Whether a text holds nothing but spaces and invisible signs. */
export const isBlank = (text: string): boolean => new RegExp(`^[\\s${INVISIBLE}]*$`).test(text);

/** A blank line: where the window's Paste puts the next part (`"\n\n"`) — never inside valid JSON's texts. */
const BLANK_LINE = new RegExp(`\\n[ \\t\\r\\u00A0${INVISIBLE}]*\\n`);

/**
 * The parts of a text put together from several pastes: split at its blank lines. A blank line inside a
 * string is where two parts met; between tokens it is only space, and joining the parts again gives it back.
 * @param text - one piece of a paste
 */
export function seams(text: string): string[] {
  return text.split(BLANK_LINE).filter((part) => !isBlank(part));
}

/** The text without its spaces and invisible signs, and for each sign kept the place after it in the text. */
export function squeezed(text: string): { readonly text: string; readonly ends: readonly number[] } {
  const kept: string[] = [];
  const ends: number[] = [];
  const space = new RegExp(`[\\s${INVISIBLE}]`);
  for (let at = 0; at < text.length; at += 1) {
    const sign = text[at] ?? "";
    if (space.test(sign)) continue;
    kept.push(sign);
    ends.push(at + 1);
  }
  return { text: kept.join(""), ends };
}
