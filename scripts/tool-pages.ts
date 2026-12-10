// The content of the tool pages (docs/languages/SPEC.md §2.3): content/pages/<slug>.<lang>.md, read and checked
// here, written to HTML by scripts/tool-page-html.ts. Front matter = one-line fields; the body = three sections
// (steps as an ordered list, facts as a two-column table, questions as ### headings with one paragraph each), with an
// optional comparison section (scripts/tool-page-comparison.ts) between the facts and the questions.
import { marked, type Token, type Tokens } from "marked";
import type { AppConfig, AppLang } from "../app.config.ts";
import type { ToolPageSlug } from "./seo.ts";
import { LANGUAGES_TOKEN, LANGUAGES_TOKEN_START, languagesTokenCount } from "./languages-phrase.ts";
import { checkComparedNames, checkComparisonVersions, readComparison, type ToolPageComparison } from "./tool-page-comparison.ts";
import { ToolPageError, checkFrontMatter, splitFrontMatter, type ToolPageFields } from "./tool-page-fields.ts";
import { checkPicturesOfTool } from "./tool-page-pictures.ts";
import { checkCount, isHeading, isList, isParagraph, isTable, requiredText } from "./tool-page-markdown.ts";

export { ToolPageError, type ToolPageErrorCode } from "./tool-page-fields.ts";
export type { ComparisonSource, ToolPageComparison } from "./tool-page-comparison.ts";


/** How many steps, facts and questions a page has (SPEC §2.3: 3 steps, 4–6 questions). */
const COUNTS = { steps: [3, 5], facts: [3, 12], faq: [4, 6] } as const;

/** One section of a page: its visible heading and its entries. */
export interface ToolPageSection<T> {
  readonly heading: string;
  readonly items: readonly T[];
}

/** One tool page in one language. */
export interface ToolPage extends ToolPageFields {
  readonly slug: ToolPageSlug;
  readonly lang: AppLang;
  readonly steps: ToolPageSection<string>;
  /** `columns` = the table's header row; each item is a row: what, and its value. */
  readonly facts: ToolPageSection<{ readonly label: string; readonly value: string }> & { readonly columns: readonly [string, string] };
  readonly faq: ToolPageSection<{ readonly q: string; readonly a: string }>;
  /** The optional comparison with another product (PLAN P-05); never in the head or the JSON-LD. */
  readonly comparison?: ToolPageComparison;
}

/** Returns the body's `##` sections: each heading's text and the tokens up to the next one. */
function sections(file: string, body: string): { readonly heading: string; readonly tokens: readonly Token[] }[] {
  const found: { heading: string; tokens: Token[] }[] = [];
  for (const token of marked.lexer(body)) {
    if (token.type === "space") continue;
    if (isHeading(token) && token.depth === 2) found.push({ heading: requiredText(token.tokens, `${file} heading`), tokens: [] });
    else if (found.length === 0) throw new ToolPageError("TOOL_PAGE_BODY", `${file}: the body starts with a "## " heading.`);
    else found.at(-1)?.tokens.push(token);
  }
  if (found.length !== 3 && found.length !== 4) {
    throw new ToolPageError("TOOL_PAGE_BODY", `${file}: needs 3 "## " sections (steps, facts, questions) or 4 (steps, facts, comparison, questions), found ${String(found.length)}.`);
  }
  return found;
}

/** Returns the steps: one ordered list. */
function readSteps(file: string, tokens: readonly Token[]): string[] {
  const [list] = tokens;
  if (tokens.length !== 1 || list === undefined || !isList(list) || !list.ordered) throw new ToolPageError("TOOL_PAGE_BODY", `${file}: the first section is one numbered list (1. 2. 3.).`);
  const steps = list.items.map((item, i) => requiredText(item.tokens, `${file} step ${String(i + 1)}`));
  checkCount(file, "steps", steps.length, COUNTS.steps);
  return steps;
}

