import type { Locator, Page } from "@playwright/test";

// Where the browser broke a text into lines, measured rather than looked at (layout review 2026-12-09): each character
// of an element lands on a line box; the lines are the characters grouped by the top of the box they land on.

/**
 * Returns the lines an element's text is drawn in, in order. A soft hyphen is left out (it shows only as the "-" of a
 * line it ends); spaces stay where they fall.
 * @param locator - the element
 */
export function renderedLines(locator: Locator): Promise<string[]> {
  return locator.evaluate((element) => {
    const lines: string[] = [];
    let line = "";
    let top: number | null = null;
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node instanceof Text; node = walker.nextNode()) {
      for (let at = 0; at < node.length; at += 1) {
        const char = node.data.charAt(at);
        if (char === "\u00AD") continue;
        const range = document.createRange();
        range.setStart(node, at);
        range.setEnd(node, at + 1);
        // The last box is the character itself; a range over a broken soft hyphen's neighbour also reports the "-".
        const box = [...range.getClientRects()].at(-1);
        if (box === undefined) continue;
        const lineTop = Math.round(box.top);
        if (top !== null && Math.abs(lineTop - top) > 2) {
          lines.push(line);
          line = "";
        }
        top = lineTop;
        line += char;
      }
    }
    return top === null ? lines : [...lines, line];
  });
}

/**
 * Returns the line ends that fall inside a word — a letter or digit at the end of one line and at the start of the
 * next — as "end|start" pairs; empty when every line ends at a space, a hyphen or a sign.
 * @param lines - from {@link renderedLines}
 */
export function breaksInsideWords(lines: readonly string[]): string[] {
  const word = /[\p{L}\p{N}]/u;
  return lines.slice(1).flatMap((line, index) => {
    const before = lines[index] ?? "";
    return word.test(before.at(-1) ?? "") && word.test(line.at(0) ?? "") ? [`${before}|${line}`] : [];
  });
}

/**
 * How far the page scrolls sideways (0 = not at all).
 * @param page - the page
 */
export const sideways = (page: Page): Promise<number> => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
