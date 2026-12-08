// Reading the Markdown body of a tool page's content file (scripts/tool-pages.ts, tool-page-comparison.ts): token
// guards and plain-text extraction, shared so both sections read text by the same rule.
import type { Token, Tokens } from "marked";
import { ToolPageError } from "./tool-page-fields.ts";

/** True for a token of plain text. */
export const isPlain = (token: Token): token is Tokens.Text | Tokens.Escape => token.type === "text" || token.type === "escape";
/** True for a heading token. */
export const isHeading = (token: Token): token is Tokens.Heading => token.type === "heading";
/** True for a list token (numbered or not). */
export const isList = (token: Token): token is Tokens.List => token.type === "list";
/** True for a table token. */
export const isTable = (token: Token): token is Tokens.Table => token.type === "table";
/** True for a paragraph token. */
export const isParagraph = (token: Token): token is Tokens.Paragraph => token.type === "paragraph";
/** True for a link token. */
export const isLink = (token: Token): token is Tokens.Link => token.type === "link";

/**
 * Returns the text of inline tokens, white space collapsed.
 * @param where - names the place in the file for the error message
 * @throws {@link ToolPageError} `TOOL_PAGE_BODY` on anything but plain text (emphasis, links, code, HTML),
 * because the same words go into JSON-LD and must read the same there
 */
export function plainText(tokens: readonly Token[] | undefined, where: string): string {
  let text = "";
  for (const token of tokens ?? []) {
    if (!isPlain(token)) throw new ToolPageError("TOOL_PAGE_BODY", `${where}: plain text only, found ${token.type} "${token.raw}".`);
    text += token.type === "text" && token.tokens?.length ? plainText(token.tokens, where) : token.text;
  }
  return text.replace(/\s+/g, " ").trim();
}

/**
 * Returns the text of inline tokens like {@link plainText} and refuses an empty one: an empty table cell, a bare
 * "1." or a bare "###" would reach the page as an empty cell or as a question without words in the JSON-LD.
 * @param where - names the place in the file for the error message
 * @throws {@link ToolPageError} `TOOL_PAGE_BODY` on anything but plain text, or on no text at all
 */
export function requiredText(tokens: readonly Token[] | undefined, where: string): string {
  const text = plainText(tokens, where);
  if (text === "") throw new ToolPageError("TOOL_PAGE_BODY", `${where}: has no text.`);
  return text;
}

/**
 * Throws unless `count` is within `[min, max]`.
 * @param file - the content file, for the message
 * @param what - the part counted, for the message
 */
export function checkCount(file: string, what: string, count: number, [min, max]: readonly [number, number]): void {
  if (count < min || count > max) throw new ToolPageError("TOOL_PAGE_BODY", `${file}: ${what} has ${String(count)} entries, allowed ${String(min)}–${String(max)}.`);
}
