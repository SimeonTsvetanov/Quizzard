// The front matter of a tool page's content file (scripts/tool-pages.ts): the schema of its one-line fields and
// their check. Hand-written: the scripts have no Zod (it is a dependency of the packages, not of the repo root).

/** Stable codes of a content file that does not follow the format. */
export type ToolPageErrorCode = "TOOL_PAGE_FILE" | "TOOL_PAGE_FIELD" | "TOOL_PAGE_BODY" | "TOOL_PAGE_LANGUAGES" | "TOOL_PAGE_COMPARISON";

/** A tool page's content is not in the expected format; `generate` stops with it. */
export class ToolPageError extends Error {
  /** What is wrong, as a stable code. */
  readonly code: ToolPageErrorCode;

  /**
   * Makes the error; its message starts with the code.
   * @param code - the stable code
   * @param message - what is wrong and where, for the person who edits content/pages/
   */
  constructor(code: ToolPageErrorCode, message: string) {
    super(`${code}: ${message}`);
    this.name = "ToolPageError";
    this.code = code;
  }
}

/** One field: the longest value it takes, and its format when it has one. */
interface FieldRule {
  readonly max: number;
  readonly format?: RegExp;
  readonly hint?: string;
}

/** The schema: every field is required, one line each (seo-geo §3: title ≤ 60, description ≤ 155 characters). */
const FIELD_RULES = {
  /** `<title>` and og:title, e.g. "Free pub quiz maker for your quiz night — Quizmage". */
  title: { max: 60 },
  /** `<meta name="description">` and og:description. */
  description: { max: 155 },
  /**
   * The page's one H1: the search it answers. Held to the title budget because its share picture draws it in at most
   * three lines at 56 px or more (scripts/og-card-layout.ts), which every headline of up to 60 characters does
   * (scripts/og-cards.test.ts) and a few of 61–70 did not (DECISIONS 2026-12-11).
   */
  h1: { max: 60 },
  /** The sentence under the H1: what the tool is and what is special about it. */
  lead: { max: 320 },
  /** The label of the button that opens the tool. */
  button: { max: 40 },
  /** The tool's route in the app (`#/quiz`): one of app.config `help.features[].route`. */
  route: { max: 40, format: /^#\/[a-z0-9-]+$/, hint: "a route like #/quiz" },
  /**
   * The page's own picture (scripts/tool-page-pictures.ts): in the first language a path below docs/images
   * (`play-a-quiz/stage` = `stage-light.png` + `stage-dark.png` there); in another its name with the language last
   * (`stage-bg` = content/pages/pictures/`stage-light-bg.webp` + `stage-dark-bg.webp`).
   */
  picture: { max: 80, format: /^[a-z0-9-]+(?:\/[a-z0-9-]+)*$/, hint: "a path without the theme, like play-a-quiz/stage or stage-bg" },
  /** What the picture shows, for people who cannot see it. */
  pictureAlt: { max: 200 },
  /** The day the text last changed (YYYY-MM-DD): shown on the page, later the sitemap's lastmod. */
  lastUpdated: { max: 10, format: /^\d{4}-\d{2}-\d{2}$/, hint: "a date like 2026-12-08" },
} as const satisfies Readonly<Record<string, FieldRule>>;

/** The longest H1 the field takes, in characters: every one of them fits its share picture (scripts/og-cards.test.ts). */
export const TOOL_PAGE_H1_MAX: number = FIELD_RULES.h1.max;

/** The front matter's fields, checked. */
export type ToolPageFields = { readonly [K in keyof typeof FIELD_RULES]: string };

const FIELD_NAMES = Object.keys(FIELD_RULES) as readonly (keyof typeof FIELD_RULES)[]; // because Object.keys widens to string[]
const isFieldName = (name: string): name is keyof typeof FIELD_RULES => (FIELD_NAMES as readonly string[]).includes(name);

/**
 * Returns the front matter's `name: value` lines and the Markdown after it.
 * @throws {@link ToolPageError} `TOOL_PAGE_FIELD` without a front matter, or on a line that is not `name: value`
 */
export function splitFrontMatter(file: string, markdown: string): { readonly fields: ReadonlyMap<string, string>; readonly body: string } {
  const match = /^---\n([\s\S]*?)\n---\n/.exec(markdown.replace(/\r\n/g, "\n"));
  if (match === null) throw new ToolPageError("TOOL_PAGE_FIELD", `${file}: starts with a front matter between two "---" lines.`);
  const fields = new Map<string, string>();
  for (const line of (match[1] ?? "").split("\n")) {
    if (line.trim() === "") continue;
    const [, name = "", value = ""] = /^([A-Za-z][A-Za-z0-9]*):\s*(.*)$/.exec(line) ?? [];
    if (name === "") throw new ToolPageError("TOOL_PAGE_FIELD", `${file}: "${line}" is not a "name: value" line.`);
    if (fields.has(name)) throw new ToolPageError("TOOL_PAGE_FIELD", `${file}: ${name} is set twice.`);
    fields.set(name, value.trim());
  }
  return { fields, body: markdown.replace(/\r\n/g, "\n").slice(match[0].length) };
}

/** Returns true when `iso` (YYYY-MM-DD) is a real day of the calendar. */
export function isRealDay(iso: string): boolean {
  const date = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(iso);
}

/**
 * Checks the front matter against the schema.
 * @param fields - from {@link splitFrontMatter}
 * @param routes - the app's tool routes; `route` must be one of them
 * @throws {@link ToolPageError} `TOOL_PAGE_FIELD` naming the field: unknown, missing, empty, too long or in a wrong format
 */
export function checkFrontMatter(file: string, fields: ReadonlyMap<string, string>, routes: readonly string[]): ToolPageFields {
  const fail = (message: string): never => { throw new ToolPageError("TOOL_PAGE_FIELD", `${file}: ${message}`); };
  for (const name of fields.keys()) if (!isFieldName(name)) fail(`unknown field "${name}"; the fields are ${FIELD_NAMES.join(", ")}.`);
  const value = (name: keyof typeof FIELD_RULES): string => {
    const rule: FieldRule = FIELD_RULES[name];
    const text = fields.get(name) ?? fail(`${name} is missing.`);
    if (text === "") fail(`${name} is empty.`);
    if (text.length > rule.max) fail(`${name} has ${String(text.length)} characters, at most ${String(rule.max)}.`);
    if (rule.format && !rule.format.test(text)) fail(`${name} "${text}" is not ${rule.hint ?? "in its format"}.`);
    return text;
  };
  const checked: ToolPageFields = {
    title: value("title"), description: value("description"), h1: value("h1"), lead: value("lead"), button: value("button"),
    route: value("route"), picture: value("picture"), pictureAlt: value("pictureAlt"), lastUpdated: value("lastUpdated"),
  };
  if (!routes.includes(checked.route)) fail(`route "${checked.route}" is not a tool of the app (${routes.join(", ")}).`);
  if (!isRealDay(checked.lastUpdated)) fail(`lastUpdated "${checked.lastUpdated}" is not a real day.`);
  return checked;
}
