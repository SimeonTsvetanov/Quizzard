// The optional comparison section of a tool page (languages PLAN P-05): a caption, a table of facts about the app
// and another product, a footnote and the sources read, each with its date. Read and checked here; written to HTML
// by scripts/tool-page-html.ts. The other product's name never reaches the head or the JSON-LD.
import type { Token, Tokens } from "marked";
import { ToolPageError, isRealDay } from "./tool-page-fields.ts";
import { checkCount, isLink, isList, isParagraph, isPlain, isTable, plainText, requiredText } from "./tool-page-markdown.ts";

/** Columns (the rows' labels + 2–3 products), rows and sources a comparison may have. */
const COUNTS = { columns: [3, 4], rows: [2, 10], sources: [1, 10] } as const;

/** One source of the comparison: the page read, how the link reads, and the day it was read (YYYY-MM-DD). */
export interface ComparisonSource {
  readonly label: string;
  readonly href: string;
  readonly read: string;
}

/** The comparison section of a tool page. */
export interface ToolPageComparison {
  /** The section's visible `##` heading. */
  readonly heading: string;
  /** The table's `<caption>`: what is compared and the day of the facts. */
  readonly caption: string;
  /** The header row: the label column first, then one column per product. */
  readonly columns: readonly string[];
  /** One row per fact: its label, then one cell per product. */
  readonly rows: readonly { readonly label: string; readonly cells: readonly string[] }[];
  /** The line under the table: where the facts come from, how the products differ, trademarks. */
  readonly footnote: string;
  readonly sources: readonly ComparisonSource[];
}

/** Returns one source from a list item `[label](https://…), 2026-12-08`. */
function readSource(file: string, item: Tokens.ListItem, index: number): ComparisonSource {
  const where = `${file} source ${String(index + 1)}`;
  const fail = (): never => { throw new ToolPageError("TOOL_PAGE_BODY", `${where}: write a source as "[label](https://…), YYYY-MM-DD" (the day it was read).`); };
  const [text] = item.tokens;
  const inline = text !== undefined && isPlain(text) && text.type === "text" && item.tokens.length === 1 ? text.tokens ?? [] : fail();
  const [link, ...rest] = inline;
  if (link === undefined || !isLink(link) || !/^https:\/\/[^\s"'<>]+$/.test(link.href)) return fail();
  const read = /^[,;·–—-]?\s*(\d{4}-\d{2}-\d{2})$/.exec(plainText(rest, where))?.[1] ?? fail();
  if (!isRealDay(read)) fail();
  return { label: requiredText(link.tokens, where), href: link.href, read };
}

/**
 * Reads the comparison section: a caption paragraph, a table, a footnote paragraph and a list of sources.
 * @param file - the content file, for messages
 * @param heading - the section's `##` heading
 * @param tokens - the section's tokens after its heading
 * @throws {@link ToolPageError} `TOOL_PAGE_BODY` when the section has another shape or the counts are out of range
 */
export function readComparison(file: string, heading: string, tokens: readonly Token[]): ToolPageComparison {
  const [caption, table, footnote, list] = tokens;
  if (tokens.length !== 4 || caption === undefined || !isParagraph(caption) || table === undefined || !isTable(table) || footnote === undefined || !isParagraph(footnote) || list === undefined || !isList(list) || list.ordered) {
    throw new ToolPageError("TOOL_PAGE_BODY", `${file}: the comparison section is a caption paragraph, one table, a footnote paragraph and a list of sources.`);
  }
  const cells = (row: readonly Tokens.TableCell[], where: string): string[] => row.map((cell) => requiredText(cell.tokens, where));
  const columns = cells(table.header, `${file} comparison head`);
  const rows = table.rows.map((row, i) => {
    const [label = "", ...values] = cells(row, `${file} comparison row ${String(i + 1)}`);
    return { label, cells: values };
  });
  checkCount(file, "comparison columns", columns.length, COUNTS.columns);
  checkCount(file, "comparison rows", rows.length, COUNTS.rows);
  checkCount(file, "comparison sources", list.items.length, COUNTS.sources);
  return {
    heading,
    caption: requiredText(caption.tokens, `${file} comparison caption`),
    columns,
    rows,
    footnote: requiredText(footnote.tokens, `${file} comparison footnote`),
    sources: list.items.map((item, i) => readSource(file, item, i)),
  };
}

/** The fields of a page that reach its head or its JSON-LD (title, description, H1, picture alt, questions). */
export interface ComparedPageText {
  readonly title: string;
  readonly description: string;
  readonly h1: string;
  readonly pictureAlt: string;
  readonly faq: { readonly items: readonly { readonly q: string; readonly a: string }[] };
}

/**
 * Throws when a compared product's name (a column after the first, other than the app's) is in the page's title,
 * description, H1, picture alt text or questions: those reach the head, search results and the JSON-LD, where a
 * product name could read as a link to that product (DECISIONS 2026-12-08, P-05).
 * @param appName - the app's own name, allowed everywhere
 * @throws {@link ToolPageError} `TOOL_PAGE_COMPARISON` naming the field
 */
export function checkComparedNames(file: string, page: ComparedPageText, comparison: ToolPageComparison, appName: string): void {
  // because "Kahoot" without its "!" is the same name: punctuation at the end does not count.
  const names = comparison.columns.slice(1).filter((n) => n !== appName).map((n) => n.replace(/[^\p{L}\p{N}]+$/u, "").toLowerCase());
  const fields: [string, string][] = [["title", page.title], ["description", page.description], ["h1", page.h1], ["pictureAlt", page.pictureAlt], ...page.faq.items.map((f, i): [string, string] => [`question ${String(i + 1)}`, `${f.q} ${f.a}`])];
  for (const [field, text] of fields) {
    const name = names.find((n) => n !== "" && text.toLowerCase().includes(n));
    if (name !== undefined) throw new ToolPageError("TOOL_PAGE_COMPARISON", `${file}: ${field} names "${name}"; a compared product stays in the comparison section only.`);
  }
}

/**
 * Throws unless two language versions of a page have the same comparison: both or neither, the same number of
 * columns and rows, the same sources read on the same days.
 * @param where - the checked file
 * @param page - its comparison
 * @param other - the same slug's file in the first language
 * @param first - that file's comparison
 * @throws {@link ToolPageError} `TOOL_PAGE_LANGUAGES` naming what differs
 */
export function checkComparisonVersions(where: string, page: ToolPageComparison | undefined, other: string, first: ToolPageComparison | undefined): void {
  const fail = (message: string): never => { throw new ToolPageError("TOOL_PAGE_LANGUAGES", `${where}: ${message}`); };
  if (page === undefined || first === undefined) {
    if (page !== first) fail(`the comparison section is in only one of this file and ${other}.`);
    return;
  }
  for (const part of ["columns", "rows", "sources"] as const) {
    if (page[part].length !== first[part].length) fail(`comparison ${part} has ${String(page[part].length)} entries, ${other} has ${String(first[part].length)}.`);
  }
  const sourceKey = (s: ComparisonSource): string => `${s.href} ${s.read}`;
  if (page.sources.map(sourceKey).join("\n") !== first.sources.map(sourceKey).join("\n")) fail(`the comparison's sources or their dates differ from ${other}.`);
}
