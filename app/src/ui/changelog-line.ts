// One line of What's new (whats-new.ts): the changelog's own Markdown — `**strong**` and `[text](https://…)` — read
// into parts and drawn with DOM calls, never parsed as HTML. Loaded with the changelog lines, never with Home.
import { h } from "./dom.ts";

/** A run of a changelog line: plain text, or a link to an `https:` address. */
export type ChangelogRun = { readonly kind: "text"; readonly text: string } | { readonly kind: "link"; readonly text: string; readonly href: string };

/** A stretch of a changelog line between two `**` marks: strong or not, and its runs. */
export interface ChangelogSegment {
  readonly isStrong: boolean;
  readonly runs: readonly ChangelogRun[];
}

/**
 * `[text](https://…)`: text without brackets, an address without spaces or round brackets. Anything else — another
 * scheme, a bracket inside, a missing part — matches nothing and stays plain text.
 */
const LINK = /\[([^[\]]+)\]\((https:\/\/[^\s()]+)\)/g;

/** Returns the runs of one stretch: its links (only `https:` addresses a URL parser takes) and the text between. */
function runsOf(text: string): ChangelogRun[] {
  const runs: ChangelogRun[] = [];
  let at = 0;
  for (const match of text.matchAll(LINK)) {
    const [whole, label, href] = match;
    if (label === undefined || href === undefined || !URL.canParse(href)) continue;
    if (match.index > at) runs.push({ kind: "text", text: text.slice(at, match.index) });
    runs.push({ kind: "link", text: label, href });
    at = match.index + whole.length;
  }
  if (at < text.length) runs.push({ kind: "text", text: text.slice(at) });
  return runs;
}

/**
 * Reads a changelog line: what stands between two `**` is strong (an unclosed `**` makes the rest strong, as before
 * links were read), and `[text](https://…)` inside either becomes a link; nothing else is markup.
 * @param line - one item of a CHANGELOG.md version
 * @returns the segments in order; empty ones are left out
 */
export function parseChangelogLine(line: string): ChangelogSegment[] {
  return line.split("**").flatMap((part, index) => (part === "" ? [] : [{ isStrong: index % 2 === 1, runs: runsOf(part) }]));
}

/**
 * Draws a changelog line as a list item: strong stretches in `<strong>`, links opening in a new tab.
 * @param line - one item of a CHANGELOG.md version
 */
export function changelogLine(line: string): HTMLLIElement {
  const run = (one: ChangelogRun): Node | string => (one.kind === "link" ? h("a", { href: one.href, target: "_blank", rel: "noopener" }, one.text) : one.text);
  return h("li", {}, ...parseChangelogLine(line).flatMap((segment) => (segment.isStrong ? [h("strong", {}, ...segment.runs.map(run))] : segment.runs.map(run))));
}
