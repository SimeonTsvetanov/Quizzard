// UTF-8 bytes of a string for the QR byte mode. Own code because the core is compiled without the DOM
// library, so `TextEncoder` has no type here; the tests hold it equal to `TextEncoder` for every string.

/** U+FFFD, what `TextEncoder` writes for a lone surrogate. */
const REPLACEMENT = 0xfffd;

/**
 * Returns the UTF-8 bytes of `text`, the same bytes `new TextEncoder().encode(text)` gives.
 * @param text - any string; a lone surrogate becomes U+FFFD (three bytes)
 */
export function utf8Bytes(text: string): readonly number[] {
  const bytes: number[] = [];
  // for…of walks code points: a surrogate pair arrives as one character, a lone surrogate alone.
  for (const character of text) {
    const point = character.codePointAt(0) ?? REPLACEMENT;
    pushCodePoint(bytes, point >= 0xd800 && point <= 0xdfff ? REPLACEMENT : point);
  }
  return bytes;
}

function pushCodePoint(bytes: number[], point: number): void {
  if (point < 0x80) {
    bytes.push(point);
  } else if (point < 0x800) {
    bytes.push(0xc0 | (point >> 6), 0x80 | (point & 0x3f));
  } else if (point < 0x10000) {
    bytes.push(0xe0 | (point >> 12), 0x80 | ((point >> 6) & 0x3f), 0x80 | (point & 0x3f));
  } else {
    bytes.push(
      0xf0 | (point >> 18),
      0x80 | ((point >> 12) & 0x3f),
      0x80 | ((point >> 6) & 0x3f),
      0x80 | (point & 0x3f),
    );
  }
}