/** Returns the facts: one table of two columns. */
function readFacts(file: string, tokens: readonly Token[]): Pick<ToolPage["facts"], "columns" | "items"> {
  const [table] = tokens;
  if (tokens.length !== 1 || table === undefined || !isTable(table) || table.header.length !== 2) throw new ToolPageError("TOOL_PAGE_BODY", `${file}: the second section is one table of two columns.`);
  const cell = (cells: readonly Tokens.TableCell[], i: 0 | 1, where: string): string => requiredText(cells[i]?.tokens, where);
  const items = table.rows.map((row, i) => ({ label: cell(row, 0, `${file} fact ${String(i + 1)}`), value: cell(row, 1, `${file} fact ${String(i + 1)}`) }));
  checkCount(file, "facts", items.length, COUNTS.facts);
  return { columns: [cell(table.header, 0, `${file} table head`), cell(table.header, 1, `${file} table head`)], items };
}

/** Returns the questions: `### question` and one paragraph, its answer. */
function readFaq(file: string, tokens: readonly Token[]): { q: string; a: string }[] {
  const faq: { q: string; a: string }[] = [];
  for (let i = 0; i < tokens.length; i += 2) {
    const [question, answer] = [tokens[i], tokens[i + 1]];
    if (question === undefined || !isHeading(question) || question.depth !== 3 || answer === undefined || !isParagraph(answer)) {
      throw new ToolPageError("TOOL_PAGE_BODY", `${file}: the third section is "### question" headings, each followed by one paragraph.`);
    }
    const q = requiredText(question.tokens, `${file} question`);
    // The same question twice would be two FAQPage entries of one name.
    if (faq.some((other) => other.q.toLowerCase() === q.toLowerCase())) throw new ToolPageError("TOOL_PAGE_BODY", `${file}: the question "${q}" is there twice.`);
    faq.push({ q, a: requiredText(answer.tokens, `${file} answer`) });
  }
  checkCount(file, "faq", faq.length, COUNTS.faq);
  return faq;
}

/**
 * Reads one content file.
 * @param file - its name, `<slug>.<lang>.md`
 * @param markdown - its text
 * @param app - gives the languages and the tools' routes
 * @throws {@link ToolPageError} when the name, a field or the body does not follow the format
 */
export function parseToolPage(file: string, markdown: string, app: AppConfig): ToolPage {
  const [, slug = "", lang = ""] = /^([a-z0-9-]+)\.([a-z]{2})\.md$/.exec(file) ?? [];
  const entry = app.toolPages.find((p) => p.slug === slug);
  const knownLang = app.languages.find((l) => l === lang);
  if (entry === undefined || knownLang === undefined) {
    const slugs = app.toolPages.map((p) => p.slug).join(", ");
    throw new ToolPageError("TOOL_PAGE_FILE", `${file}: name it <slug>.<lang>.md with a slug of app.config toolPages (${slugs}) and a language of ${app.languages.join(", ")}.`);
  }
  const { fields, body } = splitFrontMatter(file, markdown);
  // The page opens the tool its app.config entry names: Home's line, Help and the page agree on what it is about.
  const routes = app.help.features.flatMap((f) => (f.route === entry.route ? [f.route] : []));
  const [steps, facts, ...rest] = sections(file, body);
  const [compared, faq] = rest.length === 2 ? rest : [undefined, rest[0]];
  if (steps === undefined || facts === undefined || faq === undefined) throw new ToolPageError("TOOL_PAGE_BODY", `${file}: needs 3 sections.`);
  const page: ToolPage = {
    slug: entry.slug,
    lang: knownLang,
    ...checkFrontMatter(file, fields, routes),
    steps: { heading: steps.heading, items: readSteps(file, steps.tokens) },
    facts: { heading: facts.heading, ...readFacts(file, facts.tokens) },
    faq: { heading: faq.heading, items: readFaq(file, faq.tokens) },
    ...(compared === undefined ? {} : { comparison: readComparison(file, compared.heading, compared.tokens) }),
  };
  if (page.comparison !== undefined) checkComparedNames(file, page, page.comparison, app.name);
  return page;
}

/**
 * Throws when `page` differs from `first`, the same slug's page in the first language, in counts, route or comparison.
 * The pictures differ on purpose: each language shows its own ({@link checkPicturesOfTool}).
 */
function compareVersions(first: ToolPage, page: ToolPage): void {
  const where = `${page.slug}.${page.lang}.md`;
  const other = `${first.slug}.${first.lang}.md`;
  for (const part of ["steps", "facts", "faq"] as const) {
    const [count, expected] = [page[part].items.length, first[part].items.length];
    if (count !== expected) throw new ToolPageError("TOOL_PAGE_LANGUAGES", `${where}: ${part} has ${String(count)} entries, ${other} has ${String(expected)}.`);
  }
  if (page.route !== first.route) throw new ToolPageError("TOOL_PAGE_LANGUAGES", `${where}: route "${page.route}" differs from "${first.route}" in ${other}.`);
  // The language list is data (app.languages + betaLanguages, scripts/languages-phrase.ts): a version that writes it
  // by hand would keep a stale list or a stale "beta" while the others follow the config.
  const [tokens, expected] = [languagesTokenCount(bodyTexts(page)), languagesTokenCount(bodyTexts(first))];
  if (tokens !== expected) throw new ToolPageError("TOOL_PAGE_LANGUAGES", `${where}: names the languages by ${LANGUAGES_TOKEN} or ${LANGUAGES_TOKEN_START} ${String(tokens)} times, ${other} ${String(expected)}.`);
  checkComparisonVersions(where, page.comparison, other, first.comparison);
}

/** Returns the texts of a page's body: steps, facts and questions (where a language list may stand). */
function bodyTexts(page: ToolPage): string[] {
  return [...page.steps.items, ...page.facts.items.flatMap((f) => [f.label, f.value]), ...page.faq.items.flatMap((f) => [f.q, f.a])];
}

/**
 * Checks that every tool page of app.config has its content: a file per language.
 * @throws {@link ToolPageError} `TOOL_PAGE_LANGUAGES` naming the first missing file
 */
export function checkToolPagesExist(pages: readonly ToolPage[], app: AppConfig): void {
  for (const { slug } of app.toolPages) {
    for (const lang of app.languages) {
      if (!pages.some((p) => p.slug === slug && p.lang === lang)) throw new ToolPageError("TOOL_PAGE_LANGUAGES", `${slug} (app.config toolPages): content/pages/${slug}.${lang}.md is missing.`);
    }
  }
}

/**
 * Checks the pages as a set: every slug in every language of the app, the same number of steps, facts and
 * questions, the same route and the same comparison in each; each language its own picture (a picture named for a
 * language only on that language's page, no file shared by two languages unless the app has one); no two slugs open
 * the same tool. That every picture's files exist is checked where files are read (`checkPictureFilesExist`).
 * @throws {@link ToolPageError} `TOOL_PAGE_LANGUAGES` naming the file and what differs
 */
export function checkToolPages(pages: readonly ToolPage[], app: AppConfig): void {
  const slugs = [...new Set(pages.map((p) => p.slug))];
  for (const slug of slugs) {
    const versions = app.languages.map((lang) => {
      const version = pages.find((p) => p.slug === slug && p.lang === lang);
      if (version === undefined) throw new ToolPageError("TOOL_PAGE_LANGUAGES", `${slug}: content/pages/${slug}.${lang}.md is missing.`);
      return version;
    });
    const [first, ...others] = versions;
    if (first !== undefined) for (const page of others) compareVersions(first, page);
    checkPicturesOfTool(versions, app);
  }
  const routes = slugs.map((slug) => pages.find((p) => p.slug === slug)?.route);
  if (new Set(routes).size !== routes.length) throw new ToolPageError("TOOL_PAGE_LANGUAGES", `two slugs open the same tool: ${routes.join(", ")}.`);
}
